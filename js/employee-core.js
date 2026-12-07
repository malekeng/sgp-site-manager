// תיק עובד (2026-12-07): the logic of the pages, with no page and no server in it (tests/employee-core.test.mjs).
// What the database allows is decided by the database; these only say what to show and which buttons to offer.

const EMP_STATUS = {
  draft: ['טיוטה', 'off'], pending_pm: ['ממתין למנהל/ת הפרויקט', 'wait'], pending_company: ['ממתין להנהלה', 'wait'],
  approved: ['אושר', 'ok'], rejected: ['נדחה', 'bad'], cancelled: ['בוטל', 'off'], recorded: ['נרשם', 'ok'],
  sent: ['נשלח', 'wait'], received: ['התקבל', 'ok'], returned: ['הוחזר להשלמה', 'bad'],
};
const EMP_KIND = { vacation: 'בקשת חופשה', sick: 'אישור מחלה' };

function empDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

// ---- word for word as edge-functions/employee-account.ts ----
function empWorkerEmail(digits, slug) {
  return 'w' + digits + '.' + slug + '@worker.tadok.internal';
}

function empIsWorkerUser(user) {
  return /@worker\.tadok\.internal$/.test((user && user.email) || '');
}

// ---- dates: a day is a day (no time zone moves it) ----
function empDate(value) {
  if (!value) return '';
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  const d = new Date(value);
  if (isNaN(d)) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}
function empRange(start, end) {
  return start === end ? empDate(start) : `${empDate(start)} – ${empDate(end)}`;
}
function empDays(start, end) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
}
function empDaysLabel(start, end) {
  const n = empDays(start, end);
  return n === 1 ? 'יום אחד' : `${n} ימים`;
}
function empAddDays(iso, n) {
  return new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
}
function empToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
// the database's own default: a week before the leave, not before today
function empDefaultDue(start, today) {
  const week = empAddDays(start, -7);
  return week > today ? week : today;
}

// ---- states ----
function empStatus(request, conditions) {
  const open = request.status === 'approved'
    && (conditions || []).some(c => c.request_id === request.id && c.state !== 'met');
  if (open) return { key: 'conditional', label: 'אושר בתנאי', tone: 'cond' };
  const [label, tone] = EMP_STATUS[request.status] || [request.status, 'off'];
  return { key: request.status, label, tone };
}

function empConditionDue(condition, today) {
  if (condition.state !== 'open') return condition.state;
  if (today > condition.due_date) return 'late';
  return today >= empAddDays(condition.due_date, -7) ? 'soon' : 'open';
}

function empIsClosed(request) {
  return request.status === 'cancelled' || request.status === 'rejected';
}

// what the worker still has to do
function empReminders(requests, conditions, today) {
  const out = [];
  for (const r of requests || []) {
    if (empIsClosed(r)) continue;
    if (r.kind === 'sick' && r.status === 'returned') {
      out.push({ requestId: r.id, late: true, text: `אישור המחלה (${empRange(r.start_date, r.end_date)}) הוחזר: ${r.review_note || ''}`.trim() });
    }
    for (const c of conditions || []) {
      if (c.request_id !== r.id || c.state !== 'open') continue;
      const due = empConditionDue(c, today);
      if (due === 'open' && !c.return_note) continue;
      const back = c.return_note ? ` הוחזר: ${c.return_note}.` : '';
      out.push({
        requestId: r.id, late: due === 'late',
        text: `תנאי לחופשה ${empRange(r.start_date, r.end_date)}: ${c.body}.${back} ${due === 'late' ? 'המועד עבר' : 'להגיש עד'} ${empDate(c.due_date)}`,
      });
    }
  }
  return out;
}

