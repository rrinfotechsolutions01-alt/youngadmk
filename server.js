require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('./db');
const { seedIfNeeded } = require('./db/seed');
const { JWT_SECRET, requireAdmin, logAdminActivity } = require('./middleware/auth');
const cardGenerator = require('./services/cardGenerator');
const { generateMembersWorkbookBuffer } = require('./services/excelExport');

const app = express();
const PORT = Number(process.env.PORT || 3000);

const UPLOAD_DIR = process.env.NETLIFY
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const STATIC_DIR = fs.existsSync(path.join(__dirname, 'public'))
  ? path.join(__dirname, 'public')
  : path.join(__dirname, 'index.html');

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' }
}));
app.use(cors());
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(STATIC_DIR));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' }
});
const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20 });

let initPromise = null;
function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await db.initDatabase();
      await seedIfNeeded();
    })();
  }
  return initPromise;
}

app.use(async (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    await ensureInitialized();
  }
  next();
});

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
    cb(null, `member-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    cb(ok ? null : new Error('Only JPG, PNG, or WEBP images are allowed'), ok);
  }
});

function calculateAgeFromDob(dobStr) {
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function getBaseUrl(req) {
  return process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
}

// ==================== PUBLIC ROUTES ====================

app.get('/api/health', (_, res) => res.json({ ok: true, db: db.getMode() }));

app.get('/api/public/eligibility', async (_, res) => {
  const rule = await db.getOne('SELECT min_age, max_age, require_otp, allow_states, default_status, card_issuance_label FROM eligibility_rules WHERE id = 1');
  res.json(rule || { min_age: 18, max_age: 40, require_otp: true, allow_states: 'Tamil Nadu,Puducherry', default_status: 'Registered' });
});

app.get('/api/public/districts', async (_, res) => {
  const rows = await db.query('SELECT id, name_en, name_ta, code FROM districts WHERE is_active = 1 OR is_active = TRUE ORDER BY name_en');
  res.json(rows);
});

app.get('/api/public/taluks', async (req, res) => {
  const districtId = Number(req.query.districtId);
  if (!districtId) return res.json([]);
  const rows = await db.query('SELECT id, district_id, name_en, name_ta FROM taluks WHERE district_id = $1 ORDER BY name_en', [districtId]);
  res.json(rows);
});

app.get('/api/public/constituencies', async (req, res) => {
  const districtId = Number(req.query.districtId);
  if (!districtId) return res.json([]);
  const rows = await db.query('SELECT id, district_id, name_en, name_ta, ac_number FROM constituencies WHERE district_id = $1 ORDER BY name_en', [districtId]);
  res.json(rows);
});

app.post('/api/public/otp/send', otpLimiter, async (req, res) => {
  const mobile = String(req.body.mobile_number || '').trim();
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    return res.status(400).json({ error: 'Valid 10-digit Indian mobile number is required.' });
  }
  const dup = await db.getOne('SELECT id FROM members WHERE mobile_number = $1', [mobile]);
  if (dup) {
    return res.status(409).json({ error: 'This mobile number is already registered.' });
  }

  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await db.run(
    'INSERT INTO otp_verifications (mobile_number, otp_code, verified, expires_at) VALUES ($1, $2, 0, $3)',
    [mobile, otpCode, expiresAt]
  );

  // If SMS_PROVIDER_URL / Twilio is configured, send real SMS; otherwise return dev_otp for testing
  const hasSmsProvider = Boolean(process.env.SMS_PROVIDER_URL || process.env.TWILIO_ACCOUNT_SID);
  res.json({
    sent: true,
    message: hasSmsProvider ? 'OTP sent via SMS' : 'OTP generated (Test/Dev mode)',
    ...(hasSmsProvider ? {} : { dev_otp: otpCode })
  });
});

app.post('/api/public/otp/verify', otpLimiter, async (req, res) => {
  const mobile = String(req.body.mobile_number || '').trim();
  const otpCode = String(req.body.otp_code || '').trim();
  if (!/^[6-9]\d{9}$/.test(mobile) || !/^\d{6}$/.test(otpCode)) {
    return res.status(400).json({ error: 'Invalid mobile number or OTP format.' });
  }

  const record = await db.getOne(
    'SELECT id, otp_code, expires_at FROM otp_verifications WHERE mobile_number = $1 ORDER BY id DESC LIMIT 1',
    [mobile]
  );
  if (!record || record.otp_code !== otpCode) {
    return res.status(400).json({ error: 'Incorrect OTP code.' });
  }
  if (new Date(record.expires_at) < new Date()) {
    return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
  }

  await db.run('UPDATE otp_verifications SET verified = 1 WHERE id = $1', [record.id]);
  res.json({ verified: true });
});

app.post('/api/public/register', upload.single('photo'), async (req, res) => {
  try {
    const b = req.body;
    const fullName = String(b.full_name || '').trim();
    const dob = String(b.date_of_birth || '').trim();
    const gender = String(b.gender || '').trim();
    const guardianName = String(b.guardian_name || '').trim();
    const mobile = String(b.mobile_number || '').trim();
    const whatsapp = String(b.whatsapp_number || '').trim();
    const email = String(b.email || '').trim();
    const state = String(b.state || 'Tamil Nadu').trim();
    const districtId = Number(b.district_id);
    const talukId = Number(b.taluk_id);
    const constituencyId = Number(b.constituency_id);
    const townVillage = String(b.town_village || '').trim();
    const wardNumber = String(b.ward_number || '').trim();
    const fullAddress = String(b.full_address || '').trim();
    const pinCode = String(b.pin_code || '').trim();
    const occupation = String(b.occupation || '').trim();
    const education = String(b.education || '').trim();
    const consent = b.consent_accepted === 'true' || b.consent_accepted === true;

    if (!fullName || !dob || !gender || !guardianName || !fullAddress) {
      return res.status(400).json({ error: 'All required fields must be filled.' });
    }
    if ((mobile && !/^[6-9]\d{9}$/.test(mobile)) || !/^[6-9]\d{9}$/.test(whatsapp)) {
      return res.status(400).json({ error: 'Valid 10-digit WhatsApp (and Mobile, if provided) numbers are required.' });
    }
    if (!/^\d{6}$/.test(pinCode)) {
      return res.status(400).json({ error: 'Valid 6-digit PIN code is required.' });
    }
    if (!consent) {
      return res.status(400).json({ error: 'Privacy consent is required.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Profile photograph is mandatory.' });
    }

    const age = calculateAgeFromDob(dob);
    const rule = await db.getOne('SELECT * FROM eligibility_rules WHERE id = 1') || { min_age: 18, max_age: 40, require_otp: 1, default_status: 'Registered' };
    if (age === null || age < rule.min_age || age > rule.max_age) {
      return res.status(400).json({ error: `Applicant age (${age}) must be between ${rule.min_age} and ${rule.max_age} years.` });
    }

    if (mobile) {
      const dup = await db.getOne('SELECT id FROM members WHERE mobile_number = $1', [mobile]);
      if (dup) {
        return res.status(409).json({ error: 'A member with this mobile number is already registered.' });
      }
    }

    let otpVerifiedFlag = 0;
    if (rule.require_otp && mobile) {
      const otpRow = await db.getOne(
        'SELECT id FROM otp_verifications WHERE mobile_number = $1 AND (verified = 1 OR verified = TRUE) ORDER BY id DESC LIMIT 1',
        [mobile]
      );
      if (!otpRow) {
        return res.status(400).json({ error: 'Mobile number must be verified via OTP before registration.' });
      }
      otpVerifiedFlag = 1;
    }

    let distRow = await db.getOne('SELECT id, name_en FROM districts WHERE id = $1', [districtId]);
    if (!distRow && b.district_name) {
      distRow = await db.getOne('SELECT id, name_en FROM districts WHERE LOWER(name_en) = LOWER($1)', [String(b.district_name).trim()]);
    }
    const resolvedDistId = distRow ? distRow.id : districtId;

    let talukRow = talukId ? await db.getOne('SELECT id, name_en FROM taluks WHERE id = $1 AND district_id = $2', [talukId, resolvedDistId]) : null;
    if (!talukRow && b.taluk_name) {
      talukRow = await db.getOne('SELECT id, name_en FROM taluks WHERE LOWER(name_en) = LOWER($1) AND district_id = $2', [String(b.taluk_name).trim(), resolvedDistId]);
    }

    let constRow = await db.getOne('SELECT id, name_en FROM constituencies WHERE id = $1 AND district_id = $2', [constituencyId, resolvedDistId]);
    if (!constRow && b.constituency_name) {
      constRow = await db.getOne('SELECT id, name_en FROM constituencies WHERE LOWER(name_en) = LOWER($1) AND district_id = $2', [String(b.constituency_name).trim(), resolvedDistId]);
    }

    if (!distRow || !constRow) {
      return res.status(400).json({ error: 'Invalid District or Assembly Constituency selection.' });
    }

    const membershipId = await db.generateNextMembershipId(new Date().getFullYear());
    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
    const status = rule.default_status || 'Registered';
    const regDate = new Date().toISOString();

    await db.run(
      `INSERT INTO members (
        membership_id, full_name, date_of_birth, age, gender, guardian_name,
        mobile_number, whatsapp_number, email, photo_path, state,
        district_id, district_name, taluk_id, taluk_name, constituency_id, constituency_name,
        town_village, ward_number, full_address, pin_code, occupation, education,
        status, card_type, otp_verified, consent_accepted, registration_date
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        $12, $13, $14, $15, $16, $17,
        $18, $19, $20, $21, $22, $23,
        $24, $25, $26, 1, $27
      )`,
      [
        membershipId, fullName, dob, age, gender, guardianName,
        mobile || `NA-${membershipId}`, whatsapp, email || null, photoPath, state,
        distRow.id, distRow.name_en, talukRow ? talukRow.id : null, talukRow ? talukRow.name_en : '-', constRow.id, constRow.name_en,
        townVillage || '-', wardNumber || '-', fullAddress, pinCode, occupation || '-', education || null,
        status, 'Registration-Issued', otpVerifiedFlag, regDate
      ]
    );

    const member = await db.getOne('SELECT * FROM members WHERE membership_id = $1', [membershipId]);
    const verifyUrl = `${getBaseUrl(req)}/verify.html?id=${encodeURIComponent(membershipId)}`;
    const qrDataUrl = await cardGenerator.generateQrDataUrl(verifyUrl);

    res.status(201).json({
      success: true,
      member: {
        ...member,
        masked_mobile: cardGenerator.maskMobile(member.mobile_number),
        photo_url: member.photo_path,
        qr_data_url: qrDataUrl
      }
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Registration failed on server.' });
  }
});

app.get('/api/public/verify/:membershipId', async (req, res) => {
  const membershipId = String(req.params.membershipId || '').trim().toUpperCase();
  const member = await db.getOne('SELECT * FROM members WHERE UPPER(membership_id) = $1', [membershipId]);
  if (!member) {
    return res.status(404).json({ valid: false, error: 'Membership ID not found.' });
  }
  res.json({
    valid: true,
    member: {
      membership_id: member.membership_id,
      full_name: member.full_name,
      age: member.age,
      gender: member.gender,
      masked_mobile: cardGenerator.maskMobile(member.mobile_number),
      district_name: member.district_name,
      taluk_name: member.taluk_name,
      constituency_name: member.constituency_name,
      registration_date: member.registration_date,
      status: member.status,
      card_type: member.card_type
    }
  });
});

app.get('/api/members/:membershipId/qr', async (req, res) => {
  const membershipId = String(req.params.membershipId || '').trim();
  const verifyUrl = `${getBaseUrl(req)}/verify.html?id=${encodeURIComponent(membershipId)}`;
  const buf = await cardGenerator.generateQrBuffer(verifyUrl);
  res.setHeader('Content-Type', 'image/png');
  res.send(buf);
});

app.get('/api/members/:membershipId/card.pdf', async (req, res) => {
  const membershipId = String(req.params.membershipId || '').trim().toUpperCase();
  const member = await db.getOne('SELECT * FROM members WHERE UPPER(membership_id) = $1', [membershipId]);
  if (!member) return res.status(404).json({ error: 'Member not found' });

  const pdfBuffer = await cardGenerator.generateCr80PdfBuffer(member, getBaseUrl(req), { publicView: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${member.membership_id}-YoungADMK-ID.pdf"`);
  res.send(pdfBuffer);
});

