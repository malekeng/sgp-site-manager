// תיק עובד (2026-12-07): the vacation request as one A4 page — the dates are the headline, the signatures read as the
// way the request travels (the worker, the project manager, the company).
// Needs esc() (js/app.js) and js/employee-core.js; empLetterPdf also needs js/pdf-report.js, jsPDF and html2canvas.
// html2canvas paints this: divs only (nothing is painted inside table cells) and no letter-spacing (Hebrew reverses).

const EMP_LETTER_INK = { navy: '#0E1A20', grey: '#637178', border: '#E3E9E6', soft: '#F3F6F4', green: '#0E7A36', amber: '#926000', red: '#B3261E' };
const EMP_LETTER_TONE = {
  ok: { color: EMP_LETTER_INK.green, background: '#ECF8F0' },
  wait: { color: EMP_LETTER_INK.amber, background: '#FFF6E5' },
  bad: { color: EMP_LETTER_INK.red, background: '#FBEFEE' },
  quiet: { color: EMP_LETTER_INK.grey, background: EMP_LETTER_INK.soft },
};

function empLetterImg(src, height, maxWidth = 160) {
  return /^data:image\//.test(src || '')
    ? `<img src="${esc(src)}" alt="" style="display:block;max-height:${height}px;max-width:${maxWidth}px;">` : '';
}

function empLetterBadge(text, tone) {
  const t = EMP_LETTER_TONE[tone];
  return `<span style="display:inline-block;padding:4px 10px;border-radius:5px;background:${t.background};color:${t.color};font-size:11px;font-weight:700;line-height:1.5;">${text}</span>`;
}

function empLetterDay(value) {
  return `<span dir="ltr" style="display:inline-block;">${esc(empDate(value))}</span>`;
}

function empLetterLines(value) {
  return esc(String(value || '')).replace(/\r?\n/g, '<br>');
}

// one step of the flow, kept low: c = { step, title, state: [text, tone] | null, accent, person, date, note, pictures,
// line (what is signed there), last }
function empLetterCard(c) {
  const ink = EMP_LETTER_INK;
  return `<div style="flex:1;min-width:0;display:flex;flex-direction:column;border:1px solid ${ink.border};border-top:3px solid ${c.accent};border-radius:7px;padding:7px 10px;box-sizing:border-box;${c.last ? '' : 'margin-left:10px;'}">
    <div style="display:flex;align-items:center;margin-bottom:4px;">
      <div style="width:18px;height:18px;line-height:18px;flex-shrink:0;border-radius:9px;background:${ink.soft};color:${c.accent};font-size:10px;font-weight:700;text-align:center;margin-left:6px;">${c.step}</div>
      <div style="min-width:0;font-size:11px;font-weight:700;line-height:1.4;">${c.title}</div>
    </div>
    <div style="display:flex;align-items:flex-start;justify-content:space-between;">
      <div style="min-width:0;padding-left:6px;font-size:10.5px;line-height:1.55;">
        <div><span style="color:${ink.grey};">שם:</span> ${esc(c.person || '')}</div>
        <div><span style="color:${ink.grey};">תאריך:</span> ${empLetterDay(c.date)}</div>
      </div>
      ${c.state ? `<div style="flex-shrink:0;">${empLetterBadge(...c.state)}</div>` : ''}
    </div>
    ${c.note ? `<div style="margin-top:4px;padding-right:7px;border-right:2px solid ${ink.border};font-size:10.5px;line-height:1.45;">${empLetterLines(c.note)}</div>` : ''}
    <div style="margin-top:auto;padding-top:3px;">
      <div style="height:46px;display:flex;align-items:flex-end;justify-content:center;">${c.pictures}</div>
      <div style="border-top:1px solid ${ink.border};margin-top:3px;padding-top:2px;font-size:9.5px;color:${ink.grey};">${c.line}</div>
    </div>
  </div>`;
}

