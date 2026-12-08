// בקשות עובדים (employee-requests.html), 2026-12-07: the company's side — the named approver and the owner/admins.
// The database returns only what this person may see (no drafts; a certificate file only to owner/admin).
(async function () {
  const auth = await requireAuth('employee-requests.html');
  if (!auth) return;
  const { org, profile, user } = auth;

  const $ = id => document.getElementById(id);
  const listEl = $('empList');
  const isAdmin = profile.role === 'owner' || profile.role === 'admin';
  let requests = [], decisions = [], conditions = [], files = [];
  let ownEmployees = [], staffIds = [];
  let tab = 'todo', busy = false;

  const viewerFor = r => ({ userId: user.id, isAdmin, staffIds, ownEmployee: ownEmployees.includes(r.employee_id) });
  const todoOf = r => empTodo(r, conditions, viewerFor(r));
  const openConditions = r => (empIsClosed(r) ? [] : conditions.filter(c => c.request_id === r.id && c.state !== 'met'));

  async function load() {
    const [reqs, mine, members] = await Promise.all([
      sgpFetchAll(() => sb.from('employee_requests').select('*').eq('organization_id', org.id).not('submitted_at', 'is', null).order('submitted_at', { ascending: false })),
      sb.from('employees').select('id').eq('organization_id', org.id).eq('user_id', user.id),
      isAdmin ? sb.from('organization_members').select('user_id, role').eq('organization_id', org.id).in('role', ['owner', 'admin', 'site_user'])
        : Promise.resolve({ data: [] }),
    ]);
    try {
      if (reqs.error || mine.error || members.error) throw reqs.error || mine.error || members.error;
      ownEmployees = (mine.data || []).map(e => e.id);
      staffIds = (members.data || []).map(m => m.user_id);
      // an approver sees their own file's requests too: those belong to "התיק שלי"
      requests = (reqs.data || []).filter(r => isAdmin || r.approver_id === user.id);
      ({ decisions, conditions, files } = await empLoadDetails(requests.map(r => r.id)));
    } catch (_) {
      listEl.innerHTML = '<div class="emp-empty">טעינת הבקשות נכשלה. רעננו את הדף.</div>';
      return;
    }
    render();
  }

  function render() {
    const waiting = requests.filter(r => todoOf(r).length);
    const open = requests.filter(r => openConditions(r).length);
    $('empTabs').querySelector('[data-tab="todo"]').textContent = `ממתין לטיפולך (${waiting.length})`;
    $('empTabs').querySelector('[data-tab="conditions"]').textContent = `תנאים פתוחים (${open.length})`;
    const list = tab === 'todo' ? waiting : tab === 'conditions' ? open : requests;
    listEl.innerHTML = list.length ? list.map(card).join('')
      : `<div class="emp-empty">${tab === 'todo' ? 'אין בקשות שממתינות לך.' : tab === 'conditions' ? 'אין תנאים פתוחים.' : 'אין עדיין בקשות.'}</div>`;
  }

  function card(r) {
    const todo = todoOf(r);
    const lines = [empDecisionLines(r, decisions)];
    if (r.status === 'pending_pm') lines.push(`<div>ממתין לאישור של ${esc(r.approver_name || '')}</div>`);
    if (r.status === 'returned') lines.push(`<div><b>הוחזר:</b> ${esc(r.review_note || '')}</div>`);
    if (r.status === 'received') lines.push(`<div>התקבל על ידי ${esc(r.reviewed_name || '')}, ${empDate(r.reviewed_at)}</div>`);
    if (r.status === 'cancelled') lines.push(`<div>בוטל על ידי העובד/ת, ${empDate(r.cancelled_at)}</div>`);
    const own = files.filter(f => f.request_id === r.id);
    if (own.length) lines.push(`<div>${empFileLinks(own)}</div>`);

    const actions = [];
    if (todo.includes('pm')) actions.push('<button type="button" class="btn btn-primary btn-sm" data-act="pm">אישור / דחייה</button>');
    if (todo.includes('company')) actions.push('<button type="button" class="btn btn-primary btn-sm" data-act="company">אישור / דחייה של החברה</button>');
    if (todo.includes('sick')) actions.push('<button type="button" class="btn btn-primary btn-sm" data-act="received">התקבל</button>',
      '<button type="button" class="btn btn-outline btn-sm" data-act="return">החזרה עם הערה</button>');
    if (r.kind === 'vacation') actions.push('<button type="button" class="btn btn-outline btn-sm" data-act="pdf">הורדת PDF</button>');

    return `<article class="emp-card" data-id="${esc(r.id)}">
      <div class="emp-card-head">
        <div>
          <h3>${esc(r.employee_name || '')} — ${EMP_KIND[r.kind]}</h3>
          <div class="emp-sub">${[r.job_title, empSiteLabel(r.site_name)].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="emp-sub"><b>${empRange(r.start_date, r.end_date)}</b> · ${empDaysLabel(r.start_date, r.end_date)} · נשלח ${empDate(r.submitted_at)}</div>
        </div>
        ${empChip(r, conditions)}
      </div>
      ${r.kind === 'vacation' && r.body ? `<details><summary class="emp-sub">נוסח הבקשה</summary><div class="emp-letter">${esc(r.body)}</div></details>` : ''}
      <div class="emp-lines">${lines.join('')}</div>
      ${conditions.filter(c => c.request_id === r.id).map(c => conditionBlock(c, r)).join('')}
      <div class="emp-card-actions">${actions.join('')}</div>
    </article>`;
  }

  function conditionBlock(c, r) {
    const due = empConditionDue(c, empToday());
    const late = due === 'late' && !empIsClosed(r);
    const state = c.state === 'met' ? `התקיים (${esc(c.met_name || '')}, ${empDate(c.met_at)})`
      : c.state === 'answered' ? `העובד/ת הגיש/ה, ${empDate(c.answered_at)} — ממתין לאישור` : `להגיש עד ${empDate(c.due_date)}${late ? ' — המועד עבר' : ''}`;
    return `<div class="emp-cond ${late ? 'late' : ''}" data-condition="${esc(c.id)}">
      <div><b>תנאי (${EMP_STAGE[c.stage]}):</b> ${esc(c.body)}</div>
      <div class="emp-sub">${state}</div>
      ${c.answer ? `<div>התשובה: ${esc(c.answer)}</div>` : ''}
      ${empCanReview(c, r, viewerFor(r)) ? `<div class="emp-card-actions">
        <button type="button" class="btn btn-primary btn-sm" data-act="met">התנאי התקיים</button>
        ${c.state === 'answered' ? '<button type="button" class="btn btn-outline btn-sm" data-act="back">החזרה עם הערה</button>' : ''}</div>` : ''}
    </div>`;
  }

  // ---- decision ----
  const form = $('decideForm');
  const pad = sgpSignaturePad($('decideSign'));
  let deciding = null;   // { request, stage }
  $('decideClear').addEventListener('click', () => pad.clear());
  function showFields() {
    const kind = form.elements.kind.value;
    form.querySelectorAll('[data-when="conditional"]').forEach(el => { el.hidden = kind !== 'conditional'; });
    $('decideNoteLabel').textContent = kind === 'rejected' ? 'סיבת הדחייה' : 'הערה (לא חובה)';
    $('stampHint').hidden = !(deciding && deciding.stage === 'company' && kind !== 'rejected');
  }
  form.elements.kind.addEventListener('change', showFields);

  function openDecision(r, stage) {
    deciding = { request: r, stage };
    form.reset();
    hideMsg($('decideMsg'));
    $('decideTitle').textContent = `${r.employee_name || ''}: חופשה ${empRange(r.start_date, r.end_date)}`;
    form.elements.due.value = empDefaultDue(r.start_date, empToday());
    form.elements.due.min = empToday();
    showFields();
    $('decideBackdrop').classList.add('open');
    requestAnimationFrame(() => pad.fit());
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy || !deciding) return;
    hideMsg($('decideMsg'));
    const kind = form.elements.kind.value;
    const note = form.elements.note.value.trim(), condition = form.elements.condition.value.trim();
    if (kind === 'conditional' && !condition) return showMsg($('decideMsg'), 'כתבו את התנאי', 'error');
    if (kind === 'rejected' && !note) return showMsg($('decideMsg'), empError({ message: 'emp_note' }), 'error');
    if (pad.isEmpty()) return showMsg($('decideMsg'), 'חתמו בתיבה לפני השמירה', 'error');
    busy = true;
    const { error } = await sb.rpc('emp_decide', {
      p_id: deciding.request.id, p_stage: deciding.stage, p_decision: kind === 'rejected' ? 'rejected' : 'approved',
      p_note: note || null, p_signature: pad.toDataURL(),
      p_condition: kind === 'conditional' ? condition : null, p_due: kind === 'conditional' ? (form.elements.due.value || null) : null,
    });
    busy = false;
    if (error) return showMsg($('decideMsg'), empError(error), 'error');
    $('decideBackdrop').classList.remove('open');
    toast('ההחלטה נשמרה', 'success');
    await load();
  });
  $('decideCancel').addEventListener('click', () => { $('decideBackdrop').classList.remove('open'); load(); });

  // ---- returning something with a note ----
  let noteSend = null;
  function askNote(title, send) {
    noteSend = send;
    $('noteTitle').textContent = title;
    $('noteText').value = '';
    hideMsg($('noteMsg'));
    $('noteBackdrop').classList.add('open');
  }
  $('noteForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy || !noteSend) return;
    const note = $('noteText').value.trim();
    if (!note) return showMsg($('noteMsg'), empError({ message: 'emp_note' }), 'error');
    busy = true;
    const { error } = await noteSend(note);
    busy = false;
    if (error) return showMsg($('noteMsg'), empError(error), 'error');
    $('noteBackdrop').classList.remove('open');
    toast('הוחזר לעובד/ת', 'success');
    await load();
  });
  $('noteCancel').addEventListener('click', () => $('noteBackdrop').classList.remove('open'));

  async function save(call, done) {
    busy = true;
    const { error } = await call();
    busy = false;
    toast(error ? empError(error) : done, error ? 'error' : 'success');
    await load();
  }

  $('empTabs').addEventListener('click', e => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    tab = btn.dataset.tab;
    $('empTabs').querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    render();
  });

  listEl.addEventListener('click', async e => {
    const fileBtn = e.target.closest('[data-file]');
    if (fileBtn) return empOpenFile(fileBtn.dataset.file);
    const btn = e.target.closest('[data-act]');
    if (!btn || busy) return;
    const r = requests.find(x => x.id === btn.closest('[data-id]').dataset.id);
    if (!r) return;
    const act = btn.dataset.act;
    const conditionId = btn.closest('[data-condition]') && btn.closest('[data-condition]').dataset.condition;
    if (act === 'pm' || act === 'company') return openDecision(r, act);
    if (act === 'received') return save(() => sb.rpc('emp_sick_review', { p_id: r.id, p_received: true, p_note: null }), 'סומן: התקבל');
    if (act === 'return') return askNote('החזרת אישור המחלה', note => sb.rpc('emp_sick_review', { p_id: r.id, p_received: false, p_note: note }));
    if (act === 'met') {
      if (!confirm('לאשר שהתנאי התקיים?')) return;
      return save(() => sb.rpc('emp_condition_review', { p_condition: conditionId, p_met: true, p_note: null }), 'התנאי אושר');
    }
    if (act === 'back') return askNote('החזרת התשובה לתנאי', note => sb.rpc('emp_condition_review', { p_condition: conditionId, p_met: false, p_note: note }));
    if (act === 'pdf') {
      busy = true;
      btn.disabled = true;
      try { await empDownloadLetter({ request: r, decisions, conditions, logoHtml: await pdfLogoHtml(44) }); }
      catch (_) { toast('הפקת ה-PDF נכשלה, נסו שוב', 'error'); }
      busy = false;
      btn.disabled = false;
    }
  });

  await load();
})();
