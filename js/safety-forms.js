// ===== safety.html, tab "טפסי בטיחות": the library, guided filling, the saved forms, signing, the PDF ====
// Definitions: js/safety-forms-defs.js. Rules: js/safety-forms-core.js. Drawing: js/safety-forms-render.js.
// Signatures are written only by the database function safety_form_sign (or by the signer's link, sign-form.html);
// the table itself refuses a member's own write.

function sfDbError(message) {
  const m = String(message || '');
  const known = {
    safety_locked: 'הטופס כבר נחתם (חלקית או במלואו) ולכן נעול. לתיקון — "שכפול לטופס חדש".',
    safety_not_waiting: 'הטופס עדיין לא נשלח לחתימה',
    safety_already_signed: 'המקום הזה כבר חתום',
    safety_not_yours: 'רק מי שיצר את הטופס או מנהל הפרויקט יכולים לשנות אותו',
    safety_not_found: 'הטופס לא נמצא, או שאין הרשאה',
    safety_signature: 'החתימה לא נקלטה, נסו שוב',
    safety_status: 'לא ניתן לשנות כך את מצב הטופס',
  };
  return known[m] || m;
}

const SFM_SIGNER_COLUMNS = 'id, form_id, site_id, role_key, role_label, signer_name, position, signature, signed_at, signed_via, captured_by, created_at';

