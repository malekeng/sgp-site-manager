// ===== safety.html, tab "הדרכות בטיחות": the site's training forms and their personal links =========
// Texts and links: js/safety-core.js. The contractor fills and signs in training.html.
async function sgpSafetyTrainings(auth) {
  const { site, org } = auth;

  let forms = [];
  let contractors = [];
  let members = [];   // the site's team: its work manager fills "שם מנהל העבודה באתר"
  const body = document.getElementById('formsBody');
  const newModal = document.getElementById('newModal');
  const shareModal = document.getElementById('shareModal');
  const newForm = document.getElementById('newForm');
  const newMsg = document.getElementById('newMsg');
  // the blank form carries this company's name and logo (and TADOK's)
  if (org && org.id) document.getElementById('blankFormLink').href = `training.html?blank=1&o=${org.id}`;

  async function loadContractors() {
    const { data } = await sb.from('vendor_submissions').select('id, name, reg_number, email, phone').eq('site_id', site.id).eq('submission_type', 'contractor')
      .order('name');
    contractors = (data || []).filter(c => c.name);
    newForm.contractor_id.innerHTML = '<option value="">— קבלן שלא ברשימה —</option>'
      + contractors.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  }

  async function loadMembers() {
    const { data } = await sb.from('profile_sites').select('profiles(id, full_name, username, job_title)').eq('site_id', site.id);
    members = (data || []).map(r => r.profiles).filter(Boolean);
  }

  async function load() {
    const { data, error } = await sb.from('safety_trainings')
      .select('id, status, contractor_id, contractor_name, site_name, client_name, site_manager_name, training_date, submitted_at, created_at, created_by, safety_training_attendees(count)')
      .eq('site_id', site.id)
      .order('created_at', { ascending: false });
    if (error) { toast('שגיאה: ' + error.message, 'error'); return; }
    // the link's credential is not a column anyone can read: the company's own people get it from this function
    const { data: toks, error: tokErr } = await sb.rpc('safety_training_tokens', { p_site: site.id });
    if (tokErr) toast('שגיאה בקריאת קישורי הטפסים: ' + tokErr.message, 'error');
    const tokenOf = new Map((toks || []).map(r => [r.id, r.token]));
    forms = (data || []).map(f => ({ ...f, token: tokenOf.get(f.id) || '' }));
    render();
  }

  function canDelete(t) {
    return t.status === 'submitted' ? ['owner', 'admin'].includes(window.sgpWho?.role) : canChangeRecord(t, window.sgpWho);
  }

  function render() {
    if (!forms.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="6">עדיין אין טפסים באתר. לחצו "+ טופס חדש לקבלן" כדי ליצור קישור ולשלוח אותו.</td></tr>';
      return;
    }
    body.innerHTML = forms.map(t => {
      const count = (t.safety_training_attendees && t.safety_training_attendees[0] && t.safety_training_attendees[0].count) || 0;
      const signed = t.status === 'submitted';
      return `<tr class="st-row">
        <td><strong>${esc(t.contractor_name || '—')}</strong></td>
        <td class="${t.training_date ? '' : 'st-c-hide'}">${t.training_date ? fmtDate(t.training_date) : '—'}</td>
        <td class="${signed ? '' : 'st-c-hide'}">${signed ? count + ' עובדים' : '—'}</td>
        <td><span class="st-badge ${signed ? 'submitted' : 'open'}">${signed ? 'נחתם' : 'ממתין למילוי'}</span>
          ${signed && t.submitted_at ? `<div class="st-sub">${fmtDate(t.submitted_at)}</div>` : ''}</td>
        <td class="st-c-hide">${fmtDate(t.created_at)}</td>
        <td class="row-actions"><div class="row-actions-inner">
          ${signed && t.token
            ? `<a class="btn btn-sm btn-outline" href="training.html?t=${t.token}" target="_blank" rel="noopener">צפייה והדפסה</a>`
            : signed ? `<span class="st-sub" title="הקישור לטופס החתום אינו נמסר לצוות התמיכה">צפייה והדפסה — לצוות החברה בלבד</span>`
            : `<button class="btn btn-sm btn-primary" data-share="${t.id}">שליחה לקבלן</button>`}
          ${canDelete(t) ? `<button class="icon-btn danger" data-del="${t.id}" title="מחיקה" aria-label="מחיקה">${uiIcon('trash')}</button>` : ''}
        </div></td>
      </tr>`;
    }).join('');
  }

  body.addEventListener('click', async e => {
    const sh = e.target.closest('[data-share]');
    if (sh) { openShare(forms.find(x => x.id === sh.dataset.share)); return; }
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const t = forms.find(x => x.id === del.dataset.del);
    if (!t) return;
    const what = t.status === 'submitted' ? 'הטופס החתום, כולל כל החתימות,' : 'הטופס והקישור שנשלח לקבלן';
    if (!confirm(`למחוק את ${what} של ${t.contractor_name || 'הקבלן'}? אי אפשר לשחזר.`)) return;
    const { error } = await sb.from('safety_trainings').delete().eq('id', t.id);
    if (error) { toast('המחיקה נכשלה: ' + error.message, 'error'); return; }
    toast('הטופס נמחק', 'success');
    load();
  });

  // ---- a new form ----
  document.getElementById('newFormBtn').addEventListener('click', () => {
    newForm.reset();
    hideMsg(newMsg);
    // the site's details come from the site itself, its team and its earlier forms
    const auto = sgpSafetySiteDefaults(site, members, forms);
    for (const k of SAFETY_SITE_FIELDS) newForm[k].value = auto[k];
    newModal.classList.add('open');
    newForm.contractor_id.focus();
  });
  document.getElementById('newCancel').addEventListener('click', () => newModal.classList.remove('open'));
  newForm.contractor_id.addEventListener('change', () => {
    const c = contractors.find(x => x.id === newForm.contractor_id.value);
    if (!c) return;
    newForm.contractor_name.value = c.name || '';
    newForm.contractor_reg.value = c.reg_number || '';
  });
  newForm.addEventListener('submit', async e => {
    e.preventDefault();
    const v = k => newForm[k].value.trim() || null;
    if (!v('contractor_name')) { showMsg(newMsg, 'נא למלא את שם הקבלן', 'error'); return; }
    const btn = document.getElementById('newSubmit');
    btn.disabled = true;
    const { data, error } = await sb.from('safety_trainings').insert({
      site_id: site.id,
      contractor_id: newForm.contractor_id.value || null,
      contractor_name: v('contractor_name'),
      contractor_reg: v('contractor_reg'),
      site_name: v('site_name'),
      client_name: v('client_name'),
      site_manager_name: v('site_manager_name'),
      training_date: v('training_date'),
    }).select('id').single();
    btn.disabled = false;
    if (error) { showMsg(newMsg, 'השמירה נכשלה: ' + error.message, 'error'); return; }
    newModal.classList.remove('open');
    await load();
    openShare(forms.find(f => f.id === data.id));
  });

  // ---- send the link ----
  function openShare(t) {
    if (!t) return;
    const link = sgpSafetyLink(location.origin + location.pathname.replace(/\/[^/]*$/, ''), t.token);
    const text = sgpSafetyMessage(link, { site: site.name, company: org && org.name, contractor: t.contractor_name });
    const c = contractors.find(x => x.id === t.contractor_id);
    document.getElementById('shareTitle').textContent = 'שליחת הטופס ל' + (t.contractor_name || 'קבלן');
    document.getElementById('shareLink').value = link;
    document.getElementById('waBtn').href = sgpSafetyWhatsApp(text);
    document.getElementById('mailBtn').href = sgpSafetyMailto(c && c.email, text);
    document.getElementById('openBtn').href = link;
    shareModal.classList.add('open');
  }
  document.getElementById('shareClose').addEventListener('click', () => shareModal.classList.remove('open'));
  document.getElementById('copyBtn').addEventListener('click', async () => {
    const input = document.getElementById('shareLink');
    try { await navigator.clipboard.writeText(input.value); }
    catch (e) { input.select(); document.execCommand('copy'); }
    toast('הקישור הועתק', 'success');
  });

  await Promise.all([loadContractors(), loadMembers()]);
  await load();
}