// ==================== ADMIN AUTH ROUTES ====================

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const identifier = String(req.body.identifier || '').trim();
  const password = String(req.body.password || '');
  if (!identifier || !password) return res.status(400).json({ error: 'Username/email and password required.' });

  const admin = await db.getOne(
    'SELECT * FROM admins WHERE (username = $1 OR email = $1) AND (is_active = 1 OR is_active = TRUE)',
    [identifier]
  );
  if (!admin) return res.status(401).json({ error: 'Invalid credentials.' });

  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials.' });

  const token = jwt.sign(
    { id: admin.id, username: admin.username, email: admin.email, role: admin.role },
    JWT_SECRET,
    { expiresIn: '4h' }
  );

  await logAdminActivity({ admin: { id: admin.id, username: admin.username }, ip: req.ip }, 'ADMIN_LOGIN', 'admin', admin.id, 'Successful login');

  res.json({
    token,
    admin: { id: admin.id, username: admin.username, email: admin.email, full_name: admin.full_name, role: admin.role }
  });
});

app.get('/api/auth/me', requireAdmin(), (req, res) => {
  res.json({ authenticated: true, admin: req.admin });
});

app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim();
  const admin = await db.getOne('SELECT id, email FROM admins WHERE email = $1', [email]);
  if (admin) {
    const resetToken = crypto.randomBytes(24).toString('hex');
    const resetExpires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await db.run('UPDATE admins SET reset_token = $1, reset_expires = $2 WHERE id = $3', [resetToken, resetExpires, admin.id]);
    console.log(`[ADMIN RESET] Token generated for ${admin.email} (valid 30m)`);
  }
  res.json({ message: 'If an admin account exists for that email, a password reset has been initiated.' });
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  const { email, reset_token, new_password } = req.body;
  if (!email || !reset_token || !new_password || new_password.length < 8) {
    return res.status(400).json({ error: 'Valid email, reset token, and 8+ char password required.' });
  }
  const admin = await db.getOne('SELECT * FROM admins WHERE email = $1 AND reset_token = $2', [email, reset_token]);
  if (!admin || new Date(admin.reset_expires) < new Date()) {
    return res.status(400).json({ error: 'Invalid or expired reset token.' });
  }
  const hash = await bcrypt.hash(new_password, 10);
  await db.run('UPDATE admins SET password_hash = $1, reset_token = NULL, reset_expires = NULL WHERE id = $2', [hash, admin.id]);
  res.json({ success: true, message: 'Password updated successfully.' });
});

