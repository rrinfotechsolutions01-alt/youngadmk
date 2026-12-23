const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

// CR80 dimensions in PDF points (1 mm = 2.83465 pt): 85.6mm x 53.98mm
const CR80_W = 242.65;
const CR80_H = 153.01;

function maskMobile(num) {
  const clean = String(num || '').replace(/\D/g, '');
  if (clean.length < 4) return '******';
  return 'XXXXXX' + clean.slice(-4);
}

async function generateQrDataUrl(verifyUrl) {
  return QRCode.toDataURL(verifyUrl, {
    width: 260,
    margin: 1,
    color: { dark: '#011510', light: '#ffffff' }
  });
}

async function generateQrBuffer(verifyUrl) {
  return QRCode.toBuffer(verifyUrl, {
    width: 260,
    margin: 1,
    color: { dark: '#011510', light: '#ffffff' }
  });
}

async function generateCr80PdfBuffer(member, baseUrl, options = { publicView: true }) {
  const verifyUrl = `${baseUrl}/verify.html?id=${encodeURIComponent(member.membership_id)}`;
  const qrBuffer = await generateQrBuffer(verifyUrl);

  const staticDir = fs.existsSync(path.join(__dirname, '..', 'public'))
    ? path.join(__dirname, '..', 'public')
    : path.join(__dirname, '..', 'index.html');
  const logoPath = path.join(staticDir, 'images', 'admk-logo.png');
  const mgrPath = path.join(staticDir, 'images', 'id-mgr.jpeg');
  const ammaPath = path.join(staticDir, 'images', 'id-amma.jpeg');
  const epsPath = path.join(staticDir, 'images', 'id-eps.jpeg');

  let memberPhotoPath = null;
  if (member.photo_path) {
    const candidate = path.join(__dirname, '..', member.photo_path.replace(/^\//, ''));
    if (fs.existsSync(candidate)) memberPhotoPath = candidate;
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [CR80_W, CR80_H], margin: 0 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // ================= PAGE 1: FRONT (PURE WHITE #FFFFFF) =================
    doc.save();
    doc.roundedRect(2, 2, CR80_W - 4, CR80_H - 4, 10).clip();
    doc.rect(0, 0, CR80_W, CR80_H).fill('#FFFFFF');
    // Subtle light grey watermark
    if (fs.existsSync(logoPath)) {
      doc.save();
      doc.opacity(0.06);
      doc.image(logoPath, CR80_W / 2 - 42, CR80_H / 2 - 42, { width: 84, height: 84 });
      doc.restore();
    }
    // Flag stripe top (clipped cleanly inside rounded card corners)
    doc.rect(0, 2, CR80_W / 3, 3.5).fill('#000000');
    doc.rect(CR80_W / 3, 2, CR80_W / 3, 3.5).fill('#E5E7EB');
    doc.rect((CR80_W * 2) / 3, 2, CR80_W / 3, 3.5).fill('#E53935');
    doc.restore();
    // Royal Gold border with smooth CR80 curve
    doc.roundedRect(2, 2, CR80_W - 4, CR80_H - 4, 10).lineWidth(1.5).stroke('#D9A400');

    // Header
    if (fs.existsSync(logoPath)) doc.image(logoPath, 9, 8, { width: 20, height: 20 });
    doc.fillColor('#E53935').font('Helvetica-Bold').fontSize(9.5).text('YOUNG', 32, 10, { continued: true });
    doc.fillColor('#0B3D2E').text(' ADMK');
    doc.fillColor('#0B3D2E').font('Helvetica-Bold').fontSize(5.5).text('TAMIL NADU YOUTH WING', 32, 20);

    // Leader circles (top right): 1st = MGR, 2nd = EPS (center), 3rd = Amma (right)
    const drawCircleImg = (imgPath, cx, cy, r) => {
      doc.save();
      doc.circle(cx, cy, r).clip();
      if (fs.existsSync(imgPath)) doc.image(imgPath, cx - r, cy - r, { width: r * 2, height: r * 2 });
      doc.restore();
      doc.circle(cx, cy, r).lineWidth(1).stroke('#D9A400');
    };
    drawCircleImg(mgrPath, 194, 18, 8.5);
    drawCircleImg(ammaPath, 226, 18, 8.5);
    drawCircleImg(epsPath, 210, 18, 10.5);

    doc.moveTo(8, 31).lineTo(CR80_W - 8, 31).lineWidth(0.75).stroke('#D9A400');

    // Member Photo
    doc.roundedRect(10, 38, 52, 62, 5).lineWidth(1.2).stroke('#D9A400');
    if (memberPhotoPath) {
      doc.save();
      doc.roundedRect(11, 39, 50, 60, 4).clip();
      doc.image(memberPhotoPath, 11, 39, { fit: [50, 60], align: 'center', valign: 'center' });
      doc.restore();
    } else {
      doc.fillColor('#555555').font('Helvetica').fontSize(6.5).text('NO PHOTO', 15, 66, { width: 42, align: 'center' });
    }

    // Member Details
    const x = 68;
    doc.fillColor('#123B2A').font('Helvetica-Bold').fontSize(9.5).text(member.full_name || '-', x, 37, { width: 165, ellipsis: true });
    doc.fillColor('#B48300').font('Courier-Bold').fontSize(7.8).text(member.membership_id, x, 49);

    const rawMobile = (member.mobile_number && !String(member.mobile_number).startsWith('NA-'))
      ? member.mobile_number
      : (member.whatsapp_number || '-');
    const mobileText = rawMobile;
    const drawField = (lbl, val, fx, fy, w = 80) => {
      doc.fillColor('#555555').font('Helvetica').fontSize(5).text(lbl.toUpperCase(), fx, fy);
      doc.fillColor('#292929').font('Helvetica-Bold').fontSize(6.6).text(String(val || '-'), fx, fy + 6, { width: w, ellipsis: true });
    };

    drawField('Age / Gender', `${member.age} / ${member.gender}`, x, 61, 80);
    drawField('Mobile', mobileText, x + 84, 61, 80);
    drawField('District', member.district_name, x, 77, 164);
    drawField('Assembly Constituency', member.constituency_name, x, 93, 164);

    // Footer Front
    doc.moveTo(8, 128).lineTo(CR80_W - 8, 128).lineWidth(0.5).stroke('#D9A400');
    const regDate = new Date(member.registration_date || Date.now()).toLocaleDateString('en-IN');
    doc.fillColor('#292929').font('Helvetica-Bold').fontSize(6).text(`Reg: ${regDate}`, 10, 134);
    const issuanceText = member.card_type === 'Authorized'
      ? 'AUTHORIZED MEMBERSHIP CARD'
      : 'REGISTRATION-ISSUED DIGITAL CARD';
    doc.fillColor('#0B3D2E').font('Helvetica-Bold').fontSize(5.5).text(issuanceText, 102, 134, { width: 130, align: 'right' });

    // ================= PAGE 2: BACK (PURE WHITE #FFFFFF) =================
    doc.addPage({ size: [CR80_W, CR80_H], margin: 0 });
    doc.save();
    doc.roundedRect(2, 2, CR80_W - 4, CR80_H - 4, 10).clip();
    doc.rect(0, 0, CR80_W, CR80_H).fill('#FFFFFF');
    if (fs.existsSync(logoPath)) {
      doc.save();
      doc.opacity(0.06);
      doc.image(logoPath, CR80_W / 2 - 42, CR80_H / 2 - 42, { width: 84, height: 84 });
      doc.restore();
    }
    doc.rect(0, 2, CR80_W / 3, 3.5).fill('#000000');
    doc.rect(CR80_W / 3, 2, CR80_W / 3, 3.5).fill('#E5E7EB');
    doc.rect((CR80_W * 2) / 3, 2, CR80_W / 3, 3.5).fill('#E53935');
    doc.restore();
    doc.roundedRect(2, 2, CR80_W - 4, CR80_H - 4, 10).lineWidth(1.5).stroke('#D9A400');

    if (fs.existsSync(logoPath)) doc.image(logoPath, 9, 8, { width: 18, height: 18 });
    doc.fillColor('#E53935').font('Helvetica-Bold').fontSize(9).text('YOUNG', 30, 10, { continued: true });
    doc.fillColor('#0B3D2E').text(' ADMK');
    doc.fillColor('#0B3D2E').font('Helvetica-Bold').fontSize(6).text(`STATUS: ${(member.status || 'Registered').toUpperCase()}`, 155, 12, { width: 78, align: 'right' });
    doc.moveTo(8, 29).lineTo(CR80_W - 8, 29).lineWidth(0.75).stroke('#D9A400');

    // Left details on back
    doc.fillColor('#0B3D2E').font('Helvetica-Bold').fontSize(6.5).text('MEMBERSHIP VERIFICATION', 12, 36);
    doc.fillColor('#292929').font('Helvetica').fontSize(6.5)
      .text(`ID: ${member.membership_id}`, 12, 49)
      .text(`State: ${member.state || 'Tamil Nadu'}`, 12, 61);
    doc.fillColor('#555555').fontSize(5.5)
      .text('Scan the QR code to verify membership authenticity on the Young ADMK portal.', 12, 78, { width: 135 });
    doc.fillColor('#555555').fontSize(5.2)
      .text(`Note: ${issuanceText}.`, 12, 106, { width: 135 });

    // QR Code box on back right
    doc.roundedRect(160, 36, 70, 70, 4).fill('#FFFFFF').lineWidth(1.2).stroke('#D9A400');
    doc.image(qrBuffer, 163, 39, { width: 64, height: 64 });
    doc.fillColor('#0B3D2E').font('Helvetica-Bold').fontSize(5.5).text('SCAN TO VERIFY', 160, 110, { width: 70, align: 'center' });

    doc.moveTo(8, 128).lineTo(CR80_W - 8, 128).lineWidth(0.5).stroke('#D9A400');
    doc.fillColor('#555555').font('Helvetica').fontSize(6).text('https://youngadmk.com', 10, 134);
    doc.fillColor('#B48300').font('Helvetica-Bold').fontSize(6).text('CR80 DIGITAL ID', 150, 134, { width: 82, align: 'right' });

    doc.end();
  });
}

module.exports = {
  maskMobile,
  generateQrDataUrl,
  generateQrBuffer,
  generateCr80PdfBuffer
};
