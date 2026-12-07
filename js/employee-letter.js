// תיק עובד (2026-12-07): the vacation request as one A4 page, in the order of the company's paper form.
// Needs esc() (js/app.js) and js/employee-core.js; empLetterPdf also needs js/pdf-report.js, jsPDF and html2canvas.
// Divs only: html2canvas paints nothing inside table cells.

function empLetterImg(src, height) {
  return /^data:image\//.test(src || '') ? `<img src="${esc(src)}" alt="" style="max-height:${height}px;max-width:190px;display:block;">` : '';
}

function empLetterBox(title, lines, picture, extra = '') {
  return `<div style="border:1px solid #C9D2D8;border-radius:6px;padding:10px 14px;margin-top:10px;">
    <div style="font-weight:700;font-size:13px;margin-bottom:6px;">${title}</div>
    <div style="display:table;width:100%;">
      <div style="display:table-cell;vertical-align:top;font-size:13px;line-height:1.9;">${lines}</div>
      <div style="display:table-cell;vertical-align:bottom;width:200px;">${picture}</div>
    </div>${extra}
  </div>`;
}

function empLetterWho(name, date) {
  return `<div>שם: ${esc(name || '')}</div><div>תאריך: ${esc(date || '')}</div><div>חתימה:</div>`;
}

// d = { request, decisions, conditions, me (a draft's details), today, companyLogoHtml, tadokHtml }
function empLetterHtml(d) {
  const r = d.request, me = d.me || {};
  const name = r.employee_name || me.full_name || '';
  const jobTitle = r.job_title || me.job_title || '';
  const site = r.site_name || me.site || '';
  const company = r.company_name || me.company || '';
  const approver = r.submitted_at ? r.approver_name : (r.approver_name || me.approver_name);
  const decisions = d.decisions || [], conditions = (d.conditions || []).filter(c => c.request_id === r.id);
  const pm = decisions.find(x => x.stage === 'pm'), boss = decisions.find(x => x.stage === 'company');

  const mark = r.status === 'draft' ? 'טיוטה — עדיין לא נשלחה' : r.status === 'cancelled' ? 'הבקשה בוטלה' : '';
  const result = (dec, stage) => {
    if (!dec) return '';
    const open = conditions.some(c => c.stage === stage && c.state !== 'met');
    const word = dec.decision === 'rejected' ? 'נדחה' : open ? 'אושר בתנאי' : 'אושר';
    return `<div style="font-weight:700;">${word}</div>${dec.note ? `<div>${esc(dec.note)}</div>` : ''}`;
  };
  const terms = stage => conditions.filter(c => c.stage === stage).map(c => `<div style="margin-top:6px;font-size:13px;">
    <b>תנאי:</b> ${esc(c.body)} — עד ${empDate(c.due_date)}${c.state === 'met' ? ` <b>(התקיים${c.met_name ? `, אישר/ה ${esc(c.met_name)}` : ''})</b>` : ''}</div>`).join('');

  const body = String(r.body || '').split(/\n{2,}/).filter(Boolean)
    .map(p => `<p style="margin:0 0 10px;">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

  return `<div style="padding:40px 56px;font-size:14px;line-height:1.7;">
    ${mark ? `<div style="text-align:center;color:#B3261E;font-weight:700;margin-bottom:10px;">${mark}</div>` : ''}
    <div style="display:table;width:100%;">
      <div style="display:table-cell;vertical-align:top;">
        <div style="font-weight:700;">${esc(name)}${jobTitle ? ` — ${esc(jobTitle)}` : ''}</div>
        <div>${site ? `${esc(empSiteLabel(site))} — ` : ''}${esc(company)}</div>
        <div>תאריך: ${empDate(r.submitted_at || d.today)}</div>
      </div>
      <div style="display:table-cell;vertical-align:top;width:190px;">
        <div style="display:table;margin-right:auto;">${d.companyLogoHtml || ''}</div>
        <div style="display:table;margin-right:auto;margin-top:8px;">${d.tadokHtml || ''}</div>
      </div>
    </div>
    <div style="text-align:center;margin:22px 0 14px;border-bottom:2px solid #0E1A20;padding-bottom:12px;">
      <div style="font-size:22px;font-weight:700;">בקשה לאישור חופשה</div>
      <div style="font-size:15px;" dir="ltr">${empRange(r.start_date, r.end_date)}</div>
    </div>
    <div style="margin-bottom:12px;">
      <div style="font-weight:700;">לכבוד:</div>
      ${approver ? `<div>${esc(approver)}, מנהל/ת הפרויקט</div>` : ''}
      <div>הנהלת ${esc(company)}</div>
    </div>
    <p style="margin:0 0 10px;">שלום רב,</p>
    ${body}
    <div style="margin:14px 0 4px;">בכבוד רב,<br>${esc(name)}</div>
    ${empLetterBox(`פרטי מגיש/ת הבקשה${jobTitle ? ` (${esc(jobTitle)})` : ''}`,
      empLetterWho(name, empDate(r.submitted_at)), empLetterImg(r.signature, 60))}
    ${approver || pm ? empLetterBox('אישור מנהל/ת הפרויקט',
      result(pm, 'pm') + empLetterWho(pm ? pm.by_name : approver, pm ? empDate(pm.decided_at) : ''), empLetterImg(pm && pm.signature, 60), terms('pm')) : ''}
    ${empLetterBox(`אישור החברה (${esc(company)}) — חותמת וחתימה מוסמכת`,
      result(boss, 'company') + empLetterWho(boss && boss.by_name, boss ? empDate(boss.decided_at) : ''),
      empLetterImg(boss && boss.stamp, 80) + empLetterImg(boss && boss.signature, 60), terms('company'))}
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
