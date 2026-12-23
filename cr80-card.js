// Shared CR80 Front + Back ID Card Renderer & Exporter
window.YoungAdmkCard = (function () {
  const API_BASE = (window.location.protocol === 'file:' || (['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port !== '3000'))
    ? 'http://localhost:3000'
    : '';

  function maskMobile(num) {
    if (!num) return '******0000';
    const clean = String(num).replace(/\D/g, '');
    if (clean.length < 4) return '******';
    return 'XXXXXX' + clean.slice(-4);
  }

  function formatDate(iso) {
    if (!iso) return new Date().toLocaleDateString('en-IN');
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function renderFrontAndBack(containerEl, member, options = {}) {
    const isPublic = options.publicView !== false;
    const displayMobile = isPublic ? maskMobile(member.mobile_number) : (member.mobile_number || '-');
    const rawPhoto = member.photo_url || member.photo_path || '';
    const photoSrc = rawPhoto && rawPhoto.startsWith('/uploads/') ? `${API_BASE}${rawPhoto}` : rawPhoto;
    const qrSrc = member.qr_data_url || `${API_BASE}/api/members/${encodeURIComponent(member.membership_id)}/qr`;
    const issuanceLabel = member.card_type === 'Authorized'
      ? 'Authorized Membership Card'
      : 'Registration-Issued Digital Card';

    const photoHtml = photoSrc
      ? `<img src="${photoSrc}" alt="${escapeHtml(member.full_name)}">`
      : `<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#a7f3d0" stroke-width="1.6"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

    containerEl.innerHTML = `
      <div class="cr80-stage" id="cr80PrintArea">
        <!-- FRONT SIDE -->
        <div class="cr80-card" id="cr80Front">
          <div class="cr80-flag-bar"></div>
          <div class="cr80-header">
            <div class="cr80-brand">
              <img src="images/admk-logo.png" alt="Young ADMK Logo">
              <div>
                <div class="cr80-brand-title"><span style="color:#ef4444;">YOUNG</span> <span style="color:#fff;">ADMK</span></div>
                <div class="cr80-brand-sub">Tamil Nadu Youth Wing</div>
              </div>
            </div>
            <div class="cr80-leaders">
              <div class="cr80-leader-ring"><img src="images/id-mgr.jpeg" alt="MGR"></div>
              <div class="cr80-leader-ring center"><img src="images/id-amma.jpeg" alt="Amma"></div>
              <div class="cr80-leader-ring"><img src="images/id-eps.jpeg" alt="EPS"></div>
            </div>
          </div>

          <div class="cr80-front-body">
            <div class="cr80-photo-box">${photoHtml}</div>
            <div>
              <div class="cr80-member-name">${escapeHtml(member.full_name || 'Member Name')}</div>
              <div class="cr80-member-id">${escapeHtml(member.membership_id || 'YA-2026-XXXXXX')}</div>
              <div class="cr80-meta-grid">
                <div class="cr80-meta-item"><label>Age / Gender</label><span>${escapeHtml(String(member.age || '-'))} / ${escapeHtml(member.gender || '-')}</span></div>
                <div class="cr80-meta-item"><label>Mobile</label><span>${escapeHtml(displayMobile)}</span></div>
                <div class="cr80-meta-item"><label>District</label><span>${escapeHtml(member.district_name || '-')}</span></div>
                <div class="cr80-meta-item"><label>Taluk</label><span>${escapeHtml(member.taluk_name || '-')}</span></div>
                <div class="cr80-meta-item" style="grid-column:1 / -1;"><label>Assembly Constituency</label><span>${escapeHtml(member.constituency_name || '-')}</span></div>
              </div>
            </div>
          </div>

          <div class="cr80-footer">
            <span style="color:#d1fae5;font-weight:700;">Reg: ${escapeHtml(formatDate(member.registration_date))}</span>
            <span class="cr80-issuance-tag">${escapeHtml(issuanceLabel)}</span>
          </div>
        </div>

        <!-- BACK SIDE -->
        <div class="cr80-card" id="cr80Back">
          <div class="cr80-flag-bar"></div>
          <div class="cr80-header">
            <div class="cr80-brand">
              <img src="images/admk-logo.png" alt="Young ADMK Logo">
              <div>
                <div class="cr80-brand-title"><span style="color:#ef4444;">YOUNG</span> <span style="color:#fff;">ADMK</span></div>
                <div class="cr80-brand-sub">ஒற்றுமை | ஒழுக்கம் | சேவை</div>
              </div>
            </div>
            <span class="badge badge-success" style="font-size:0.62rem;padding:2px 8px;">${escapeHtml(member.status || 'Registered')}</span>
          </div>

          <div class="cr80-back-body">
            <div style="font-size:0.66rem;line-height:1.45;color:#e5e7eb;">
              <div style="color:#fbbf24;font-weight:700;margin-bottom:4px;">MEMBERSHIP VERIFICATION</div>
              <div><strong>ID:</strong> ${escapeHtml(member.membership_id || 'YA-2026-XXXXXX')}</div>
              <div><strong>Ward / Town:</strong> ${escapeHtml(member.ward_number || '-')} • ${escapeHtml(member.town_village || '-')}</div>
              <div><strong>State:</strong> ${escapeHtml(member.state || 'Tamil Nadu')}</div>
              <div style="margin-top:6px;font-size:0.58rem;color:#a7f3d0;">
                Scan the QR code to verify membership authenticity on the official Young ADMK verification portal.
              </div>
              <div style="margin-top:5px;font-size:0.54rem;color:#9ca3af;">
                Notice: ${escapeHtml(issuanceLabel)}. Official party authorization is subject to verification.
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
              <div class="cr80-qr-box"><img src="${qrSrc}" alt="Verification QR"></div>
              <span style="font-size:0.54rem;color:#fbbf24;font-weight:700;">SCAN TO VERIFY</span>
            </div>
          </div>

          <div class="cr80-footer">
            <span style="color:#d1d5db;">https://youngadmk.com</span>
            <span style="color:#fbbf24;font-weight:700;">CR80 OFFICIAL FORMAT</span>
          </div>
        </div>
      </div>
    `;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function downloadPNG(membershipId) {
    const area = document.getElementById('cr80PrintArea');
    if (!area || typeof html2canvas === 'undefined') {
      window.open(`${API_BASE}/api/members/${encodeURIComponent(membershipId)}/card.pdf`, '_blank');
      return;
    }
    const canvas = await html2canvas(area, {
      scale: 3,
      useCORS: true,
      backgroundColor: '#011510'
    });
    const link = document.createElement('a');
    link.download = `${membershipId}-YoungADMK-ID.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  function downloadPDF(membershipId) {
    // Use server-generated high-resolution CR80 PDF (exact 85.6mm x 53.98mm front+back)
    window.location.href = `${API_BASE}/api/members/${encodeURIComponent(membershipId)}/card.pdf`;
  }

  return { renderFrontAndBack, downloadPNG, downloadPDF, maskMobile, formatDate };
})();