async function sgpSafetyForms(auth) {
  const { user, profile, site, org } = auth;
  const $ = id => document.getElementById(id);

  let forms = [], signersByForm = {}, members = [], orgDetails = { name: org && org.name }, stamp = '';
  const signersOf = id => signersByForm[id] || [];
  const canChange = f => canChangeRecord(f, window.sgpWho);
  const hasSignature = f => signersOf(f.id).some(s => s.signed_at);
  const canDelete = f => (hasSignature(f) ? ['owner', 'admin'].includes(window.sgpWho && window.sgpWho.role) : canChange(f));
  const open = id => $(id).classList.add('open');
  const shut = id => $(id).classList.remove('open');
  ['sfEditorClose', 'sfDetailClose'].forEach(id => { $(id).innerHTML = uiIcon('x'); });

  // ---------------------------------------------------------------- the library
  function libraryRow(e) {
    const def = e.group === 'fill' ? Object.values(SF_FORMS).find(f => f.file === e.key) : null;
    return `<li>
      <span class="sfm-name">${esc(e.title)}${e.badge ? `<span class="sfm-badge">${esc(e.badge)}</span>` : ''}</span>
      <span class="sfm-btns">
        <button type="button" class="btn btn-sm btn-outline" data-download="${e.key}">${def ? 'ידני — הורדה והדפסה' : 'הורדה'}</button>
        ${def ? `<button type="button" class="btn btn-sm btn-primary" data-fill="${def.key}">מילוי מכוון</button>` : ''}
      </span>
    </li>`;
  }
  $('sfFill').innerHTML = SF_LIBRARY.filter(e => e.group === 'fill').map(libraryRow).join('');
  $('sfManual').innerHTML = SF_LIBRARY.filter(e => e.group === 'manual').map(libraryRow).join('');
  $('sfReference').innerHTML = SF_LIBRARY.filter(e => e.group === 'reference').map(libraryRow).join('');

  async function download(key) {
    const entry = sfFileEntry(key);
    if (!entry) return;
    toast('מוריד את הקובץ...');
    try {
      const bytes = await sfFetchFile(key);
      const url = URL.createObjectURL(new Blob([bytes]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${entry.title.replace(/[\\/:*?"<>|]+/g, '-')}.${key.split('.').pop()}`;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
    } catch (err) { toast('ההורדה נכשלה: ' + err.message, 'error'); }
  }
  document.querySelectorAll('.sfm-lib').forEach(list => list.addEventListener('click', e => {
    const d = e.target.closest('[data-download]');
    if (d) { download(d.dataset.download); return; }
    const f = e.target.closest('[data-fill]');
    if (f) openEditor(SF_FORMS[f.dataset.fill]);
  }));

  // ---------------------------------------------------------------- the site's saved forms
  async function loadContext() {
    const [{ data: o }, { data: m }, { data: s }] = await Promise.all([
      sb.from('organizations').select('name, tax_id, address, phone, email').eq('id', org.id).single(),
      sb.from('profile_sites').select('profiles(id, full_name, username, job_title, phone)').eq('site_id', site.id),
      sb.from('organizations').select('stamp_data').eq('id', org.id).single(),
    ]);
    if (o) orgDetails = o;
    members = (m || []).map(r => r.profiles).filter(Boolean);
    stamp = (s && s.stamp_data) || '';
  }

  async function loadForms() {
    const [{ data, error }, { data: signers, error: sErr }] = await Promise.all([
      sb.from('safety_forms').select('*').eq('site_id', site.id).order('updated_at', { ascending: false }),
      sb.from('safety_form_signers').select(SFM_SIGNER_COLUMNS).eq('site_id', site.id).order('position'),
    ]);
    if (error || sErr) {
      $('sfSaved').innerHTML = `<tr class="empty-row"><td colspan="4">שגיאה: ${esc((error || sErr).message)}</td></tr>`;
      return;
    }
    forms = data || [];
    signersByForm = {};
    (signers || []).forEach(x => (signersByForm[x.form_id] ||= []).push(x));
    $('sfSaved').innerHTML = forms.length ? forms.map(f => `<tr class="sfm-row">
        <td><strong>${esc(f.title)}</strong></td>
        <td class="sfm-hide">${esc(fmtDate(f.updated_at || f.created_at))}</td>
        <td><span class="sfm-state ${f.status}">${esc(sfStatusText(f, signersOf(f.id)))}</span></td>
        <td class="row-actions"><div class="row-actions-inner"><button type="button" class="btn btn-sm btn-outline" data-open="${f.id}">פתיחה</button></div></td>
      </tr>`).join('') : '<tr class="empty-row"><td colspan="4">עדיין אין טפסים באתר. בחרו טופס למעלה ולחצו "מילוי מכוון".</td></tr>';
  }
  $('sfSaved').addEventListener('click', e => {
    const b = e.target.closest('[data-open]');
    if (b) openDetail(b.dataset.open);
  });

  // ---------------------------------------------------------------- guided filling
  let ed = null;
  const clean = answers => {
    const out = {};
    for (const [k, v] of Object.entries(answers)) {
      if (Array.isArray(v) ? v.length : (v === true || String(v == null ? '' : v).trim() !== '')) out[k] = v;
    }
    return out;
  };

  function openEditor(def, form, answers) {
    if (!def) return;
    const ctx = { org: orgDetails, site, members, previous: forms.map(f => f.answers), today: tadokLocalIso(new Date()), me: profile };
    ed = {
      def, step: 0, rows: {}, saving: false,
      id: form ? form.id : null,
      updatedAt: form ? form.updated_at : null,
      status: form ? form.status : 'draft',
      answers: form ? { ...form.answers } : sfPrefill(def, { ...ctx, answers: answers || {} }),
    };
    $('sfEditorTitle').textContent = def.title;
    hideMsg($('sfEditorMsg'));
    open('sfEditorBackdrop');
    renderStep();
  }

  const steps = () => ed.def.sections.length + 1;   // the sections, then the preview

  function fieldHtml(f) {
    const v = ed.answers[f.key];
    const star = f.required ? ' *' : '';
    const id = 'sfm_' + f.key;
    if (f.type === 'choice') {
      const picked = Array.isArray(v) ? v : [];
      return `<div class="field full"><label>${esc(f.label)}${star}</label><div class="sfm-chips">${f.options.map(o =>
        `<label><input type="checkbox" data-choice="${f.key}" value="${o.value}" ${picked.includes(o.value) ? 'checked' : ''}> ${esc(o.label)}</label>`).join('')}</div></div>`;
    }
    const value = esc(v == null ? '' : v);
    if (f.type === 'long') return `<div class="field full"><label for="${id}">${esc(f.label)}${star}</label><textarea id="${id}" data-key="${f.key}" rows="3" maxlength="${f.max || 300}">${value}</textarea></div>`;
    const type = { date: 'date', phone: 'tel', email: 'email' }[f.type] || 'text';
    const numeric = ['id', 'company_id', 'number'].includes(f.type) ? ' inputmode="numeric"' : '';
    const max = f.type === 'date' ? '' : ` maxlength="${f.max || ({ id: 11, company_id: 11, phone: 16 }[f.type] || 120)}"`;
    return `<div class="field"><label for="${id}">${esc(f.label)}${star}</label><input id="${id}" type="${type}"${numeric}${max} data-key="${f.key}" value="${value}"></div>`;
  }

  function sectionHtml(s) {
    const on = !s.optional || ed.answers['on:' + s.key];
    const toggle = s.optional
      ? `<label class="sfm-optional"><input type="checkbox" data-section="${s.key}" ${on ? 'checked' : ''}> ממלאים את החלק "${esc(s.title)}"</label>` : '';
    if (!on) return `${toggle}<p class="sfm-status">החלק הזה לא יופיע בטופס, ולא נדרשת בו חתימה.</p>`;
    let fields = s.fields.filter(f => f.type !== 'computed');
    let more = '';
    if (s.rows) {
      const used = Math.max(1, ...fields.filter(f => ed.answers[f.key]).map(f => f.row));
      const shown = Math.max(ed.rows[s.key] || 1, used);
      const html = [];
      for (let r = 1; r <= shown; r++) html.push(`<div class="sfm-row-title">מכונה ${r}</div>` + fields.filter(f => f.row === r).map(fieldHtml).join(''));
      if (shown < s.rows) more = '<button type="button" class="btn btn-sm btn-outline" data-more-row="' + s.key + '" data-shown="' + shown + '">+ מכונה נוספת</button>';
      return `${toggle}<div class="form-grid">${html.join('')}</div>${more}`;
    }
    // a section about two people shows each under its own heading
    const html = fields.map((f, i) => (f.heading && f.heading !== (fields[i - 1] || {}).heading ? `<div class="sfm-row-title">${esc(f.heading)}</div>` : '') + fieldHtml(f));
    return `${toggle}<div class="form-grid">${html.join('')}</div>`;
  }

  function errorsHtml(errors, withLinks) {
    if (!errors.length) return '';
    const sectionOf = key => ed.def.sections.findIndex(s => s.fields.some(f => f.key === key));
    return `<div class="sfm-errors"><strong>צריך להשלים לפני שליחה לחתימות:</strong><ul>${errors.slice(0, 12).map(e =>
      `<li>${withLinks ? `<button type="button" data-goto="${sectionOf(e.key)}">${esc(e.message)}</button>` : esc(e.message)}</li>`).join('')}</ul>${errors.length > 12 ? `<div>ועוד ${errors.length - 12}</div>` : ''}</div>`;
  }

  async function renderStep() {
    const body = $('sfEditorBody');
    const last = ed.step === steps() - 1;
    const section = last ? null : ed.def.sections[ed.step];
    $('sfSteps').innerHTML = `שלב ${ed.step + 1} מתוך ${steps()} — <strong>${esc(last ? 'תצוגה ושליחה' : section.title)}</strong>
      <div class="sfm-bar"><i style="width:${Math.round(((ed.step + 1) / steps()) * 100)}%"></i></div>`;
    $('sfPrev').hidden = ed.step === 0;
    $('sfNext').hidden = last;
    $('sfSend').hidden = !last;
    $('sfDraft').textContent = ed.status === 'draft' ? 'שמירת טיוטה' : 'שמירה';
    $('sfSend').textContent = ed.status === 'draft' ? 'שליחה לחתימות' : 'שמירה ועדכון החותמים';
    body.scrollTop = 0;
    if (!last) { body.innerHTML = sectionHtml(section); return; }
    const errors = sfValidate(ed.def, ed.answers);
    $('sfSend').disabled = errors.length > 0;
    body.innerHTML = `${errorsHtml(errors, true)}<div class="sfm-preview" id="sfEditPages"><div class="loading-overlay"><div class="spinner"></div></div></div>`;
    const here = ed;
    try {
      const pages = await sfFormPages(ed.def, ed.answers, [], { stamp, scale: 1.6 });
      if (ed !== here || ed.step !== steps() - 1) return;
      $('sfEditPages').replaceChildren(...pages);
    } catch (err) {
      if (ed === here && $('sfEditPages')) $('sfEditPages').innerHTML = `<p class="sfm-status">התצוגה לא נטענה: ${esc(err.message)}</p>`;
    }
  }

  $('sfEditorBody').addEventListener('input', e => {
    const key = e.target.dataset.key;
    if (key) ed.answers[key] = e.target.value;
  });
  $('sfEditorBody').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.choice) {
      const set = new Set(Array.isArray(ed.answers[t.dataset.choice]) ? ed.answers[t.dataset.choice] : []);
      if (t.checked) set.add(t.value); else set.delete(t.value);
      ed.answers[t.dataset.choice] = [...set];
    } else if (t.dataset.section) {
      ed.answers['on:' + t.dataset.section] = t.checked;
      renderStep();
    }
  });
  $('sfEditorBody').addEventListener('click', e => {
    const more = e.target.closest('[data-more-row]');
    if (more) { ed.rows[more.dataset.moreRow] = Number(more.dataset.shown) + 1; renderStep(); return; }
    const go = e.target.closest('[data-goto]');
    if (go && Number(go.dataset.goto) >= 0) { ed.step = Number(go.dataset.goto); renderStep(); }
  });

  $('sfPrev').addEventListener('click', () => { hideMsg($('sfEditorMsg')); if (ed.step > 0) { ed.step--; renderStep(); } });
  $('sfNext').addEventListener('click', () => {
    const section = ed.def.sections[ed.step];
    const keys = new Set(section.fields.map(f => f.key));
    const errors = sfValidate(ed.def, ed.answers).filter(x => keys.has(x.key));
    if (errors.length) { showMsg($('sfEditorMsg'), errors.slice(0, 4).map(x => x.message).join(' · ') + (errors.length > 4 ? ` ועוד ${errors.length - 4}` : ''), 'error'); return; }
    hideMsg($('sfEditorMsg'));
    ed.step++;
    renderStep();
  });
  $('sfEditorClose').addEventListener('click', () => { if (!ed || !ed.saving) shut('sfEditorBackdrop'); });

  // saves the answers; a saved form is only replaced in the version that was opened
  async function save() {
    const stampNow = new Date().toISOString();
    const row = { answers: clean(ed.answers), updated_by: user.id, updated_at: stampNow };
    if (!ed.id) {
      const { data, error } = await sb.from('safety_forms')
        .insert({ ...row, site_id: site.id, form_key: ed.def.key, template_version: SF_VERSION, title: ed.def.title, status: 'draft' })
        .select('id, updated_at').single();
      if (error) throw new Error(sfDbError(error.message));
      ed.id = data.id; ed.updatedAt = data.updated_at; ed.status = 'draft';
      return;
    }
    const { data, error } = await sb.from('safety_forms').update(row).eq('id', ed.id).eq('updated_at', ed.updatedAt).select('updated_at');
    if (error) throw new Error(sfDbError(error.message));
    if (!data || !data.length) throw new Error('הטופס עודכן בינתיים על ידי משתמש אחר. סגרו, פתחו אותו מחדש ונסו שוב.');
    ed.updatedAt = data[0].updated_at;
  }

  // makes the saved signer list match the form; a slot that stays keeps its link.
  // Returns the places whose link was replaced because another person is now named there.
  async function syncSigners() {
    const slots = sfSignerSlots(ed.def, ed.answers);
    const { data: existing, error } = await sb.from('safety_form_signers').select(SFM_SIGNER_COLUMNS).eq('form_id', ed.id);
    if (error) throw new Error(error.message);
    const changes = sfSignerChanges(existing, slots);
    for (const s of changes.remove) {
      const { error: delErr } = await sb.from('safety_form_signers').delete().eq('id', s.id);
      if (delErr) throw new Error(sfDbError(delErr.message));
    }
    if (changes.add.length) {
      const { error: addErr } = await sb.from('safety_form_signers').insert(changes.add.map(s => ({ ...s, form_id: ed.id, site_id: site.id })));
      if (addErr) throw new Error(sfDbError(addErr.message));
    }
    for (const kept of (existing || []).filter(x => !changes.remove.includes(x))) {
      const want = slots.find(s => s.role_key === kept.role_key);
      if (want && (kept.signer_name || null) !== want.signer_name) {
        const { error: upErr } = await sb.from('safety_form_signers').update({ signer_name: want.signer_name, position: want.position }).eq('id', kept.id);
        if (upErr) throw new Error(sfDbError(upErr.message));
      }
    }
    return changes.add.filter(a => changes.remove.some(r => r.role_key === a.role_key)).map(a => a.role_label);
  }

  async function runSave(send) {
    if (!ed || ed.saving) return;
    const here = ed;
    ed.saving = true;
    ['sfDraft', 'sfSend', 'sfPrev', 'sfNext'].forEach(id => { $(id).disabled = true; });
    hideMsg($('sfEditorMsg'));
    try {
      if (send && sfValidate(ed.def, ed.answers).length) throw new Error('יש שדות שצריך להשלים');
      await save();
      let renewed = [];
      if (send || ed.status !== 'draft') renewed = await syncSigners();
      if (send && ed.status === 'draft') {
        const { data, error } = await sb.from('safety_forms').update({ status: 'waiting', updated_by: user.id, updated_at: new Date().toISOString() })
          .eq('id', ed.id).eq('updated_at', ed.updatedAt).select('updated_at');
        if (error) throw new Error(sfDbError(error.message));
        if (!data || !data.length) throw new Error('הטופס עודכן בינתיים על ידי משתמש אחר. סגרו, פתחו אותו מחדש ונסו שוב.');
        ed.status = 'waiting'; ed.updatedAt = data[0].updated_at;
      }
      await loadForms();
      if (send) { shut('sfEditorBackdrop'); openDetail(here.id); toast('הטופס נשמר וממתין לחתימות', 'success'); }
      else toast(here.status === 'draft' ? 'הטיוטה נשמרה' : 'הטופס נשמר', 'success');
      if (renewed.length) toast(`שם החותם השתנה ולכן הקישור הקודם בוטל (${renewed.join(', ')}). שלחו קישור חדש.`);
    } catch (err) {
      showMsg($('sfEditorMsg'), 'שגיאה: ' + err.message, 'error');
    } finally {
      here.saving = false;
      ['sfDraft', 'sfPrev', 'sfNext'].forEach(id => { $(id).disabled = false; });
      $('sfSend').disabled = !!ed && sfValidate(ed.def, ed.answers).length > 0;
    }
  }
  $('sfDraft').addEventListener('click', () => runSave(false));
  $('sfSend').addEventListener('click', () => runSave(true));

  // ---------------------------------------------------------------- one saved form
  let current = null, detailSeq = 0;
  async function openDetail(id) {
    const f = forms.find(x => x.id === id);
    if (!f) return;
    current = f;
    detailSeq++;
    const def = SF_FORMS[f.form_key];
    const signers = signersOf(f.id);
    const mine = canChange(f);
    $('sfDetailTitle').textContent = f.title;
    $('sfDetailStatus').textContent = `${sfStatusText(f, signers)} · עודכן ${fmtDate(f.updated_at || f.created_at)}`;
    $('sfSigners').innerHTML = signers.length ? signers.map(s => `<li>
        <span class="sfm-who"><strong>${esc(s.role_label)}</strong><span>${esc(s.signer_name || 'ללא שם')}</span></span>
        ${s.signed_at ? `<span class="sfm-done">✓ נחתם ${esc(fmtDate(s.signed_at))} ${s.signed_via === 'link' ? '(בקישור)' : '(במכשיר)'}</span>`
          : (mine && f.status === 'waiting' ? `<span class="sfm-btns"><button type="button" class="btn btn-sm btn-primary" data-sign="${s.id}">חתימה כאן</button>
              <button type="button" class="btn btn-sm btn-outline" data-link="${s.id}">קישור לחותם</button></span>` : '<span class="sfm-status">טרם נחתם</span>')}
      </li>`).join('') : '<li><span class="sfm-status">עדיין לא נקבעו חותמים — לחצו "עריכת התשובות" ואז "שליחה לחתימות".</span></li>';
    $('sfEdit').hidden = !mine || hasSignature(f) || !def;
    $('sfDelete').hidden = !canDelete(f);
    $('sfCopyForm').hidden = !def;
    $('sfDetailPages').replaceChildren();
    open('sfDetailBackdrop');
  }
  $('sfDetailClose').addEventListener('click', () => shut('sfDetailBackdrop'));

  async function currentPages(scale) {
    const f = current;
    return sfFormPages(SF_FORMS[f.form_key], f.answers, signersOf(f.id), { stamp, scale });
  }
  $('sfShow').addEventListener('click', async () => {
    const seq = ++detailSeq;
    const host = $('sfDetailPages');
    host.innerHTML = '<div class="loading-overlay"><div class="spinner"></div></div>';
    try {
      const pages = await currentPages(1.6);
      if (seq === detailSeq) { host.replaceChildren(...pages); host.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (err) { if (seq === detailSeq) host.innerHTML = `<p class="sfm-status">התצוגה לא נטענה: ${esc(err.message)}</p>`; }
  });
  $('sfPdf').addEventListener('click', async e => {
    const btn = e.currentTarget, f = current;
    btn.disabled = true;
    try {
      sfSavePdf(await currentPages(2.4), sfPdfName(f.title, site.name));
      toast('ה-PDF ירד', 'success');
    } catch (err) { toast('יצירת ה-PDF נכשלה: ' + err.message, 'error'); }
    btn.disabled = false;
  });
  $('sfEdit').addEventListener('click', () => { const f = current; shut('sfDetailBackdrop'); openEditor(SF_FORMS[f.form_key], f); });
  $('sfCopyForm').addEventListener('click', () => {
    const f = current;
    shut('sfDetailBackdrop');
    openEditor(SF_FORMS[f.form_key], null, { ...f.answers });
    toast('זהו טופס חדש עם אותן תשובות. הוא יישמר בנפרד.');
  });
  $('sfDelete').addEventListener('click', async () => {
    const f = current;
    if (!confirm(hasSignature(f) ? 'למחוק את הטופס, כולל החתימות שבו? אי אפשר לשחזר.' : 'למחוק את הטופס? אי אפשר לשחזר.')) return;
    const { data, error } = await sb.from('safety_forms').delete().eq('id', f.id).select('id');
    if (error) { toast('המחיקה נכשלה: ' + sfDbError(error.message), 'error'); return; }
    if (!data || !data.length) { toast('המחיקה לא בוצעה — אין הרשאה', 'error'); return; }
    toast('הטופס נמחק', 'success');
    shut('sfDetailBackdrop');
    loadForms();
  });

  // ---------------------------------------------------------------- signing and links
  let pad = null, signing = null;
  $('sfSigners').addEventListener('click', async e => {
    const s = e.target.closest('[data-sign]');
    if (s) {
      const slot = signersOf(current.id).find(x => x.id === s.dataset.sign);
      signing = { slot, formId: current.id };
      $('sfSignTitle').textContent = `חתימה: ${slot.role_label}${slot.signer_name ? ' — ' + slot.signer_name : ''}`;
      hideMsg($('sfSignMsg'));
      open('sfSignBackdrop');
      if (!pad) pad = sgpSignaturePad($('sfPad'));
      pad.fit();
      return;
    }
    const l = e.target.closest('[data-link]');
    if (!l) return;
    const formId = current.id, slot = signersOf(formId).find(x => x.id === l.dataset.link);
    const { data, error } = await sb.rpc('safety_form_tokens', { p_form: formId });
    if (error) { toast('שגיאה בקבלת הקישור: ' + error.message, 'error'); return; }
    const row = (data || []).find(x => x.signer_id === slot.id);
    if (!row) { toast('אין הרשאה לקבל את הקישור', 'error'); return; }
    const link = sfSignLink(location.href, row.token);
    const text = `לחתימה על "${current.title}" (${slot.role_label}), אתר ${site.name}:\n${link}`;
    $('sfShareTitle').textContent = `קישור לחתימה: ${slot.role_label}`;
    $('sfLink').value = link;
    $('sfWa').href = 'https://wa.me/?text=' + encodeURIComponent(text);
    $('sfMail').href = `mailto:?subject=${encodeURIComponent('חתימה על ' + current.title)}&body=${encodeURIComponent(text)}`;
    open('sfShareBackdrop');
  });
  $('sfSignClear').addEventListener('click', () => pad && pad.clear());
  $('sfSignCancel').addEventListener('click', () => shut('sfSignBackdrop'));
  $('sfSignOk').addEventListener('click', async e => {
    const btn = e.currentTarget, what = signing;
    if (!what || pad.isEmpty()) { showMsg($('sfSignMsg'), 'צריך לחתום בתוך המסגרת', 'error'); return; }
    btn.disabled = true;
    const { error } = await sb.rpc('safety_form_sign', { p_signer: what.slot.id, p_signature: pad.toDataURL() });
    btn.disabled = false;
    if (error) { showMsg($('sfSignMsg'), sfDbError(error.message), 'error'); return; }
    pad.clear();
    shut('sfSignBackdrop');
    toast('החתימה נשמרה', 'success');
    await loadForms();
    if (current && current.id === what.formId) openDetail(what.formId);
  });
  $('sfShareClose').addEventListener('click', () => shut('sfShareBackdrop'));
  $('sfCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('sfLink').value); toast('הקישור הועתק', 'success'); }
    catch (_) { $('sfLink').select(); toast('לא ניתן להעתיק — סמנו והעתיקו ידנית', 'error'); }
  });

  await loadContext();
  await loadForms();
}
