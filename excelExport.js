const ExcelJS = require('exceljs');

const EXCEL_COLUMNS = [
  { header: 'S.No', key: 'sno', width: 8 },
  { header: 'Membership ID', key: 'membership_id', width: 20 },
  { header: 'Full Name', key: 'full_name', width: 24 },
  { header: 'Date of Birth', key: 'date_of_birth', width: 14 },
  { header: 'Age', key: 'age', width: 8 },
  { header: 'Gender', key: 'gender', width: 12 },
  { header: 'Mobile Number', key: 'mobile_number', width: 16 },
  { header: 'WhatsApp Number', key: 'whatsapp_number', width: 16 },
  { header: 'Email', key: 'email', width: 24 },
  { header: 'State', key: 'state', width: 16 },
  { header: 'District', key: 'district_name', width: 20 },
  { header: 'Taluk', key: 'taluk_name', width: 20 },
  { header: 'Assembly Constituency', key: 'constituency_name', width: 24 },
  { header: 'Village / Town', key: 'town_village', width: 20 },
  { header: 'Ward Number', key: 'ward_number', width: 14 },
  { header: 'Full Address', key: 'full_address', width: 34 },
  { header: 'PIN Code', key: 'pin_code', width: 12 },
  { header: 'Occupation', key: 'occupation', width: 18 },
  { header: 'Education', key: 'education', width: 18 },
  { header: 'Registration Date', key: 'registration_date', width: 18 },
  { header: 'Membership Status', key: 'status', width: 18 }
];

async function generateMembersWorkbookBuffer(members, sheetTitle = 'Young ADMK Members') {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Young ADMK Membership Portal';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  sheet.columns = EXCEL_COLUMNS;

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFBF24' }, size: 11, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF022C22' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD4AF37' } },
      bottom: { style: 'medium', color: { argb: 'FFD4AF37' } }
    };
  });

  members.forEach((m, index) => {
    const row = sheet.addRow({
      sno: index + 1,
      membership_id: m.membership_id,
      full_name: m.full_name,
      date_of_birth: m.date_of_birth ? new Date(m.date_of_birth) : '',
      age: m.age,
      gender: m.gender,
      mobile_number: m.mobile_number,
      whatsapp_number: m.whatsapp_number,
      email: m.email || '',
      state: m.state || 'Tamil Nadu',
      district_name: m.district_name,
      taluk_name: m.taluk_name,
      constituency_name: m.constituency_name,
      town_village: m.town_village,
      ward_number: m.ward_number,
      full_address: m.full_address,
      pin_code: m.pin_code,
      occupation: m.occupation,
      education: m.education || '',
      registration_date: m.registration_date ? new Date(m.registration_date) : '',
      status: m.status
    });
    row.getCell('date_of_birth').numFmt = 'yyyy-mm-dd';
    row.getCell('registration_date').numFmt = 'yyyy-mm-dd hh:mm';
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: EXCEL_COLUMNS.length }
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

module.exports = { generateMembersWorkbookBuffer };