// ==================== ADMIN DASHBOARD & ANALYTICS ====================

app.get('/api/admin/analytics', requireAdmin(), async (_, res) => {
  const members = await db.query('SELECT id, district_name, constituency_name, gender, status, registration_date FROM members');
  const districts = await db.query('SELECT COUNT(*) AS cnt FROM districts');

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthStr = now.toISOString().slice(0, 7);

  let today = 0;
  let thisMonth = 0;
  let pending = 0;
  let registered = 0;

  const distMap = {};
  const constMap = {};
  const monthMap = {};
  const genderMap = {};

  members.forEach((m) => {
    const reg = String(m.registration_date || '');
    if (reg.startsWith(todayStr)) today++;
    if (reg.startsWith(monthStr)) thisMonth++;
    if (m.status === 'Pending') pending++;
    else if (m.status === 'Registered' || m.status === 'Verified') registered++;

    distMap[m.district_name] = (distMap[m.district_name] || 0) + 1;
    if (m.constituency_name) {
      constMap[m.constituency_name] = (constMap[m.constituency_name] || 0) + 1;
    }
    const ym = reg.slice(0, 7) || monthStr;
    monthMap[ym] = (monthMap[ym] || 0) + 1;
    genderMap[m.gender] = (genderMap[m.gender] || 0) + 1;
  });

  const toList = (obj) => Object.entries(obj).map(([label, count]) => ({ label, count }));

  res.json({
    summary: {
      total: members.length,
      today,
      thisMonth,
      districtCount: Number(districts[0]?.cnt || 0),
      pending,
      registered
    },
    byDistrict: toList(distMap),
    byConstituency: toList(constMap).sort((a, b) => b.count - a.count).slice(0, 12),
    byMonth: toList(monthMap).sort((a, b) => a.label.localeCompare(b.label)),
    byGender: toList(genderMap)
  });
});

