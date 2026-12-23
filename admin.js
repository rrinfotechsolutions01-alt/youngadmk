const API_BASE = (window.location.protocol === 'file:' || (['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port !== '3000'))
  ? 'http://localhost:3000'
  : '';

const token = localStorage.getItem('yadmk_admin_token');
if (!token) window.location.href = 'admin-login.html';

const adminUser = JSON.parse(localStorage.getItem('yadmk_admin_user') || '{}');
document.getElementById('adminBadge').textContent = `${adminUser.username || 'Admin'} (${adminUser.role || 'admin'})`;

function logoutAdmin() {
  localStorage.removeItem('yadmk_admin_token');
  localStorage.removeItem('yadmk_admin_user');
  window.location.href = 'admin-login.html';
}

document.getElementById('btnLogout').addEventListener('click', logoutAdmin);

// Auto-logout after 15 minutes of inactivity for strict admin security
let inactivityTimer;
function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  inactivityTimer = setTimeout(() => {
    logoutAdmin();
  }, 15 * 60 * 1000);
}
['click', 'keydown', 'mousemove', 'scroll'].forEach((evt) => {
  window.addEventListener(evt, resetInactivityTimer, { passive: true });
});
resetInactivityTimer();

async function verifyAdminSession() {
  try {
    const res = await apiFetch('/api/auth/me');
    if (!res.ok) logoutAdmin();
  } catch {
    logoutAdmin();
  }
}

async function apiFetch(url, opts = {}) {
  const headers = Object.assign({ Authorization: `Bearer ${token}` }, opts.headers || {});
  const targetUrl = url.startsWith('http') ? url : `${API_BASE}${url}`;
  const res = await fetch(targetUrl, Object.assign({}, opts, { headers }));
  if (res.status === 401) {
    localStorage.removeItem('yadmk_admin_token');
    window.location.href = 'admin-login.html';
    throw new Error('Session expired');
  }
  return res;
}

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

let charts = {};
let allDistricts = [];
let allTaluks = [];
let allConstituencies = [];

function renderChart(id, type, labels, data, label) {
  const ctx = document.getElementById(id);
  if (!ctx) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(ctx, {
    type,
    data: {
      labels,
      datasets: [{
        label,
        data,
        backgroundColor: type === 'doughnut'
          ? ['#10b981', '#f59e0b', '#60a5fa', '#ef4444']
          : 'rgba(245, 158, 11, 0.7)',
        borderColor: '#f59e0b',
        borderWidth: 1.5
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: '#e5e7eb' } } },
      scales: type === 'doughnut' ? {} : {
        x: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
        y: { beginAtZero: true, ticks: { color: '#9ca3af', precision: 0 }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

async function loadAnalytics() {
  const res = await apiFetch('/api/admin/analytics');
  if (!res.ok) return;
  const d = await res.json();
  document.getElementById('statTotal').textContent = d.summary.total;
  document.getElementById('statToday').textContent = d.summary.today;
  document.getElementById('statMonth').textContent = d.summary.thisMonth;
  document.getElementById('statDistricts').textContent = d.summary.districtCount;
  document.getElementById('statPending').textContent = d.summary.pending;
  document.getElementById('statSuccess').textContent = d.summary.registered;

  renderChart('chartDistrict', 'bar', d.byDistrict.map((x) => x.label), d.byDistrict.map((x) => x.count), 'Members');
  renderChart('chartTaluk', 'bar', d.byTaluk.map((x) => x.label), d.byTaluk.map((x) => x.count), 'Members');
  renderChart('chartMonthly', 'line', d.byMonth.map((x) => x.label), d.byMonth.map((x) => x.count), 'Registrations');
  renderChart('chartGender', 'doughnut', d.byGender.map((x) => x.label), d.byGender.map((x) => x.count), 'Gender');
}

async function loadMembers() {
  const params = new URLSearchParams();
  const q = document.getElementById('searchQuery').value.trim();
  const dist = document.getElementById('filterDistrict').value;
  const taluk = document.getElementById('filterTaluk').value;
  const date = document.getElementById('filterDate').value;
  const status = document.getElementById('filterStatus').value;
  if (q) params.set('q', q);
  if (dist) params.set('districtId', dist);
  if (taluk) params.set('talukId', taluk);
  if (date) params.set('date', date);
  if (status) params.set('status', status);

  const res = await apiFetch(`/api/admin/members?${params.toString()}`);
  if (!res.ok) return;
  const members = await res.json();
  const tbody = document.getElementById('membersTableBody');
  tbody.innerHTML = '';

  if (!members.length) {
    tbody.innerHTML = '<tr><td colspan="13" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No members found.</td></tr>';
    return;
  }

  members.forEach((m, idx) => {
    const tr = document.createElement('tr');
    const badgeClass = m.status === 'Pending' ? 'badge-warning' : (m.status === 'Rejected' ? 'badge-danger' : 'badge-success');
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td style="font-family:monospace;color:var(--gold-light);font-weight:700;">${m.membership_id}</td>
      <td>${m.full_name}</td>
      <td>${m.age}</td>
      <td>${m.gender}</td>
      <td>${m.mobile_number}</td>
      <td>${m.district_name}</td>
      <td>${m.taluk_name}</td>
      <td>${m.constituency_name}</td>
      <td>${m.occupation}</td>
      <td>${YoungAdmkCard.formatDate(m.registration_date)}</td>
      <td><span class="badge ${badgeClass}">${m.status}</span></td>
      <td style="display:flex;gap:0.35rem;">
        <button class="btn btn-outline btn-sm" onclick="viewMember(${m.id})">View</button>
        <button class="btn btn-secondary btn-sm" onclick="editMember(${m.id})">Edit</button>
        <button class="btn btn-primary btn-sm" onclick="viewMemberCard('${m.membership_id}')">ID Card</button>
        <button class="btn btn-outline btn-sm" onclick="downloadMemberPdf('${m.membership_id}')">PDF</button>
        <button class="btn btn-danger btn-sm" onclick="deleteMember(${m.id}, '${m.membership_id}')">Del</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById('btnApplyFilters').addEventListener('click', loadMembers);

window.viewMember = async (id) => {
  const res = await apiFetch(`/api/admin/members/${id}`);
  if (!res.ok) return;
  const m = await res.json();
  document.getElementById('adminModalTitle').textContent = `Member: ${m.membership_id}`;
  document.getElementById('adminModalBody').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;font-size:0.86rem;">
      <div><strong>Full Name:</strong> ${m.full_name}</div>
      <div><strong>DOB / Age:</strong> ${m.date_of_birth} (${m.age})</div>
      <div><strong>Gender:</strong> ${m.gender}</div>
      <div><strong>Father/Husband:</strong> ${m.guardian_name}</div>
      <div><strong>Mobile:</strong> ${m.mobile_number}</div>
      <div><strong>WhatsApp:</strong> ${m.whatsapp_number}</div>
      <div><strong>Email:</strong> ${m.email || '-'}</div>
      <div><strong>Occupation:</strong> ${m.occupation}</div>
      <div><strong>Education:</strong> ${m.education || '-'}</div>
      <div><strong>District:</strong> ${m.district_name}</div>
      <div><strong>Taluk:</strong> ${m.taluk_name}</div>
      <div><strong>Constituency:</strong> ${m.constituency_name}</div>
      <div><strong>Town/Ward:</strong> ${m.town_village} / ${m.ward_number}</div>
      <div><strong>PIN Code:</strong> ${m.pin_code}</div>
      <div style="grid-column:1/-1;"><strong>Address:</strong> ${m.full_address}</div>
      <div><strong>Status:</strong> ${m.status}</div>
      <div><strong>Card Type:</strong> ${m.card_type}</div>
    </div>
  `;
  document.getElementById('adminModal').classList.add('open');
};

window.editMember = async (id) => {
  const res = await apiFetch(`/api/admin/members/${id}`);
  if (!res.ok) return;
  const m = await res.json();
  document.getElementById('adminModalTitle').textContent = `Edit Member: ${m.membership_id}`;
  document.getElementById('adminModalBody').innerHTML = `
    <form id="editMemberForm" class="form-grid">
      <div class="form-group"><label>Full Name</label><input id="emName" class="form-input" value="${m.full_name}" required></div>
      <div class="form-group"><label>Occupation</label><input id="emOcc" class="form-input" value="${m.occupation}" required></div>
      <div class="form-group"><label>Status</label>
        <select id="emStatus" class="form-select">
          <option value="Registered" ${m.status === 'Registered' ? 'selected' : ''}>Registered</option>
          <option value="Pending" ${m.status === 'Pending' ? 'selected' : ''}>Pending</option>
          <option value="Verified" ${m.status === 'Verified' ? 'selected' : ''}>Verified</option>
          <option value="Rejected" ${m.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
        </select>
      </div>
      <div class="form-group"><label>Card Issuance</label>
        <select id="emCardType" class="form-select">
          <option value="Registration-Issued" ${m.card_type === 'Registration-Issued' ? 'selected' : ''}>Registration-Issued</option>
          <option value="Authorized" ${m.card_type === 'Authorized' ? 'selected' : ''}>Authorized</option>
        </select>
      </div>
      <div class="form-group full-width"><label>Full Address</label><input id="emAddr" class="form-input" value="${m.full_address}" required></div>
      <div class="form-group full-width"><button type="submit" class="btn btn-primary btn-sm">Save Changes</button></div>
    </form>
  `;
  document.getElementById('adminModal').classList.add('open');
  document.getElementById('editMemberForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const upd = await apiFetch(`/api/admin/members/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: document.getElementById('emName').value.trim(),
        occupation: document.getElementById('emOcc').value.trim(),
        status: document.getElementById('emStatus').value,
        card_type: document.getElementById('emCardType').value,
        full_address: document.getElementById('emAddr').value.trim()
      })
    });
    if (upd.ok) {
      showToast('Member updated.', 'success');
      document.getElementById('adminModal').classList.remove('open');
      loadMembers();
      verifyAdminSession();
loadAnalytics();
    } else {
      showToast('Update failed.', 'error');
    }
  });
};

window.deleteMember = async (id, membershipId) => {
  if (!confirm(`Delete member ${membershipId}? This cannot be undone.`)) return;
  const res = await apiFetch(`/api/admin/members/${id}`, { method: 'DELETE' });
  if (res.ok) {
    showToast(`Deleted ${membershipId}`, 'success');
    loadMembers();
    verifyAdminSession();
loadAnalytics();
  }
};

window.viewMemberCard = async (membershipId) => {
  const res = await apiFetch(`/api/admin/members/by-code/${encodeURIComponent(membershipId)}`);
  if (!res.ok) return;
  const m = await res.json();
  document.getElementById('adminModalTitle').textContent = `Digital ID Card: ${membershipId}`;
  document.getElementById('adminModalBody').innerHTML = `
    <div id="modalCardBox"></div>
    <div style="display:flex;justify-content:center;gap:0.75rem;margin-top:1rem;">
      <button class="btn btn-primary btn-sm" onclick="YoungAdmkCard.downloadPDF('${membershipId}')">Download PDF</button>
      <button class="btn btn-secondary btn-sm" onclick="YoungAdmkCard.downloadPNG('${membershipId}')">Download PNG</button>
    </div>
  `;
  YoungAdmkCard.renderFrontAndBack(document.getElementById('modalCardBox'), m, { publicView: false });
  document.getElementById('adminModal').classList.add('open');
};

window.downloadMemberPdf = (membershipId) => {
  YoungAdmkCard.downloadPDF(membershipId);
};

window.exportExcel = async (mode) => {
  const params = new URLSearchParams({ mode });
  if (mode === 'district') params.set('districtId', document.getElementById('expDistrict').value);
  if (mode === 'taluk') params.set('talukId', document.getElementById('expTaluk').value);
  if (mode === 'constituency') params.set('constituencyId', document.getElementById('expConstituency').value);
  if (mode === 'range') {
    params.set('from', document.getElementById('expFrom').value);
    params.set('to', document.getElementById('expTo').value);
  }

  const res = await apiFetch(`/api/admin/export/excel?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    showToast(err.error || 'Excel export failed', 'error');
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `YoungADMK-Members-${mode}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Excel file downloaded!', 'success');
};

async function loadLocations() {
  const [dRes, tRes, cRes, wRes] = await Promise.all([
    apiFetch('/api/admin/districts'),
    apiFetch('/api/admin/taluks'),
    apiFetch('/api/admin/constituencies'),
    apiFetch('/api/admin/wards')
  ]);
  allDistricts = dRes.ok ? await dRes.json() : [];
  allTaluks = tRes.ok ? await tRes.json() : [];
  allConstituencies = cRes.ok ? await cRes.json() : [];
  const wards = wRes.ok ? await wRes.json() : [];

  const fillSelect = (id, items, placeholder) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = placeholder ? `<option value="">${placeholder}</option>` : '';
    items.forEach((x) => {
      const opt = document.createElement('option');
      opt.value = x.id;
      opt.textContent = `${x.name_en} / ${x.name_ta || ''}`;
      el.appendChild(opt);
    });
  };

  fillSelect('filterDistrict', allDistricts, 'All Districts');
  fillSelect('filterTaluk', allTaluks, 'All Taluks');
  fillSelect('expDistrict', allDistricts, '-- Select District --');
  fillSelect('expTaluk', allTaluks, '-- Select Taluk --');
  fillSelect('expConstituency', allConstituencies, '-- Select Constituency --');
  fillSelect('talukDistId', allDistricts);
  fillSelect('constDistId', allDistricts);
  fillSelect('wardDistId', allDistricts);

  document.getElementById('districtsList').innerHTML = allDistricts.map((d) =>
    `<div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
      <span>${d.name_en} (${d.name_ta})</span>
      <button class="btn btn-danger btn-sm" onclick="delLocation('districts', ${d.id})">✕</button>
    </div>`).join('');

  document.getElementById('taluksList').innerHTML = allTaluks.map((t) =>
    `<div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
      <span>${t.name_en} (${t.district_name || ''})</span>
      <button class="btn btn-danger btn-sm" onclick="delLocation('taluks', ${t.id})">✕</button>
    </div>`).join('');

  document.getElementById('constsList').innerHTML = allConstituencies.map((c) =>
    `<div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
      <span>${c.name_en} (${c.district_name || ''})</span>
      <button class="btn btn-danger btn-sm" onclick="delLocation('constituencies', ${c.id})">✕</button>
    </div>`).join('');

  document.getElementById('wardsList').innerHTML = wards.map((w) =>
    `<div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
      <span>Ward ${w.ward_number} - ${w.town_village || ''}</span>
      <button class="btn btn-danger btn-sm" onclick="delLocation('wards', ${w.id})">✕</button>
    </div>`).join('');
}

window.delLocation = async (type, id) => {
  if (!confirm('Delete this record?')) return;
  const res = await apiFetch(`/api/admin/${type}/${id}`, { method: 'DELETE' });
  if (res.ok) {
    showToast('Deleted.', 'success');
    loadLocations();
  }
};

document.getElementById('addDistrictForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/admin/districts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name_en: document.getElementById('distNameEn').value.trim(),
      name_ta: document.getElementById('distNameTa').value.trim()
    })
  });
  if (res.ok) { e.target.reset(); loadLocations(); showToast('District added.', 'success'); }
});

