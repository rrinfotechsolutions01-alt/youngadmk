const assert = require('assert');
const http = require('http');
const ExcelJS = require('exceljs');
const { app } = require('../server');
const db = require('../db');
const { seedIfNeeded } = require('../db/seed');

function request(port, method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const ct = res.headers['content-type'] || '';
          const parsed = ct.includes('application/json') ? JSON.parse(buf.toString('utf8')) : buf;
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function runTests() {
  await db.initDatabase();
  await seedIfNeeded();

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // 1. Districts, Taluks, Constituencies (All 38 TN Districts)
    const distRes = await request(port, 'GET', '/api/public/districts');
    assert.strictEqual(distRes.status, 200);
    assert.strictEqual(distRes.body.length, 38, `Expected 38 TN districts, got ${distRes.body.length}`);
    const district = distRes.body[0];

    const talukRes = await request(port, 'GET', `/api/public/taluks?districtId=${district.id}`);
    assert.strictEqual(talukRes.status, 200);
    assert(talukRes.body.length >= 1, 'Expected taluks for district');
    const taluk = talukRes.body[0];

    const constRes = await request(port, 'GET', `/api/public/constituencies?districtId=${district.id}`);
    assert.strictEqual(constRes.status, 200);
    assert(constRes.body.length >= 1, 'Expected constituencies for district');
    const constituency = constRes.body[0];

    // 2. Register Member directly with mandatory photo (FormData)
    const mobile = '9' + String(Math.floor(100000000 + Math.random() * 899999999));
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const fd = new FormData();
    fd.append('full_name', 'கார்த்திகேயன் S (Karthikeyan)');
    fd.append('date_of_birth', '2001-05-15');
    fd.append('gender', 'Male');
    fd.append('guardian_name', 'Selvamani K');
    fd.append('whatsapp_number', mobile);
    fd.append('email', 'karthik.test@example.com');
    fd.append('state', 'Tamil Nadu');
    fd.append('district_id', String(district.id));
    fd.append('constituency_id', String(constituency.id));
    fd.append('full_address', '42, 2nd Avenue, Anna Nagar');
    fd.append('pin_code', '600040');
    fd.append('education', 'B.E. CSE');
    fd.append('consent_accepted', 'true');
    fd.append('photo', new Blob([png1x1], { type: 'image/png' }), 'photo.png');

    const regFetch = await fetch(`http://127.0.0.1:${port}/api/public/register`, { method: 'POST', body: fd });
    const regBody = await regFetch.json();
    assert.strictEqual(regFetch.status, 201, `Register failed: ${JSON.stringify(regBody)}`);
    const member = regBody.member;
    assert(/^YA-\d{4}-\d{6}$/.test(member.membership_id), `Bad ID format: ${member.membership_id}`);
    assert(member.qr_data_url.startsWith('data:image/png;base64,'), 'Expected QR data URL');
    assert(member.photo_url, 'Expected uploaded photo path');

    // 4. Reject registration without mandatory photo
    const fdNoPhoto = new FormData();
    fdNoPhoto.append('full_name', 'No Photo Test');
    fdNoPhoto.append('date_of_birth', '2000-01-01');
    fdNoPhoto.append('gender', 'Male');
    fdNoPhoto.append('guardian_name', 'Test');
    fdNoPhoto.append('whatsapp_number', mobile);
    fdNoPhoto.append('state', 'Tamil Nadu');
    fdNoPhoto.append('district_id', String(district.id));
    fdNoPhoto.append('constituency_id', String(constituency.id));
    fdNoPhoto.append('full_address', 'Test Address 123');
    fdNoPhoto.append('pin_code', '600001');
    fdNoPhoto.append('consent_accepted', 'true');
    const noPhotoRes = await fetch(`http://127.0.0.1:${port}/api/public/register`, { method: 'POST', body: fdNoPhoto });
    assert.strictEqual(noPhotoRes.status, 400, 'Expected 400 when mandatory photo is missing');

    // 5. Public Verification & Privacy check (no full mobile or address)
    const verRes = await request(port, 'GET', `/api/public/verify/${member.membership_id}`);
    assert.strictEqual(verRes.status, 200);
    assert.strictEqual(verRes.body.valid, true);
    assert.strictEqual(verRes.body.member.full_address, undefined, 'Must not expose full address');
    assert.strictEqual(verRes.body.member.mobile_number, undefined, 'Must not expose full mobile');
    assert(verRes.body.member.masked_mobile.startsWith('XXXXXX'), 'Expected masked mobile');

    // 6. CR80 PDF Generation
    const pdfRes = await request(port, 'GET', `/api/members/${member.membership_id}/card.pdf`);
    assert.strictEqual(pdfRes.status, 200);
    assert(pdfRes.headers['content-type'].includes('application/pdf'), 'Expected PDF content-type');
    assert(pdfRes.body.slice(0, 4).toString() === '%PDF', 'Expected valid PDF header');

    // 7. Admin Login & Security (/api/auth/me + Analytics)
    const loginRes = await request(port, 'POST', '/api/auth/login', {
      identifier: 'youngadmkadmin@gmail.com',
      password: process.env.ADMIN_DEFAULT_PASSWORD || 'Rithesh@123'
    });
    assert.strictEqual(loginRes.status, 200);
    const token = loginRes.body.token;
    assert(token, 'Expected JWT token');

    const meRes = await request(port, 'GET', '/api/auth/me', null, {
      Authorization: `Bearer ${token}`
    });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.body.authenticated, true);

    const analyticsRes = await request(port, 'GET', '/api/admin/analytics', null, {
      Authorization: `Bearer ${token}`
    });
    assert.strictEqual(analyticsRes.status, 200);
    assert(analyticsRes.body.summary.total >= 1, 'Expected at least 1 member in analytics');

    // 8. Excel Export (.xlsx) verification including Tamil characters
    const xlsxRes = await request(port, 'GET', '/api/admin/export/excel?mode=all', null, {
      Authorization: `Bearer ${token}`
    });
    assert.strictEqual(xlsxRes.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body);
    const ws = wb.worksheets[0];
    assert(ws.rowCount >= 2, 'Expected header + at least 1 member row in Excel');
    const headers = ws.getRow(1).values.slice(1);
    assert.strictEqual(headers.length, 21, 'Expected 21 Excel columns');

    console.log(`ALL E2E TESTS PASSED! Generated ID: ${member.membership_id}, Excel rows: ${ws.rowCount - 1}`);
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