// ==================== MEMBER MANAGEMENT ====================

function buildMemberFilterSql(queryParams) {
  const clauses = [];
  const params = [];
  let idx = 1;

  if (queryParams.q) {
    const term = `%${queryParams.q.trim()}%`;
    clauses.push(`(membership_id LIKE $${idx} OR full_name LIKE $${idx + 1} OR mobile_number LIKE $${idx + 2})`);
    params.push(term, term, term);
    idx += 3;
  }
  if (queryParams.districtId) {
    clauses.push(`district_id = $${idx++}`);
    params.push(Number(queryParams.districtId));
  }
  if (queryParams.talukId) {
    clauses.push(`taluk_id = $${idx++}`);
    params.push(Number(queryParams.talukId));
  }
  if (queryParams.constituencyId) {
    clauses.push(`constituency_id = $${idx++}`);
    params.push(Number(queryParams.constituencyId));
  }
  if (queryParams.status) {
    clauses.push(`status = $${idx++}`);
    params.push(queryParams.status);
  }
  if (queryParams.date) {
    clauses.push(`registration_date LIKE $${idx++}`);
    params.push(`${queryParams.date}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return { where, params };
}

app.get('/api/admin/members', requireAdmin(), async (req, res) => {
  const { where, params } = buildMemberFilterSql(req.query);
  const rows = await db.query(`SELECT * FROM members ${where} ORDER BY id DESC`, params);
  res.json(rows);
});

app.get('/api/admin/members/by-code/:membershipId', requireAdmin(), async (req, res) => {
  const m = await db.getOne('SELECT * FROM members WHERE membership_id = $1', [req.params.membershipId]);
  if (!m) return res.status(404).json({ error: 'Not found' });
  const verifyUrl = `${getBaseUrl(req)}/verify.html?id=${encodeURIComponent(m.membership_id)}`;
  const qrDataUrl = await cardGenerator.generateQrDataUrl(verifyUrl);
  res.json({ ...m, photo_url: m.photo_path, qr_data_url: qrDataUrl });
});

app.get('/api/admin/members/:id', requireAdmin(), async (req, res) => {
  const m = await db.getOne('SELECT * FROM members WHERE id = $1', [Number(req.params.id)]);
  if (!m) return res.status(404).json({ error: 'Not found' });
  res.json(m);
});

app.put('/api/admin/members/:id', requireAdmin(), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.getOne('SELECT * FROM members WHERE id = $1', [id]);
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const { full_name, occupation, status, card_type, full_address } = req.body;
  await db.run(
    'UPDATE members SET full_name = $1, occupation = $2, status = $3, card_type = $4, full_address = $5, updated_at = $6 WHERE id = $7',
    [
      full_name || existing.full_name,
      occupation || existing.occupation,
      status || existing.status,
      card_type || existing.card_type,
      full_address || existing.full_address,
      new Date().toISOString(),
      id
    ]
  );
  await logAdminActivity(req, 'UPDATE_MEMBER', 'member', existing.membership_id, `Status=${status || existing.status}`);
  res.json({ success: true });
});

app.delete('/api/admin/members/:id', requireAdmin(), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.getOne('SELECT membership_id FROM members WHERE id = $1', [id]);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  await db.run('DELETE FROM members WHERE id = $1', [id]);
  await logAdminActivity(req, 'DELETE_MEMBER', 'member', existing.membership_id, 'Deleted member record');
  res.json({ success: true });
});

// ==================== EXCEL EXPORT ====================

app.get('/api/admin/export/excel', requireAdmin(), async (req, res) => {
  const mode = String(req.query.mode || 'all');
  let members = await db.query('SELECT * FROM members ORDER BY id ASC');

  if (mode === 'district') {
    const did = Number(req.query.districtId);
    if (!did) return res.status(400).json({ error: 'Please select a district.' });
    members = members.filter((m) => Number(m.district_id) === did);
  } else if (mode === 'taluk') {
    const tid = Number(req.query.talukId);
    if (!tid) return res.status(400).json({ error: 'Please select a taluk.' });
    members = members.filter((m) => Number(m.taluk_id) === tid);
  } else if (mode === 'constituency') {
    const cid = Number(req.query.constituencyId);
    if (!cid) return res.status(400).json({ error: 'Please select a constituency.' });
    members = members.filter((m) => Number(m.constituency_id) === cid);
  } else if (mode === 'today') {
    const todayStr = new Date().toISOString().slice(0, 10);
    members = members.filter((m) => String(m.registration_date).startsWith(todayStr));
  } else if (mode === 'monthly') {
    const monthStr = new Date().toISOString().slice(0, 7);
    members = members.filter((m) => String(m.registration_date).startsWith(monthStr));
  } else if (mode === 'range') {
    const from = req.query.from ? new Date(req.query.from) : null;
    const to = req.query.to ? new Date(req.query.to + 'T23:59:59Z') : null;
    if (!from || !to) return res.status(400).json({ error: 'Select both From and To dates.' });
    members = members.filter((m) => {
      const d = new Date(m.registration_date);
      return d >= from && d <= to;
    });
  }

  const buffer = await generateMembersWorkbookBuffer(members, `Members-${mode}`);
  await logAdminActivity(req, 'EXPORT_EXCEL', 'export', mode, `Exported ${members.length} records`);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="YoungADMK-Members-${mode}.xlsx"`);
  res.send(buffer);
});

