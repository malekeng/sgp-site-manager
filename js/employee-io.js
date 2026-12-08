// תיק עובד (2026-12-07): shared by my-file.html and employee-requests.html — the two Edge Functions, the files,
// the PDF and the pieces of a request card. Needs js/app.js, js/employee-core.js and js/employee-letter.js.

async function empCall(fn, body) {
  const { data: { session } } = await sb.auth.getSession();
  const form = body instanceof FormData;
  const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/${fn}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session && session.access_token}`, ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? body : JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || out.error) throw new Error(out.error || 'הפעולה לא הצליחה. נסו שוב.');
  return out;
}

function empUpload(requestId, kind, file) {
  if (file.size > 10485760) return Promise.reject(new Error('הקובץ גדול מדי (עד 10MB)'));
  const form = new FormData();
  form.append('request_id', requestId);
  form.append('kind', kind);
  form.append('file', file);
  return empCall('employee-file', form);
}

// the window opens at the tap (phones block one opened later), then gets the two-minute link
async function empOpenFile(fileId) {
  const win = window.open('', '_blank');
  try {
    const { url } = await empCall('employee-file', { action: 'link', file_id: fileId });
    if (win) win.location.href = url; else window.location.href = url;
  } catch (err) {
    if (win) win.close();
    toast(err.message, 'error');
  }
}

// a worker is not a member of the company, so cannot read its logo: the function signs it for them
async function empWorkerLogoHtml(employeeId) {
  try {
    const { logo } = await empCall('employee-file', { action: 'logo', employee_id: employeeId });
    if (!logo) return '';
    const blob = await (await fetch(logo)).blob();
    const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    return `<img src="${src}" alt="" style="height:44px;display:block;">`;
  } catch (_) {
    return '';
  }
}

function empDownloadLetter({ request, decisions, conditions, me, logoHtml }) {
  return empLetterPdf({
    request, conditions, me, today: empToday(), companyLogoHtml: logoHtml,
    decisions: decisions.filter(d => d.request_id === request.id),
    tadokHtml: pdfTadokMarkHtml(22, false),
  });
}

// everything under the requests the person may see (the database decides which rows come back)
// The ids travel in the address, so they go 100 at a time, and each answer is read page by page: a missing
// condition would show an approval as unconditional.
async function empLoadDetails(ids) {
  const out = { decisions: [], conditions: [], files: [] };
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const [d, c, f] = await Promise.all([
      sgpFetchAll(() => sb.from('employee_decisions').select('*').in('request_id', part)),
      sgpFetchAll(() => sb.from('employee_conditions').select('*').in('request_id', part)),
      sgpFetchAll(() => sb.from('employee_request_files').select('id, request_id, kind, name, uploaded_at').in('request_id', part).order('uploaded_at')),
    ]);
    const error = d.error || c.error || f.error;
    if (error) throw error;
    out.decisions.push(...d.data);
    out.conditions.push(...c.data);
    out.files.push(...f.data);
  }
  return out;
}

const EMP_STAGE = { pm: 'מנהל/ת הפרויקט', company: 'הנהלת החברה' };

function empChip(request, conditions) {
  const s = empStatus(request, conditions);
  return `<span class="emp-chip ${s.tone}">${esc(s.label)}</span>`;
}

function empDecisionLines(request, decisions) {
  return decisions.filter(d => d.request_id === request.id)
    .sort((a, b) => (a.stage === 'pm' ? -1 : 1) - (b.stage === 'pm' ? -1 : 1))
    .map(d => `<div>${EMP_STAGE[d.stage]}: <b>${d.decision === 'approved' ? 'אישור' : 'דחייה'}</b> — ${esc(d.by_name)}, ${empDate(d.decided_at)}${d.note ? ` · ${esc(d.note)}` : ''}</div>`)
    .join('');
}

function empFileLinks(files) {
  return files.map(f => `<button type="button" class="emp-link" data-file="${esc(f.id)}">📎 ${esc(f.name)}</button>`).join(' ');
}
