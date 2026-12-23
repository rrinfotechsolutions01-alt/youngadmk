document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('membershipForm');
  const dobEl = document.getElementById('dob');
  const ageEl = document.getElementById('age');
  const districtEl = document.getElementById('districtId');
  const talukEl = document.getElementById('talukId');
  const constituencyEl = document.getElementById('constituencyId');
  const mobileEl = document.getElementById('mobileNumber');
  const whatsappEl = document.getElementById('whatsappNumber');
  const sameAsMobileEl = document.getElementById('sameAsMobile');
  const photoEl = document.getElementById('photoFile');
  const cardContainer = document.getElementById('cardRenderContainer');

  const API_BASE = (window.location.protocol === 'file:' || (['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port !== '3000'))
    ? 'http://localhost:3000'
    : '';

  let eligibility = { min_age: 18, max_age: 40, require_otp: false };
  let usingStaticLocations = false;
  let uploadedPhotoPreview = '';
  let generatedMember = null;

  function calcAge(dobStr) {
    if (!dobStr) return '';
    const dob = new Date(dobStr);
    if (Number.isNaN(dob.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    return age >= 0 ? age : '';
  }

  function getPreviewData() {
    const distOpt = districtEl.options[districtEl.selectedIndex];
    const talukOpt = talukEl.options[talukEl.selectedIndex];
    const constOpt = constituencyEl.options[constituencyEl.selectedIndex];
    return {
      membership_id: generatedMember ? generatedMember.membership_id : 'YA-2026-PREVIEW',
      full_name: document.getElementById('fullName').value.trim() || 'உறுப்பினர் பெயர்',
      age: ageEl.value || '-',
      gender: document.getElementById('gender').value || '-',
      mobile_number: mobileEl.value.trim() || '9876543210',
      district_name: distOpt && distOpt.value ? distOpt.textContent : 'District',
      taluk_name: talukOpt && talukOpt.value ? talukOpt.textContent : 'Taluk',
      constituency_name: constOpt && constOpt.value ? constOpt.textContent : 'Assembly Constituency',
      town_village: document.getElementById('townVillage').value.trim() || '-',
      ward_number: document.getElementById('wardNumber').value.trim() || '-',
      state: document.getElementById('state').value || 'Tamil Nadu',
      registration_date: new Date().toISOString(),
      status: generatedMember ? generatedMember.status : 'Preview',
      card_type: generatedMember ? generatedMember.card_type : 'Registration-Issued',
      photo_url: generatedMember ? generatedMember.photo_url : uploadedPhotoPreview,
      qr_data_url: generatedMember ? generatedMember.qr_data_url : ''
    };
  }

  function refreshPreview() {
    if (generatedMember) return;
    YoungAdmkCard.renderFrontAndBack(cardContainer, getPreviewData(), { publicView: true });
  }

  function populateDistricts(districts) {
    districtEl.innerHTML = '<option value="">-- Select District / மாவட்டம் --</option>';
    districts.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.name_en} / ${d.name_ta}`;
      districtEl.appendChild(opt);
    });
  }

  // Load eligibility & districts
  try {
    const [eligRes, distRes] = await Promise.all([
      fetch(`${API_BASE}/api/public/eligibility`),
      fetch(`${API_BASE}/api/public/districts`)
    ]);
    if (eligRes.ok) {
      eligibility = await eligRes.json();
      document.getElementById('eligibilityBanner').textContent =
        `Eligibility: Age ${eligibility.min_age} – ${eligibility.max_age} years`;
    }
    if (distRes.ok) {
      const districts = await distRes.json();
      if (districts.length) {
        populateDistricts(districts);
      } else if (window.TN_LOCATIONS_DATA) {
        usingStaticLocations = true;
        populateDistricts(window.TN_LOCATIONS_DATA);
      }
    } else if (window.TN_LOCATIONS_DATA) {
      usingStaticLocations = true;
      populateDistricts(window.TN_LOCATIONS_DATA);
    }
  } catch (e) {
    if (window.TN_LOCATIONS_DATA) {
      usingStaticLocations = true;
      populateDistricts(window.TN_LOCATIONS_DATA);
    } else {
      showToast('Unable to load districts from server.', 'error');
    }
  }

  refreshPreview();

  dobEl.addEventListener('change', () => {
    ageEl.value = calcAge(dobEl.value);
    refreshPreview();
  });

  sameAsMobileEl.addEventListener('change', () => {
    if (sameAsMobileEl.checked) whatsappEl.value = mobileEl.value;
  });

  mobileEl.addEventListener('input', () => {
    if (sameAsMobileEl.checked) whatsappEl.value = mobileEl.value;
    refreshPreview();
  });

  photoEl.addEventListener('change', () => {
    const file = photoEl.files[0];
    if (!file) {
      uploadedPhotoPreview = '';
      refreshPreview();
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('Profile photo must be under 2MB.', 'error');
      photoEl.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      uploadedPhotoPreview = ev.target.result;
      refreshPreview();
    };
    reader.readAsDataURL(file);
  });

  districtEl.addEventListener('change', async () => {
    const did = districtEl.value;
    talukEl.innerHTML = '<option value="">-- Select Taluk / வட்டம் --</option>';
    constituencyEl.innerHTML = '<option value="">-- Select Constituency / தொகுதி --</option>';
    talukEl.disabled = !did;
    constituencyEl.disabled = !did;
    if (!did) return refreshPreview();

    try {
      let taluks = [];
      let consts = [];
      if (!usingStaticLocations) {
        const [tRes, cRes] = await Promise.all([
          fetch(`${API_BASE}/api/public/taluks?districtId=${encodeURIComponent(did)}`),
          fetch(`${API_BASE}/api/public/constituencies?districtId=${encodeURIComponent(did)}`)
        ]);
        if (tRes.ok) taluks = await tRes.json();
        if (cRes.ok) consts = await cRes.json();
      }
      if (!taluks.length && window.TN_LOCATIONS_DATA) {
        const found = window.TN_LOCATIONS_DATA.find((d) => String(d.id) === String(did));
        if (found) {
          taluks = found.taluks || [];
          consts = found.constituencies || [];
        }
      }
      taluks.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `${t.name_en} / ${t.name_ta}`;
        talukEl.appendChild(opt);
      });
      consts.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${c.name_en} / ${c.name_ta}`;
        constituencyEl.appendChild(opt);
      });
    } catch {
      if (window.TN_LOCATIONS_DATA) {
        const found = window.TN_LOCATIONS_DATA.find((d) => String(d.id) === String(did));
        if (found) {
          (found.taluks || []).forEach((t) => {
            const opt = document.createElement('option');
            opt.value = t.id;
            opt.textContent = `${t.name_en} / ${t.name_ta}`;
            talukEl.appendChild(opt);
          });
          (found.constituencies || []).forEach((c) => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = `${c.name_en} / ${c.name_ta}`;
            constituencyEl.appendChild(opt);
          });
        }
      } else {
        showToast('Failed to load taluks/constituencies.', 'error');
      }
    }
    refreshPreview();
  });

  ['fullName', 'gender', 'talukId', 'constituencyId', 'townVillage', 'wardNumber', 'state'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', refreshPreview);
    if (el) el.addEventListener('change', refreshPreview);
  });

  function clearErrors() {
    document.querySelectorAll('.field-error').forEach((e) => (e.textContent = ''));
    document.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
  }

  function setError(id, msg) {
    const input = document.getElementById(id);
    const err = document.getElementById(`err_${id}`);
    if (input) input.classList.add('invalid');
    if (err) err.textContent = msg;
  }

  function validateForm() {
    clearErrors();
    let valid = true;

    const fullName = document.getElementById('fullName').value.trim();
    const dob = dobEl.value;
    const age = Number(ageEl.value);
    const gender = document.getElementById('gender').value;
    const guardianName = document.getElementById('guardianName').value.trim();
    const mobile = mobileEl.value.trim();
    const whatsapp = whatsappEl.value.trim();
    const email = document.getElementById('email').value.trim();
    const townVillage = document.getElementById('townVillage').value.trim();
    const wardNumber = document.getElementById('wardNumber').value.trim();
    const fullAddress = document.getElementById('fullAddress').value.trim();
    const pinCode = document.getElementById('pinCode').value.trim();
    const occupation = document.getElementById('occupation').value.trim();
    const consent = document.getElementById('consentAccepted').checked;

    if (fullName.length < 2) { setError('fullName', 'Full name is required.'); valid = false; }
    if (!dob) { setError('dob', 'Date of birth is required.'); valid = false; }
    if (!age || age < eligibility.min_age || age > eligibility.max_age) {
      setError('age', `Age must be between ${eligibility.min_age} and ${eligibility.max_age}.`);
      valid = false;
    }
    if (!gender) { setError('gender', 'Please select gender.'); valid = false; }
    if (guardianName.length < 2) { setError('guardianName', "Father's / Husband's name is required."); valid = false; }
    if (!/^[6-9]\d{9}$/.test(mobile)) { setError('mobileNumber', 'Valid 10-digit mobile number required.'); valid = false; }
    if (!/^[6-9]\d{9}$/.test(whatsapp)) { setError('whatsappNumber', 'Valid 10-digit WhatsApp number required.'); valid = false; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('email', 'Invalid email format.'); valid = false; }
    if (!districtEl.value) { setError('districtId', 'Please select a district.'); valid = false; }
    if (!talukEl.value) { setError('talukId', 'Please select a taluk.'); valid = false; }
    if (!constituencyEl.value) { setError('constituencyId', 'Please select an assembly constituency.'); valid = false; }
    if (!townVillage) { setError('townVillage', 'Town / Village is required.'); valid = false; }
    if (!wardNumber) { setError('wardNumber', 'Ward number is required.'); valid = false; }
    if (fullAddress.length < 5) { setError('fullAddress', 'Full address is required.'); valid = false; }
    if (!/^\d{6}$/.test(pinCode)) { setError('pinCode', 'Valid 6-digit PIN code required.'); valid = false; }
    if (!occupation) { setError('occupation', 'Occupation is required.'); valid = false; }
    if (!consent) { setError('consentAccepted', 'You must accept the privacy policy & consent.'); valid = false; }

    return valid;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateForm()) {
      showToast('Please fix the highlighted form errors.', 'error');
      return;
    }

    const submitBtn = document.getElementById('btnSubmitRegistration');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Registering...';

    try {
      const fd = new FormData();
      fd.append('full_name', document.getElementById('fullName').value.trim());
      fd.append('date_of_birth', dobEl.value);
      fd.append('age', ageEl.value);
      fd.append('gender', document.getElementById('gender').value);
      fd.append('guardian_name', document.getElementById('guardianName').value.trim());
      fd.append('mobile_number', mobileEl.value.trim());
      fd.append('whatsapp_number', whatsappEl.value.trim());
      fd.append('email', document.getElementById('email').value.trim());
      fd.append('state', document.getElementById('state').value);
      const distOpt = districtEl.options[districtEl.selectedIndex];
      const talukOpt = talukEl.options[talukEl.selectedIndex];
      const constOpt = constituencyEl.options[constituencyEl.selectedIndex];
      const cleanName = (txt) => String(txt || '').split('/')[0].trim();

      fd.append('district_id', districtEl.value);
      fd.append('district_name', cleanName(distOpt ? distOpt.textContent : ''));
      fd.append('taluk_id', talukEl.value);
      fd.append('taluk_name', cleanName(talukOpt ? talukOpt.textContent : ''));
      fd.append('constituency_id', constituencyEl.value);
      fd.append('constituency_name', cleanName(constOpt ? constOpt.textContent : ''));
      fd.append('town_village', document.getElementById('townVillage').value.trim());
      fd.append('ward_number', document.getElementById('wardNumber').value.trim());
      fd.append('full_address', document.getElementById('fullAddress').value.trim());
      fd.append('pin_code', document.getElementById('pinCode').value.trim());
      fd.append('occupation', document.getElementById('occupation').value.trim());
      fd.append('education', document.getElementById('education').value.trim());
      fd.append('consent_accepted', 'true');
      if (photoEl.files[0]) {
        fd.append('photo', photoEl.files[0]);
      }

      const res = await fetch(`${API_BASE}/api/public/register`, { method: 'POST', body: fd });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        showToast('Backend API is not connected. Ensure the Node.js server or Netlify Functions is running.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Complete Registration';
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Registration failed.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Complete Registration';
        return;
      }

      generatedMember = data.member;
      document.getElementById('cardModeCaption').innerHTML =
        `<span class="badge badge-success">✓ Registered! ID: ${generatedMember.membership_id}</span>`;
      YoungAdmkCard.renderFrontAndBack(cardContainer, generatedMember, { publicView: true });

      document.getElementById('cardDownloadActions').style.display = 'flex';
      document.getElementById('verifyDirectLink').style.display = 'block';
      document.getElementById('verifyAnchor').href = `/verify.html?id=${encodeURIComponent(generatedMember.membership_id)}`;

      document.getElementById('btnDownloadMain').onclick = () => YoungAdmkCard.downloadPDF(generatedMember.membership_id);
      document.getElementById('btnDownloadPDF').onclick = () => YoungAdmkCard.downloadPDF(generatedMember.membership_id);
      document.getElementById('btnDownloadPNG').onclick = () => YoungAdmkCard.downloadPNG(generatedMember.membership_id);

      showToast(`Registration successful! Membership ID: ${generatedMember.membership_id}`, 'success');
      document.getElementById('idCardSection').scrollIntoView({ behavior: 'smooth' });
      submitBtn.textContent = 'Registered ✓';
    } catch (err) {
      showToast(`Server error during registration: ${err.message || 'Cannot reach backend API (http://localhost:3000)'}`, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Complete Registration';
    }
  });
});
