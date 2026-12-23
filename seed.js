const bcrypt = require('bcryptjs');
const db = require('./index');
const ALL_TN_DISTRICTS = require('./tn-data');

async function seedIfNeeded() {
  // 1. Seed or update eligibility rules (OTP disabled per user request)
  const existingRule = await db.getOne('SELECT id FROM eligibility_rules WHERE id = 1');
  if (!existingRule) {
    await db.run(
      'INSERT INTO eligibility_rules (id, min_age, max_age, require_otp, allow_states, default_status) VALUES (1, 18, 40, 0, $1, $2)',
      ['Tamil Nadu,Puducherry', 'Registered']
    );
  } else {
    await db.run('UPDATE eligibility_rules SET require_otp = 0 WHERE id = 1');
  }

  // 2. Seed or update Super Admin account
  const adminEmail = process.env.ADMIN_EMAIL || 'youngadmkadmin@gmail.com';
  const adminPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'Rithesh@123';
  const hash = await bcrypt.hash(adminPassword, 12);

  const existingTarget = await db.getOne('SELECT id FROM admins WHERE email = $1 OR username = $1', [adminEmail]);
  if (!existingTarget) {
    const legacyAdmin = await db.getOne('SELECT id FROM admins WHERE username = $1', ['admin']);
    if (legacyAdmin) {
      await db.run(
        'UPDATE admins SET username = $1, email = $2, password_hash = $3, is_active = 1 WHERE id = $4',
        [adminEmail, adminEmail, hash, legacyAdmin.id]
      );
    } else {
      await db.run(
        'INSERT INTO admins (username, email, full_name, role, password_hash) VALUES ($1, $2, $3, $4, $5)',
        [adminEmail, adminEmail, 'Young ADMK Super Admin', 'super_admin', hash]
      );
    }
  }

  // 3. Seed/Upsert all 38 Tamil Nadu Districts, Taluks, and Assembly Constituencies
  for (const d of ALL_TN_DISTRICTS) {
    let distRow = await db.getOne('SELECT id FROM districts WHERE name_en = $1', [d.name_en]);
    if (!distRow) {
      await db.run(
        'INSERT INTO districts (name_en, name_ta, code) VALUES ($1, $2, $3)',
        [d.name_en, d.name_ta, d.code]
      );
      distRow = await db.getOne('SELECT id FROM districts WHERE name_en = $1', [d.name_en]);
    }

    for (const t of d.taluks) {
      const existsT = await db.getOne(
        'SELECT id FROM taluks WHERE district_id = $1 AND name_en = $2',
        [distRow.id, t.name_en]
      );
      if (!existsT) {
        await db.run(
          'INSERT INTO taluks (district_id, name_en, name_ta) VALUES ($1, $2, $3)',
          [distRow.id, t.name_en, t.name_ta]
        );
      }
    }

    for (const c of d.constituencies) {
      const existsC = await db.getOne(
        'SELECT id FROM constituencies WHERE district_id = $1 AND name_en = $2',
        [distRow.id, c.name_en]
      );
      if (!existsC) {
        await db.run(
          'INSERT INTO constituencies (district_id, name_en, name_ta, ac_number) VALUES ($1, $2, $3, $4)',
          [distRow.id, c.name_en, c.name_ta, c.ac]
        );
      }
    }
  }
}

module.exports = { seedIfNeeded };
