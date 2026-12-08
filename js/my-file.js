// התיק שלי (my-file.html), 2026-12-07. A worker (own login, not a member of the company) sees only this page;
// a person of the company sees it inside TADOK. Every change goes through the database functions emp_*.
(async function () {
  const WORKER_LOGIN = 'worker-login.html';
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.href = WORKER_LOGIN; return; }

  const isWorker = empIsWorkerUser(session.user);
  let member = null;
  if (isWorker) {
    if (mustChangePassword(session.user)) { location.href = WORKER_LOGIN; return; }
    document.body.classList.add('emp-solo');
    document.getElementById('empTop').hidden = false;
    document.getElementById('empLogout').addEventListener('click', async () => {
      await sb.auth.signOut();
      location.href = WORKER_LOGIN;
    });
    if (!(await tadokEnsureAccepted(session.user.id, null, WORKER_LOGIN, 'employee_policy_acceptances'))) return;
  } else {
    member = await requireAuth('my-file.html');
    if (!member) return;
  }

  const $ = id => document.getElementById(id);
  const listEl = $('empList');
  let me = null, sickOpen = false, events = [];
  let requests = [], decisions = [], conditions = [], files = [];
  let editing = null, busy = false, textTouched = false;

  async function load() {
    const { data, error } = await sb.rpc('emp_me');
    if (error) { listEl.innerHTML = `<div class="emp-empty">טעינת התיק נכשלה. רעננו את הדף.</div>`; return; }
    const records = (data && data.records) || [];
    me = member ? records.find(r => r.organization_id === member.org.id) : records[0];
    sickOpen = !!(data && data.sick_open);
    events = (data && data.events) || [];
    if (me) {
      const res = await sb.from('employee_requests').select('*').eq('employee_id', me.employee_id).order('created_at', { ascending: false });
      if (res.error) { listEl.innerHTML = `<div class="emp-empty">טעינת הבקשות נכשלה. רעננו את הדף.</div>`; return; }
      requests = res.data || [];
      try { ({ decisions, conditions, files } = await empLoadDetails(requests.map(r => r.id))); }
      catch (_) { listEl.innerHTML = `<div class="emp-empty">טעינת הבקשות נכשלה. רעננו את הדף.</div>`; return; }
    }
    render();
  }

  function render() {
    $('empActions').hidden = !me;
    if (!me) {
      $('empWho').textContent = '';
      $('empReminders').innerHTML = $('empNotices').innerHTML = '';
      listEl.innerHTML = `<div class="emp-empty">${isWorker ? 'התיק אינו פעיל. פנו למעסיק.' : 'אין לך תיק עובד פעיל. אפשר לפנות לבעל/ת החברה או למנהל/ת.'}</div>`;
      return;
    }
    $('empWho').textContent = [me.full_name, me.job_title, empSiteLabel(me.site), me.company,
      me.approver_name && `מאשר/ת: ${me.approver_name}`].filter(Boolean).join(' · ');
    $('newSickBtn').hidden = !sickOpen;
    $('sickSoon').hidden = sickOpen;
    $('empReminders').innerHTML = empReminders(requests, conditions, empToday())
      .map(r => `<div class="emp-banner ${r.late ? 'late' : ''}">${esc(r.text)}</div>`).join('');
    const notes = events.map(e => `<div class="emp-banner note">${esc(empNotice(e))}</div>`);
    $('empNotices').innerHTML = notes.slice(0, 1).join('')
      + (notes.length > 1 ? `<details><summary class="emp-sub">הודעות קודמות על החשבון (${notes.length - 1})</summary>${notes.slice(1).join('')}</details>` : '');
    listEl.innerHTML = requests.length ? requests.map(card).join('') : '<div class="emp-empty">אין עדיין בקשות.</div>';
  }

  function card(r) {
    const closed = empIsClosed(r);
    const lines = [empDecisionLines(r, decisions)];
    if (r.status === 'pending_pm') lines.push(`<div>ממתין לאישור של ${esc(r.approver_name || '')}</div>`);
    if (r.status === 'returned') lines.push(`<div><b>הוחזר:</b> ${esc(r.review_note || '')}</div>`);
    if (r.status === 'received') lines.push(`<div>התקבל על ידי ${esc(r.reviewed_name || '')}, ${empDate(r.reviewed_at)}</div>`);
    const own = files.filter(f => f.request_id === r.id);
    if (own.length) lines.push(`<div>${empFileLinks(own)}</div>`);

    const actions = [];
    if (r.status === 'draft') actions.push('<button type="button" class="btn btn-primary btn-sm" data-act="edit">המשך ושליחה</button>');
    if (r.status === 'returned') actions.push('<button type="button" class="btn btn-primary btn-sm" data-act="edit">העלאה ושליחה מחדש</button>');
    if (r.kind === 'vacation') actions.push('<button type="button" class="btn btn-outline btn-sm" data-act="pdf">הורדת PDF</button>');
    if (!closed) actions.push(`<button type="button" class="btn btn-ghost btn-sm" data-act="cancel">${r.status === 'draft' ? 'ביטול הטיוטה' : 'ביטול הבקשה'}</button>`);

    return `<article class="emp-card" data-id="${esc(r.id)}">
      <div class="emp-card-head">
        <div><h3>${EMP_KIND[r.kind]}</h3><div class="emp-sub">${empRange(r.start_date, r.end_date)} · ${empDaysLabel(r.start_date, r.end_date)}</div></div>
        ${empChip(r, conditions)}
      </div>
      <div class="emp-lines">${lines.join('')}</div>
      ${conditions.filter(c => c.request_id === r.id).map(c => conditionBlock(c, closed)).join('')}
      <div class="emp-card-actions">${actions.join('')}</div>
    </article>`;
  }

  function conditionBlock(c, closed) {
    const due = empConditionDue(c, empToday());
    const state = c.state === 'met' ? `התקיים (${esc(c.met_name || '')}, ${empDate(c.met_at)})`
      : c.state === 'answered' ? 'הוגש — ממתין לאישור' : `להגיש עד ${empDate(c.due_date)}${due === 'late' ? ' — המועד עבר' : ''}`;
    return `<div class="emp-cond ${due === 'late' ? 'late' : ''}" data-condition="${esc(c.id)}">
      <div><b>תנאי (${EMP_STAGE[c.stage]}):</b> ${esc(c.body)}</div>
      <div class="emp-sub">${state}</div>
      ${c.answer ? `<div>התשובה: ${esc(c.answer)}</div>` : ''}
      ${c.return_note && c.state === 'open' ? `<div><b>הוחזר:</b> ${esc(c.return_note)}</div>` : ''}
      ${c.state === 'open' && !closed ? `<textarea rows="2" maxlength="1000" placeholder="התשובה שלך (לדוגמה: פרטי המחליף)"></textarea>
        <input type="file" accept="image/*,application/pdf">
        <div class="emp-card-actions"><button type="button" class="btn btn-primary btn-sm" data-act="answer">הגשה</button></div>` : ''}
    </div>`;
  }

  // ---- בקשת חופשה ----
  const vac = $('vacForm');
  const pad = sgpSignaturePad($('vacSign'));
  $('vacClear').addEventListener('click', () => pad.clear());

  function fillText() {
    if (textTouched) return;
    const { start, end } = vac.elements;
    if (start.value && end.value && end.value >= start.value) vac.elements.body.value = empLetterBody(start.value, end.value, me.job_title);
  }
  vac.elements.start.addEventListener('change', () => {
    if (!vac.elements.end.value || vac.elements.end.value < vac.elements.start.value) vac.elements.end.value = vac.elements.start.value;
    fillText();
  });
  vac.elements.end.addEventListener('change', fillText);
  vac.elements.body.addEventListener('input', () => { textTouched = true; });
  $('vacResetText').addEventListener('click', () => { textTouched = false; fillText(); });

  function openVacation(r) {
    editing = r || null;
    vac.reset();
    hideMsg($('vacMsg'));
    textTouched = false;
    if (r) {
      vac.elements.start.value = r.start_date;
      vac.elements.end.value = r.end_date;
      vac.elements.body.value = r.body || '';
      textTouched = !!r.body && r.body !== empLetterBody(r.start_date, r.end_date, me.job_title);
    }
    $('vacationBackdrop').classList.add('open');
    requestAnimationFrame(() => pad.fit());
  }

  function vacationValues() {
    const { start, end, body } = vac.elements;
    if (!start.value || !end.value || end.value < start.value) throw { message: 'emp_dates' };
    return { p_id: editing ? editing.id : null, p_employee: me.employee_id, p_start: start.value, p_end: end.value, p_body: body.value.trim() };
  }

  async function saveVacation() {
    const { data, error } = await sb.rpc('emp_save_draft', { ...vacationValues(), p_kind: 'vacation' });
    if (error) throw error;
    editing = { id: data, status: 'draft' };
  }

  async function runVacation(send) {
    if (busy) return;
    hideMsg($('vacMsg'));
    const { start, body } = vac.elements;
    if (send) {
      if (!body.value.trim()) return showMsg($('vacMsg'), 'כתבו את נוסח הבקשה', 'error');
      if (pad.isEmpty()) return showMsg($('vacMsg'), 'חתמו בתיבה לפני השליחה', 'error');
      if (start.value && !body.value.includes(empDate(start.value))
          && !confirm(`נוסח הבקשה לא מזכיר את תאריך ההתחלה ${empDate(start.value)}. לשלוח בכל זאת?`)) return;
    }
    busy = true;
    try {
      if (send) {
        // saved and signed in one step, so what is signed is what is on this screen
        const { data, error } = await sb.rpc('emp_send_vacation', { ...vacationValues(), p_signature: pad.toDataURL() });
        if (error) throw error;
        toast(data.status === 'recorded' ? 'הבקשה נרשמה' : 'הבקשה נשלחה לאישור', 'success');
      } else {
        await saveVacation();
        toast('הטיוטה נשמרה', 'success');
      }
      $('vacationBackdrop').classList.remove('open');
      await load();
    } catch (err) {
      showMsg($('vacMsg'), empError(err), 'error');
    } finally {
      busy = false;
    }
  }
  vac.addEventListener('submit', e => { e.preventDefault(); runVacation(true); });
  $('vacDraft').addEventListener('click', () => runVacation(false));
  $('vacCancel').addEventListener('click', () => { $('vacationBackdrop').classList.remove('open'); load(); });
  $('newVacationBtn').addEventListener('click', () => openVacation(null));

  // ---- אישור מחלה ----
  const sick = $('sickForm');
  function openSick(r) {
    editing = r || null;
    sick.reset();
    hideMsg($('sickMsg'));
    const returned = !!r && r.status === 'returned';
    sick.elements.start.disabled = sick.elements.end.disabled = returned;
    if (r) { sick.elements.start.value = r.start_date; sick.elements.end.value = r.end_date; }
    $('sickBackdrop').classList.add('open');
  }
  sick.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    hideMsg($('sickMsg'));
    const { start, end, file } = sick.elements;
    const picked = file.files[0];
    if (!picked) return showMsg($('sickMsg'), empError({ message: 'emp_no_file' }), 'error');
    busy = true;
    try {
      let id = editing && editing.id;
      if (!editing || editing.status === 'draft') {
        const { data, error } = await sb.rpc('emp_save_draft', {
          p_id: id || null, p_employee: me.employee_id, p_kind: 'sick', p_start: start.value, p_end: end.value, p_body: null,
        });
        if (error) throw new Error(empError(error));
        id = data;
        editing = { id, status: 'draft' };
      }
      await empUpload(id, 'certificate', picked);
      const { error } = await sb.rpc('emp_submit', { p_id: id, p_signature: null });
      if (error) throw new Error(empError(error));
      toast('אישור המחלה נשלח', 'success');
      $('sickBackdrop').classList.remove('open');
      await load();
    } catch (err) {
      showMsg($('sickMsg'), err.message, 'error');
    } finally {
      busy = false;
    }
  });
  $('sickCancel').addEventListener('click', () => { $('sickBackdrop').classList.remove('open'); load(); });
  $('newSickBtn').addEventListener('click', () => openSick(null));

  // ---- the cards ----
  listEl.addEventListener('click', async e => {
    const fileBtn = e.target.closest('[data-file]');
    if (fileBtn) return empOpenFile(fileBtn.dataset.file);
    const btn = e.target.closest('[data-act]');
    if (!btn || busy) return;
    const r = requests.find(x => x.id === btn.closest('[data-id]').dataset.id);
    if (!r) return;
    const act = btn.dataset.act;
    if (act === 'edit') return r.kind === 'sick' ? openSick(r) : openVacation(r);

    busy = true;
    btn.disabled = true;
    try {
      if (act === 'cancel') {
        if (!confirm(r.status === 'draft' ? 'לבטל את הטיוטה?' : 'לבטל את הבקשה? המאשרים יראו שהיא בוטלה.')) return;
        const { error } = await sb.rpc('emp_cancel', { p_id: r.id });
        if (error) throw new Error(empError(error));
        toast('הבקשה בוטלה', 'success');
        await load();
      } else if (act === 'pdf') {
        const logoHtml = member ? await pdfLogoHtml(44) : await empWorkerLogoHtml(me.employee_id);
        await empDownloadLetter({ request: r, decisions, conditions, me, logoHtml });
      } else if (act === 'answer') {
        const block = btn.closest('[data-condition]');
        const text = block.querySelector('textarea').value.trim();
        const picked = block.querySelector('input[type="file"]').files[0];
        if (!text && !picked) throw new Error(empError({ message: 'emp_empty' }));
        if (picked) await empUpload(r.id, 'condition', picked);
        const { error } = await sb.rpc('emp_condition_answer', { p_condition: block.dataset.condition, p_answer: text });
        if (error) throw new Error(empError(error));
        toast('התשובה נשלחה', 'success');
        await load();
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      busy = false;
      btn.disabled = false;
    }
  });

  await load();
})();