// d = { request, decisions, conditions, me (a draft's details), today, companyLogoHtml, tadokHtml }
function empLetterHtml(d) {
  const ink = EMP_LETTER_INK;
  const r = d.request, me = d.me || {};
  // a sent request is printed exactly as it was signed; today's details of the file fill a draft only
  const draftOnly = key => (r.submitted_at ? '' : me[key] || '');
  const name = r.employee_name || draftOnly('full_name');
  const jobTitle = r.job_title || draftOnly('job_title');
  const site = r.site_name || draftOnly('site');
  const company = r.company_name || draftOnly('company');
  const approver = r.submitted_at ? r.approver_name : (r.approver_name || me.approver_name);
  const conditions = (d.conditions || []).filter(c => c.request_id === r.id);
  const pm = (d.decisions || []).find(x => x.stage === 'pm'), boss = (d.decisions || []).find(x => x.stage === 'company');
  const open = list => list.some(c => c.state !== 'met');
  // an approver who is an owner/admin decides once, as the company: no box of their own once the request was sent
  const showPm = Boolean(pm || (approver && (r.status === 'draft' || r.status === 'pending_pm')));

  const status = {
    draft: ['טיוטה — עדיין לא נשלחה', 'quiet'],
    pending_pm: ['ממתין לאישור מנהל/ת הפרויקט', 'wait'],
    pending_company: ['ממתין לאישור החברה', 'wait'],
    approved: open(conditions) ? ['אושר בתנאי', 'wait'] : ['אושר', 'ok'],
    rejected: ['נדחה', 'bad'],
    cancelled: ['הבקשה בוטלה', 'bad'],
    recorded: ['נרשם', 'ok'],
  }[r.status] || ['ממתין לאישור', 'quiet'];

  const decided = (dec, stage, canStillDecide) => {
    if (!dec) return canStillDecide ? ['ממתין לאישור', 'quiet'] : null;
    if (dec.decision === 'rejected') return ['נדחה', 'bad'];
    return open(conditions.filter(c => c.stage === stage)) ? ['אושר בתנאי', 'wait'] : ['אושר', 'ok'];
  };
  const accent = state => state && state[1] !== 'quiet' ? EMP_LETTER_TONE[state[1]].color : '#AAB5AF';
  const pmState = decided(pm, 'pm', r.status === 'pending_pm');
  const bossState = decided(boss, 'company', r.status === 'pending_pm' || r.status === 'pending_company');

  const body = String(r.body || '').trim().split(/\r?\n\s*\r?\n/).filter(Boolean)
    .map(p => `<p style="margin:0 0 8px;line-height:1.65;">${empLetterLines(p)}</p>`).join('');

  const terms = conditions.map((c, i) => {
    const met = c.state === 'met';
    return `<div style="display:flex;align-items:flex-start;padding:7px 0;${i ? `border-top:1px solid ${ink.border};` : ''}">
      <div style="width:92px;flex-shrink:0;padding-left:12px;box-sizing:border-box;">
        <div style="font-size:11px;font-weight:700;color:${met ? ink.green : ink.amber};">${met ? 'התקיים' : 'תנאי:'}</div>
        <div style="font-size:10px;color:${ink.grey};margin-top:2px;">${c.stage === 'pm' ? 'מנהל/ת הפרויקט' : 'החברה'}</div>
      </div>
      <div style="flex:1;min-width:0;font-size:12px;line-height:1.55;">
        <div>${empLetterLines(c.body)}</div>
        <div style="margin-top:2px;font-size:10.5px;color:${met ? ink.green : ink.grey};">עד ${empLetterDay(c.due_date)}${met && c.met_name ? ` · אישר/ה ${esc(c.met_name)}` : ''}</div>
      </div>
    </div>`;
  }).join('');

  const cards = [
    { title: 'פרטי מגיש/ת הבקשה', state: null, accent: ink.green, person: name, date: r.submitted_at, note: '',
      pictures: empLetterImg(r.signature, 40), line: 'חתימה:' },
    showPm && { title: 'אישור מנהל/ת הפרויקט', state: pmState, accent: accent(pmState), person: pm ? pm.by_name : approver,
      date: pm && pm.decided_at, note: pm && pm.note, pictures: empLetterImg(pm && pm.signature, 40), line: 'חתימה:' },
    { title: 'אישור החברה', state: bossState, accent: accent(bossState), person: boss && boss.by_name,
      date: boss && boss.decided_at, note: boss && boss.note, line: 'חותמת וחתימה מוסמכת:',
      pictures: (boss && boss.stamp ? `<div style="margin-left:8px;">${empLetterImg(boss.stamp, 46, 60)}</div>` : '') + empLetterImg(boss && boss.signature, 36, 110) },
  ].filter(Boolean);

  return `<div style="flex:1;box-sizing:border-box;padding:30px 40px;display:flex;flex-direction:column;font-size:13px;line-height:1.55;word-wrap:break-word;">
    <div style="display:flex;align-items:center;justify-content:space-between;min-height:44px;padding-bottom:14px;border-bottom:1px solid ${ink.border};">
      <div style="flex:1;min-width:0;padding-left:18px;">
        <div style="font-size:16px;font-weight:700;">${esc(company)}</div>
        ${site ? `<div style="margin-top:3px;font-size:11px;color:${ink.grey};">${esc(empSiteLabel(site))}</div>` : ''}
      </div>
      <div style="display:flex;align-items:center;flex-shrink:0;">
        ${d.companyLogoHtml ? `<div style="margin-left:16px;padding-left:16px;border-left:1px solid ${ink.border};">${d.companyLogoHtml}</div>` : ''}
        <div>${d.tadokHtml || ''}</div>
      </div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;margin:18px 0 12px;">
      <div style="font-size:23px;font-weight:700;line-height:1.3;padding-left:12px;">בקשה לאישור חופשה</div>
      <div style="flex-shrink:0;">${empLetterBadge(...status)}</div>
    </div>

    <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:14px;">
      <div style="flex:1;min-width:0;padding-left:12px;">
        <span style="font-size:21px;font-weight:700;">${esc(name)}</span>
        ${jobTitle ? `<span style="font-size:12px;color:${ink.grey};margin-right:8px;">${esc(jobTitle)}</span>` : ''}
      </div>
      <div style="flex-shrink:0;font-size:11px;color:${ink.grey};">תאריך: ${empLetterDay(r.submitted_at || d.today)}</div>
    </div>

    <div style="display:flex;align-items:center;border:1px solid ${ink.border};border-right:5px solid #22D86B;border-radius:8px;background:${ink.soft};padding:15px 20px;margin-bottom:18px;">
      <div style="flex:1;min-width:0;">
        <div style="font-size:11px;color:${ink.grey};margin-bottom:5px;">מועד החופשה</div>
        <div dir="ltr" style="font-size:27px;line-height:1.3;font-weight:700;text-align:right;white-space:nowrap;">${empRange(r.start_date, r.end_date)}</div>
      </div>
      <div style="width:100px;flex-shrink:0;border-right:1px solid #D5E0D9;margin-right:18px;text-align:center;">
        <div style="font-size:42px;font-weight:700;line-height:1.05;color:${ink.green};">${empDays(r.start_date, r.end_date) || ''}</div>
        <div style="font-size:12px;color:${ink.green};margin-top:2px;">${empDays(r.start_date, r.end_date) === 1 ? 'יום' : 'ימים'}</div>
      </div>
    </div>

    <div style="margin-bottom:12px;padding-right:12px;border-right:2px solid ${ink.border};line-height:1.6;">
      <div style="font-size:11px;font-weight:700;color:${ink.grey};">לכבוד:</div>
      ${approver ? `<div>${esc(approver)}, מנהל/ת הפרויקט</div>` : ''}
      <div>הנהלת ${esc(company)}</div>
    </div>
    <p style="margin:0 0 7px;">שלום רב,</p>
    ${body}
    <div style="margin-top:6px;line-height:1.6;">בכבוד רב,<br><b>${esc(name)}</b></div>

    <div style="margin-top:auto;padding-top:18px;">
      ${terms ? `<div style="border-top:1px solid ${ink.border};border-bottom:1px solid ${ink.border};padding:4px 0;margin-bottom:14px;">
        <div style="font-size:11px;font-weight:700;padding-top:4px;">תנאי האישור</div>${terms}
      </div>` : ''}
      <div style="display:flex;align-items:stretch;">
        ${cards.map((c, i) => empLetterCard({ ...c, step: i + 1, last: i === cards.length - 1 })).join('')}
      </div>
    </div>
  </div>`;
}

function empLetterFileName(r) {
  const who = String(r.employee_name || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '-');
  return `בקשת-חופשה_${who ? who + '_' : ''}${r.start_date}.pdf`;
}

async function empLetterPdf(d) {
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await sgpPaintPage(pdf, empLetterHtml(d), { rootW: 794, landscape: false, footPx: 0, addPage: false });
  pdf.save(empLetterFileName({ ...d.request, employee_name: d.request.employee_name || (d.me && d.me.full_name) }));
}