// ==================== DISTRICT / TALUK / CONSTITUENCY / WARD CRUD ====================

app.get('/api/admin/districts', requireAdmin(), async (_, res) => {
  res.json(await db.query('SELECT * FROM districts ORDER BY name_en'));
});

app.post('/api/admin/districts', requireAdmin(), async (req, res) => {
  const { name_en, name_ta, code } = req.body;
  if (!name_en || !name_ta) return res.status(400).json({ error: 'English and Tamil names required.' });
  await db.run('INSERT INTO districts (name_en, name_ta, code) VALUES ($1, $2, $3)', [name_en.trim(), name_ta.trim(), code || null]);
  await logAdminActivity(req, 'ADD_DISTRICT', 'district', name_en);
  res.status(201).json({ success: true });
});

app.delete('/api/admin/districts/:id', requireAdmin(), async (req, res) => {
  await db.run('DELETE FROM districts WHERE id = $1', [Number(req.params.id)]);
  res.json({ success: true });
});

app.get('/api/admin/taluks', requireAdmin(), async (_, res) => {
  res.json(await db.query('SELECT t.*, d.name_en AS district_name FROM taluks t LEFT JOIN districts d ON t.district_id = d.id ORDER BY t.name_en'));
});

app.post('/api/admin/taluks', requireAdmin(), async (req, res) => {
  const { district_id, name_en, name_ta } = req.body;
  await db.run('INSERT INTO taluks (district_id, name_en, name_ta) VALUES ($1, $2, $3)', [Number(district_id), name_en.trim(), name_ta.trim()]);
  await logAdminActivity(req, 'ADD_TALUK', 'taluk', name_en);
  res.status(201).json({ success: true });
});

