// Bilingual Tamil & English dictionary for Young ADMK Portal
const I18N = {
  ta: {
    nav_register: 'உறுப்பினர் பதிவு',
    nav_verify: 'அட்டை சரிபார்ப்பு',
    nav_admin: 'நிர்வாகி உள்நுழைவு',
    hero_badge: 'தமிழ்நாடு இளைஞர் அணி • அதிகாரப்பூர்வ பதிவு தளம்',
    hero_title_en: 'YOUNG ADMK MEMBERSHIP REGISTRATION',
    hero_title_ta: 'தமிழ்நாடு இளைஞர் அணி உறுப்பினர் பதிவு',
    hero_subtitle: 'ஒற்றுமை | ஒழுக்கம் | சேவை — உடனடி டிஜிட்டல் அடையாள அட்டை & QR சரிபார்ப்புடன்',
    sec_personal: '1. தனிப்பட்ட விவரங்கள் (Personal Details)',
    sec_location: '2. முகவரி & தொகுதி விவரங்கள் (Location Details)',
    sec_additional: '3. கூடுதல் விவரங்கள் (Additional Details)',
    lbl_full_name: 'முழுப் பெயர் (Full Name)',
    lbl_dob: 'பிறந்த தேதி (Date of Birth)',
    lbl_age: 'வயது (Age - Auto)',
    lbl_gender: 'பாலினம் (Gender)',
    lbl_guardian: 'தந்தை / கணவர் பெயர் (Father / Husband Name)',
    lbl_mobile: 'கைபேசி எண் (Mobile Number)',
    lbl_whatsapp: 'வாட்ஸ்அப் எண் (WhatsApp Number)',
    lbl_email: 'மின்னஞ்சல் (Email - Optional)',
    lbl_photo: 'சுயவிவரப் புகைப்படம் (Profile Photo - Optional)',
    lbl_state: 'மாநிலம் (State)',
    lbl_district: 'மாவட்டம் (District)',
    lbl_taluk: 'வட்டம் / தாலுகா (Taluk)',
    lbl_constituency: 'சட்டமன்றத் தொகுதி (Assembly Constituency)',
    lbl_town: 'நகரம் / கிராமம் (Town / Village)',
    lbl_ward: 'வார்டு எண் (Ward Number)',
    lbl_address: 'முழு முகவரி (Full Address)',
    lbl_pincode: 'அஞ்சல் குறியீடு (PIN Code)',
    lbl_occupation: 'தொழில் / பணி (Occupation)',
    lbl_education: 'கல்வித் தகுதி (Education Qualification - Optional)',
    btn_send_otp: 'OTP அனுப்பு (Send OTP)',
    btn_verify_otp: 'OTP சரிபார் (Verify OTP)',
    btn_submit: 'உறுப்பினர் பதிவை சமர்ப்பி (Complete Registration)',
    consent_text: 'எனது தனிப்பட்ட விவரங்களை Young ADMK உறுப்பினர் பதிவிற்காகவும் டிஜிட்டல் அடையாள அட்டை உருவாக்கத்திற்காகவும் பயன்படுத்த சம்மதிக்கிறேன் (தனியுரிமைக் கொள்கை).',
    card_preview_title: 'டிஜிட்டல் அடையாள அட்டை முன்னோட்டம் (CR80)',
    btn_download_png: 'PNG பதிவிறக்கம்',
    btn_download_pdf: 'PDF பதிவிறக்கம்',
    btn_print: 'அச்சிடு (Print)'
  },
  en: {
    nav_register: 'Membership Registration',
    nav_verify: 'Verify ID Card',
    nav_admin: 'Admin Login',
    hero_badge: 'TAMIL NADU YOUTH WING • OFFICIAL REGISTRATION PORTAL',
    hero_title_en: 'YOUNG ADMK MEMBERSHIP REGISTRATION',
    hero_title_ta: 'தமிழ்நாடு இளைஞர் அணி உறுப்பினர் பதிவு',
    hero_subtitle: 'Unity | Discipline | Service — Instant Digital CR80 ID Card & Secure QR Verification',
    sec_personal: '1. Personal Details (தனிப்பட்ட விவரங்கள்)',
    sec_location: '2. Location Details (முகவரி & தொகுதி விவரங்கள்)',
    sec_additional: '3. Additional Details (கூடுதல் விவரங்கள்)',
    lbl_full_name: 'Full Name (முழுப் பெயர்)',
    lbl_dob: 'Date of Birth (பிறந்த தேதி)',
    lbl_age: 'Age (Auto-calculated)',
    lbl_gender: 'Gender (பாலினம்)',
    lbl_guardian: "Father's / Husband's Name (தந்தை / கணவர் பெயர்)",
    lbl_mobile: 'Mobile Number (கைபேசி எண்)',
    lbl_whatsapp: 'WhatsApp Number (வாட்ஸ்அப் எண்)',
    lbl_email: 'Email (Optional)',
    lbl_photo: 'Profile Photograph (Optional)',
    lbl_state: 'State (மாநிலம்)',
    lbl_district: 'District (மாவட்டம்)',
    lbl_taluk: 'Taluk (வட்டம் / தாலுகா)',
    lbl_constituency: 'Assembly Constituency (சட்டமன்றத் தொகுதி)',
    lbl_town: 'Town / Village (நகரம் / கிராமம்)',
    lbl_ward: 'Ward Number (வார்டு எண்)',
    lbl_address: 'Full Address (முழு முகவரி)',
    lbl_pincode: 'PIN Code (அஞ்சல் குறியீடு)',
    lbl_occupation: 'Occupation (தொழில் / பணி)',
    lbl_education: 'Education Qualification (Optional)',
    btn_send_otp: 'Send OTP',
    btn_verify_otp: 'Verify OTP',
    btn_submit: 'Complete Registration & Generate ID Card',
    consent_text: 'I consent to the collection and processing of my details for Young ADMK membership registration and digital ID card generation under the Privacy Policy.',
    card_preview_title: 'Digital CR80 ID Card Preview',
    btn_download_png: 'Download PNG',
    btn_download_pdf: 'Download PDF',
    btn_print: 'Print Card'
  }
};

let currentLang = 'ta';

function applyLanguage(lang) {
  currentLang = lang;
  const dict = I18N[lang] || I18N.ta;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
  const btn = document.getElementById('langToggle');
  if (btn) btn.textContent = lang === 'ta' ? 'EN / தமிழ்' : 'தமிழ் / EN';
}

function toggleLanguage() {
  applyLanguage(currentLang === 'ta' ? 'en' : 'ta');
}

function showToast(message, type = 'info') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4200);
}