// viewer = { userId, isAdmin, staffIds, ownEmployee } — mirrors emp_decide / emp_nav
function empTodo(request, conditions, viewer) {
  if (viewer.ownEmployee || empIsClosed(request)) return [];
  const isApprover = !!request.approver_id && request.approver_id === viewer.userId;
  const out = [];
  if (request.status === 'pending_pm' && isApprover) out.push('pm');
  if (viewer.isAdmin && (request.status === 'pending_company'
      || (request.status === 'pending_pm' && !isApprover && !(viewer.staffIds || []).includes(request.approver_id)))) out.push('company');
  if (viewer.isAdmin && request.kind === 'sick' && request.status === 'sent') out.push('sick');
  if ((conditions || []).some(c => c.request_id === request.id && c.state === 'answered'
      && ((c.stage === 'pm' && isApprover) || (c.stage === 'company' && viewer.isAdmin)))) out.push('condition');
  return out;
}

function empCanReview(condition, request, viewer) {
  if (viewer.ownEmployee || empIsClosed(request) || condition.state === 'met') return false;
  return !!viewer.isAdmin || (condition.stage === 'pm' && request.approver_id === viewer.userId);
}

// ---- the letter (the company's paper form) ----
// a site's name as written under a person: many already start with "אתר"
function empSiteLabel(name) {
  return !name ? '' : /^אתר(\s|$)/.test(name) ? name : `אתר ${name}`;
}

function empIsForeman(jobTitle) {
  return /מנהל(\/ת)? עבודה/.test(jobTitle || '');
}
function empLetterBody(start, end, jobTitle) {
  const when = start === end ? `בתאריך ${empDate(start)}` : `בין התאריכים ${empDate(start)} ועד ${empDate(end)}`;
  const parts = [`הריני מגיש/ה בזאת בקשה לאישור חופשה ${when}.`];
  if (empIsForeman(jobTitle)) {
    parts.push('לצורך היערכות החברה ובהתאם לדרישות הבטיחות, אדאג מבעוד מועד למנהל עבודה מחליף ורשום באתר לתקופת היעדרותי, כך שהדרישות הנדרשות מבחינת נוכחות מנהל עבודה באתר יהיו מוסדרות כנדרש.');
  }
  parts.push('אודה על אישורכם מראש, על מנת לאפשר היערכות ותיאום בהתאם.');
  return parts.join('\n\n');
}

// ---- words ----
const EMP_ERRORS = {
  emp_not_found: 'הבקשה לא נמצאה, או שאין לך הרשאה לפעולה הזו. רעננו את הדף.',
  emp_kind: 'סוג בקשה לא תקין',
  emp_sick_closed: 'העלאת אישור מחלה עדיין לא נפתחה',
  emp_dates: 'בדקו את התאריכים: תאריך הסיום לא יכול להיות לפני תאריך ההתחלה, ועד שנה אחת',
  emp_locked: 'הבקשה כבר נשלחה ואי אפשר לערוך אותה. אפשר לבטל ולפתוח בקשה חדשה.',
  emp_status: 'הבקשה כבר השתנתה בינתיים. רעננו את הדף.',
  emp_no_file: 'צרפו תמונה או PDF של אישור המחלה',
  emp_signature: 'חסרה חתימה',
  emp_own: 'אי אפשר לאשר בקשה של עצמך',
  emp_stage: 'שלב אישור לא תקין',
  emp_decision: 'בחרו אישור או דחייה',
  emp_note: 'יש לכתוב את הסיבה',
  emp_condition: 'תנאי אפשר להוסיף רק לאישור',
  emp_due: 'המועד לתנאי צריך להיות מהיום ועד תחילת החופשה',
  emp_empty: 'כתבו תשובה או צרפו קובץ',
  emp_too_many: 'אפשר לצרף עד 10 קבצים לבקשה',
  emp_name: 'חסר שם',
  emp_site: 'האתר לא שייך לחברה',
  emp_approver: 'המאשר/ת חייב/ת להיות משתמש/ת אחר/ת בחברה',
};
function empError(error) {
  return EMP_ERRORS[error && error.message] || 'הפעולה לא הצליחה. נסו שוב.';
}

function empNotice(event) {
  const what = { temp_password: 'ניתנה לחשבון סיסמה זמנית', deactivated: 'התיק הושבת', reactivated: 'התיק הופעל מחדש' }[event.event] || event.event;
  return `${what} בתאריך ${empDate(event.at)}${event.by_name ? ` על ידי ${event.by_name}` : ''}`;
}