document.getElementById('addTalukForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/admin/taluks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      district_id: document.getElementById('talukDistId').value,
      name_en: document.getElementById('talukNameEn').value.trim(),
      name_ta: document.getElementById('talukNameTa').value.trim()
    })
  });
  if (res.ok) { e.target.reset(); loadLocations(); showToast('Taluk added.', 'success'); }
});

document.getElementById('addConstForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/admin/constituencies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      district_id: document.getElementById('constDistId').value,
      name_en: document.getElementById('constNameEn').value.trim(),
      name_ta: document.getElementById('constNameTa').value.trim()
    })
  });
  if (res.ok) { e.target.reset(); loadLocations(); showToast('Constituency added.', 'success'); }
});

document.getElementById('addWardForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/admin/wards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      district_id: document.getElementById('wardDistId').value,
      ward_number: document.getElementById('wardNumberInput').value.trim(),
      town_village: document.getElementById('wardTownInput').value.trim()
    })
  });
  if (res.ok) { e.target.reset(); loadLocations(); showToast('Ward added.', 'success'); }
});

async function loadSettingsAndLogs() {
  const [eligRes, logRes] = await Promise.all([
    apiFetch('/api/public/eligibility'),
    apiFetch('/api/admin/logs')
  ]);
  if (eligRes.ok) {
    const r = await eligRes.json();
    document.getElementById('ruleMinAge').value = r.min_age;
    document.getElementById('ruleMaxAge').value = r.max_age;
    document.getElementById('ruleRequireOtp').value = String(Boolean(r.require_otp));
    document.getElementById('ruleDefaultStatus').value = r.default_status || 'Registered';
  }
  if (logRes.ok) {
    const logs = await logRes.json();
    document.getElementById('activityLogsList').innerHTML = logs.map((l) =>
      `<div style="padding:0.45rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
        <strong style="color:var(--gold);">${l.action}</strong> by ${l.admin_username || 'system'}
        <div style="color:var(--text-muted);font-size:0.74rem;">${l.details || ''} • ${new Date(l.created_at).toLocaleString()}</div>
      </div>`).join('');
  }
}

document.getElementById('eligibilityForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/admin/eligibility', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      min_age: Number(document.getElementById('ruleMinAge').value),
      max_age: Number(document.getElementById('ruleMaxAge').value),
      require_otp: document.getElementById('ruleRequireOtp').value === 'true',
      default_status: document.getElementById('ruleDefaultStatus').value
    })
  });
  if (res.ok) showToast('Eligibility rules saved.', 'success');
});

document.getElementById('btnDownloadBackup').addEventListener('click', async () => {
  const res = await apiFetch('/api/admin/backup');
  if (!res.ok) return;
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `youngadmk-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
});

verifyAdminSession();
loadAnalytics();
loadMembers();
loadLocations();
loadSettingsAndLogs();