app.delete('/api/admin/taluks/:id', requireAdmin(), async (req, res) => {
  await db.run('DELETE FROM taluks WHERE id = $1', [Number(req.params.id)]);
  res.json({ success: true });
});

app.get('/api/admin/constituencies', requireAdmin(), async (_, res) => {
  res.json(await db.query('SELECT c.*, d.name_en AS district_name FROM constituencies c LEFT JOIN districts d ON c.district_id = d.id ORDER BY c.name_en'));
});

app.post('/api/admin/constituencies', requireAdmin(), async (req, res) => {
  const { district_id, name_en, name_ta, ac_number } = req.body;
  await db.run('INSERT INTO constituencies (district_id, name_en, name_ta, ac_number) VALUES ($1, $2, $3, $4)', [Number(district_id), name_en.trim(), name_ta.trim(), ac_number || null]);
  await logAdminActivity(req, 'ADD_CONSTITUENCY', 'constituency', name_en);
  res.status(201).json({ success: true });
});

app.delete('/api/admin/constituencies/:id', requireAdmin(), async (req, res) => {
  await db.run('DELETE FROM constituencies WHERE id = $1', [Number(req.params.id)]);
  res.json({ success: true });
});

app.get('/api/admin/wards', requireAdmin(), async (_, res) => {
  res.json(await db.query('SELECT * FROM wards ORDER BY id DESC'));
});

app.post('/api/admin/wards', requireAdmin(), async (req, res) => {
  const { district_id, ward_number, town_village } = req.body;
  await db.run('INSERT INTO wards (district_id, ward_number, town_village) VALUES ($1, $2, $3)', [Number(district_id), ward_number.trim(), town_village || null]);
  res.status(201).json({ success: true });
});

app.delete('/api/admin/wards/:id', requireAdmin(), async (req, res) => {
  await db.run('DELETE FROM wards WHERE id = $1', [Number(req.params.id)]);
  res.json({ success: true });
});

// ==================== ELIGIBILITY, LOGS & BACKUP ====================

app.put('/api/admin/eligibility', requireAdmin(), async (req, res) => {
  const { min_age, max_age, require_otp, default_status } = req.body;
  await db.run(
    'UPDATE eligibility_rules SET min_age = $1, max_age = $2, require_otp = $3, default_status = $4, updated_at = $5 WHERE id = 1',
    [Number(min_age), Number(max_age), require_otp ? 1 : 0, default_status || 'Registered', new Date().toISOString()]
  );
  await logAdminActivity(req, 'UPDATE_ELIGIBILITY', 'settings', '1', `Age ${min_age}-${max_age}, OTP=${require_otp}`);
  res.json({ success: true });
});

app.get('/api/admin/logs', requireAdmin(), async (_, res) => {
  res.json(await db.query('SELECT * FROM admin_activity_logs ORDER BY id DESC LIMIT 100'));
});

app.get('/api/admin/backup', requireAdmin(), async (req, res) => {
  const [districts, taluks, constituencies, wards, members, rules] = await Promise.all([
    db.query('SELECT * FROM districts'),
    db.query('SELECT * FROM taluks'),
    db.query('SELECT * FROM constituencies'),
    db.query('SELECT * FROM wards'),
    db.query('SELECT * FROM members'),
    db.query('SELECT * FROM eligibility_rules')
  ]);
  await logAdminActivity(req, 'DOWNLOAD_BACKUP', 'system', 'backup', `Members=${members.length}`);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="youngadmk-backup.json"');
  res.send(JSON.stringify({ exported_at: new Date().toISOString(), districts, taluks, constituencies, wards, members, rules }, null, 2));
});

async function startServer() {
  await ensureInitialized();
  app.listen(PORT, () => {
    console.log(`Young ADMK Membership Portal running on http://localhost:${PORT} (DB: ${db.getMode()})`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer, ensureInitialized };
