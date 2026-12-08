// ===== "ייצוא כל המידע": every record and every attached file of the company, in one ZIP =====
// Runs in the owner's browser with the owner's own permissions, so it can only read what the
// owner can already see. Nothing is written anywhere except the downloaded file.

const COMPANY_EXPORT_JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
const COMPANY_EXPORT_PAGE = 1000;   // PostgREST returns at most this many rows per request
// every column the signed-in member may read: the link token of a safety form is not among them (database migration
// 2026-11-30 audit-seven-leads-token-column), so "select *" would be refused
const COMPANY_EXPORT_SAFETY_COLUMNS = 'id, site_id, contractor_id, status, contractor_name, contractor_reg, site_name, client_name, ' +
  'site_manager_name, training_date, start_time, end_time, face_to_face, language, translation, topics, instructor_name, ' +
  'instructor_id_number, instructor_role, instructor_signed_on, instructor_signature, submitted_at, created_by, created_at, updated_by, updated_at';
// the same for a safety form's signers: their link token is not readable either (migration 2026-12-05-safety-forms.sql)
const COMPANY_EXPORT_SIGNER_COLUMNS = 'id, form_id, site_id, role_key, role_label, signer_name, position, signature, signed_at, signed_via, captured_by, created_at';
const COMPANY_EXPORT_TABLES = [
  { table: 'concrete_pours', label: 'יציקות בטון' },
  { table: 'rebar_deliveries', label: 'משלוחי ברזל' },
  { table: 'rebar_orders', label: 'הזמנות ברזל' },
  { table: 'rebar_order_items', label: 'שורות הזמנות ברזל' },
  { table: 'rebar_receipts', label: 'קבלות ברזל' },
  { table: 'rebar_receipt_items', label: 'שורות קבלות ברזל' },
  { table: 'purchase_orders', label: 'הזמנות רכש' },
  { table: 'purchase_order_items', label: 'שורות הזמנות רכש' },
  { table: 'purchase_receipts', label: 'קבלות רכש' },
  { table: 'purchase_receipt_items', label: 'שורות קבלות רכש' },
  { table: 'prestressed_slabs', label: 'לוח״דים' },
  { table: 'vendor_submissions', label: 'הגשות לאישור' },
  { table: 'quality_controls', label: 'בקרת איכות' },
  { table: 'facility_file_items', label: 'תיק מתקן' },
  { table: 'exceptions', label: 'חריגים' },
  { table: 'tasks', label: 'משימות' },
  { table: 'weekly_work_plans', label: 'תכנית עבודה' },
  { table: 'weekly_meetings', label: 'סיכומי ישיבות' },
  { table: 'correspondence', label: 'יועצים ומתכננים' },
  { table: 'quantity_sheets', label: 'גיליונות כמויות' },
  { table: 'quantity_items', label: 'סעיפי כמויות' },
  { table: 'quantity_takeoffs', label: 'חישובי כמויות' },
  { table: 'price_quotes', label: 'הצעות מחיר' },
  { table: 'site_notices', label: 'הודעות' },
  { table: 'safety_trainings', label: 'הדרכות בטיחות', columns: COMPANY_EXPORT_SAFETY_COLUMNS },
  { table: 'safety_training_attendees', label: 'משתתפי הדרכות בטיחות' },
  { table: 'safety_forms', label: 'טפסי בטיחות' },
  { table: 'safety_form_signers', label: 'חותמים על טפסי בטיחות', columns: COMPANY_EXPORT_SIGNER_COLUMNS },
  { table: 'documents', label: 'מסמכים מצורפים' },
];
// A signature is a PNG kept as text: far over what one Excel cell takes, and no use in a cell. It goes into the ZIP as a
// picture, and the cell names the file.
const COMPANY_EXPORT_SIGNATURES = [
  { table: 'safety_trainings', column: 'instructor_signature', who: 'מדריך', nameColumn: 'instructor_name' },
  { table: 'safety_training_attendees', column: 'signature', who: 'משתתף', nameColumn: 'full_name' },
  { table: 'safety_form_signers', column: 'signature', who: 'חותם', nameColumn: 'signer_name' },
];
// תיק עובד: kept by company, not by site. Row security gives the owner the sent requests; a draft stays its writer's.
const COMPANY_EXPORT_EMPLOYEE_TABLES = [
  { table: 'employees', label: 'עובדים' },
  { table: 'employee_requests', label: 'בקשות עובדים' },
  { table: 'employee_decisions', label: 'החלטות בבקשות עובדים' },
  { table: 'employee_conditions', label: 'תנאים בבקשות עובדים' },
  { table: 'employee_request_files', label: 'קבצים בבקשות עובדים' },
  { table: 'employee_account_events', label: 'אירועי חשבון עובדים' },
];
const COMPANY_EXPORT_EMPLOYEE_SIGNATURES = {
  employee_requests: { who: 'עובד', nameColumn: 'employee_name' },
  employee_decisions: { who: 'מאשר', nameColumn: 'by_name' },
};
const COMPANY_EXPORT_CELL_MAX = 32000;   // Excel refuses a cell of more than 32,767 characters
const COMPANY_EXPORT_LABEL = Object.fromEntries(COMPANY_EXPORT_TABLES.map(t => [t.table, t.label]));

function exportCellValue(v) {
  if (v === null || v === undefined) return '';
  const out = typeof v === 'object' ? JSON.stringify(v) : v;
  if (typeof out === 'string' && out.length > COMPANY_EXPORT_CELL_MAX) return out.slice(0, COMPANY_EXPORT_CELL_MAX) + '…[נחתך — ארוך מדי לתא]';
  return out;
}

// The signatures of a table's rows become picture files: { rows (the cell holds the file's path), files: [{ path, base64 }] }
function exportSignatureFiles(table, rows, siteName, used) {
  const spec = COMPANY_EXPORT_SIGNATURES.find(s => s.table === table);
  if (!spec) return { rows, files: [] };
  const files = [];
  const out = rows.map(r => {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(r[spec.column] || ''));
    if (!m) return r;
    const folder = `קבצים/${exportZipSafe(siteName[r.site_id] || 'ללא אתר')}/חתימות בטיחות`;
    const name = `${exportZipSafe(r[spec.nameColumn] || spec.who)} (${spec.who}) ${String(r.id).slice(0, 8)}`;
    let path = `${folder}/${name}.png`;
    for (let n = 2; used.has(path); n++) path = `${folder}/${name} (${n}).png`;
    used.add(path);
    files.push({ path, base64: m[1] });
    return { ...r, [spec.column]: path };
  });
  return { rows: out, files };
}

// the company's stamp (organizations.stamp_data) as a picture file, or null
function exportStampFile(dataUrl) {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  return m ? { path: `קבצים/חותמת החברה.${m[1] === 'png' ? 'png' : 'jpg'}`, base64: m[2] } : null;
}

// the stamp a safety form kept at its first signature, as a picture file; the same stamp is written once
function exportFormStamps(table, rows, used) {
  if (table !== 'safety_forms') return { rows, files: [] };
  const files = [], stamps = new Map();
  const out = rows.map(r => {
    const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(r.stamp_data || ''));
    if (!m) return r;
    if (!stamps.has(r.stamp_data)) {
      const path = exportUniquePath('קבצים/טפסי בטיחות', `חותמת בטופס ${String(r.id).slice(0, 8)}.${m[1] === 'png' ? 'png' : 'jpg'}`, used);
      stamps.set(r.stamp_data, path);
      files.push({ path, base64: m[2] });
    }
    return { ...r, stamp_data: stamps.get(r.stamp_data) };
  });
  return { rows: out, files };
}

function exportUniquePath(folder, name, used) {
  const dot = name.lastIndexOf('.');
  let path = `${folder}/${name}`;
  for (let n = 2; used.has(path); n++) {
    path = `${folder}/${dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`}`;
  }
  used.add(path);
  return path;
}

// Signatures of the employee files, and the stamp each approval keeps, as picture files (the cell names the file).
// The same stamp picture is written once.
function exportEmployeePictures(table, rows, used) {
  const spec = COMPANY_EXPORT_EMPLOYEE_SIGNATURES[table];
  if (!spec) return { rows, files: [] };
  const folder = 'קבצים/תיקי עובדים/חתימות';
  const files = [], stamps = new Map();
  const out = rows.map(r => {
    const row = { ...r };
    const id = String(r.id).slice(0, 8);
    const sig = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(r.signature || ''));
    if (sig) {
      row.signature = exportUniquePath(folder, `${exportZipSafe(r[spec.nameColumn] || spec.who)} (${spec.who}) ${id}.png`, used);
      files.push({ path: row.signature, base64: sig[1] });
    }
    const stamp = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(r.stamp || ''));
    if (stamp) {
      if (!stamps.has(r.stamp)) {
        const path = exportUniquePath(folder, `חותמת באישור ${id}.${stamp[1] === 'png' ? 'png' : 'jpg'}`, used);
        stamps.set(r.stamp, path);
        files.push({ path, base64: stamp[2] });
      }
      row.stamp = stamps.get(r.stamp);
    }
    return row;
  });
  return { rows: out, files };
}

// a medical certificate has a folder of its own
function exportEmployeeFilePath(file, employeeName, used) {
  const top = file.kind === 'certificate' ? 'קבצים/אישורי מחלה' : 'קבצים/תיקי עובדים';
  return exportUniquePath(`${top}/${exportZipSafe(employeeName || 'עובד')}`, exportZipSafe(file.name), used);
}

// Files a record points to that have no "documents" row: the picture of a rebar element (params.image_path, saved by
// rebar-orders.js). They are listed like documents, so they are downloaded into the same folders.
function exportRecordFiles(table, rows) {
  if (table !== 'rebar_order_items') return [];
  const seen = new Set(), out = [];
  for (const r of rows || []) {
    const p = r.params && typeof r.params === 'object' ? r.params.image_path : null;
    if (typeof p !== 'string' || !p || seen.has(p)) continue;
    seen.add(p);
    out.push({ file_path: p, file_name: p.split('/').pop(), site_id: r.site_id, linked_table: table });
  }
  return out;
}

function exportZipSafe(s) {
  return String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^\.+/, '_').trim().slice(0, 120) || '_';
}

function exportFilePath(doc, siteName, used) {
  const folder = `קבצים/${exportZipSafe(siteName)}/${exportZipSafe(COMPANY_EXPORT_LABEL[doc.linked_table] || 'כללי')}`;
  return exportUniquePath(folder, exportZipSafe(doc.file_name || String(doc.file_path || '').split('/').pop()), used);
}

async function exportFetchAll(fetchPage, pageSize = COMPANY_EXPORT_PAGE) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

function exportSheetRows(rows) {
  const columns = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  return { columns, values: rows.map(r => columns.map(c => exportCellValue(r[c]))) };
}

function exportReadme({ orgName, date, counts, fileCount, failed }) {
  return [
    `ייצוא כל המידע — ${orgName}`,
    `תאריך: ${date}`,
    '',
    'הקובץ "נתונים.xlsx" כולל גיליון לכל נושא, עם כל העמודות כפי שהן נשמרות במערכת.',
    'התיקייה "קבצים" כוללת את כל המסמכים והתמונות שצורפו, לפי אתר ← נושא, את חתימות טפסי הבטיחות כתמונות ואת חותמת החברה.',
    'קבצי תיקי העובדים נמצאים ב"קבצים/תיקי עובדים", ואישורי מחלה בתיקייה נפרדת "קבצים/אישורי מחלה" (מידע רפואי — שמרו בהתאם). טיוטות שעובד לא שלח אינן נכללות.',
    'לא כלולים: דואר נכנס שטרם שויך לרשומה, פניות תמיכה, תמונות פרופיל ולוגו החברה.',
    '',
    'רשומות:',
    ...counts.map(([label, n]) => `  ${label}: ${n}`),
    '',
    `קבצים שהורדו: ${fileCount}`,
    ...(failed.length ? ['', 'קבצים שלא ניתן היה להוריד:', ...failed.map(f => `  ${f}`)] : []),
  ].join('\r\n');
}

function exportLoadJsZip() {
  if (window.JSZip) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = COMPANY_EXPORT_JSZIP_URL; s.onload = resolve; s.onerror = () => reject(new Error('טעינת רכיב הדחיסה נכשלה'));
    document.head.appendChild(s);
  });
}

async function companyExport(org, onProgress = () => {}) {
  await Promise.all([sgpLoadExcelJs(), exportLoadJsZip()]);
  const date = new Date().toISOString().slice(0, 10);

  onProgress('טוען אתרים…');
  const sites = await exportFetchAll((a, b) => sb.from('sites').select('*').eq('organization_id', org.id).order('id').range(a, b));
  const siteIds = sites.map(s => s.id);
  const siteName = Object.fromEntries(sites.map(s => [s.id, s.name]));

  const wb = new ExcelJS.Workbook();
  const addSheet = (label, rows) => {
    const ws = wb.addWorksheet(label.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    const { columns, values } = exportSheetRows(rows);
    if (!columns.length) { ws.addRow(['אין רשומות']); return; }
    ws.addRow(columns).font = { bold: true };
    values.forEach(v => ws.addRow(v));
  };
  const counts = [['אתרים', sites.length]];
  addSheet('אתרים', sites);

  const members = await exportFetchAll((a, b) => sb.from('organization_members').select('user_id, role').eq('organization_id', org.id).order('user_id').range(a, b));
  const people = members.length
    ? await exportFetchAll((a, b) => sb.from('profiles').select('id, full_name, username, email, phone, job_title').in('id', members.map(m => m.user_id)).order('id').range(a, b))
    : [];
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  const memberRows = members.map(m => ({ ...byId[m.user_id], role: m.role }));
  addSheet('משתמשים', memberRows);
  counts.push(['משתמשים', memberRows.length]);

  let documents = [];
  const used = new Set(), failed = [];
  const pictureFiles = [], recordFiles = [];
  for (const t of COMPANY_EXPORT_TABLES) {
    onProgress(`טוען ${t.label}…`);
    const fetched = siteIds.length
      ? await exportFetchAll((a, b) => sb.from(t.table).select(t.columns || '*').in('site_id', siteIds).order('id').range(a, b))
      : [];
    const sig = exportSignatureFiles(t.table, fetched, siteName, used);
    const stamped = exportFormStamps(t.table, sig.rows, used);
    const rows = stamped.rows;
    pictureFiles.push(...sig.files, ...stamped.files);
    recordFiles.push(...exportRecordFiles(t.table, rows));
    addSheet(t.label, rows);
    counts.push([t.label, rows.length]);
    if (t.table === 'documents') documents = rows;
  }

  let employeeFiles = [];
  const employeeName = {};
  for (const t of COMPANY_EXPORT_EMPLOYEE_TABLES) {
    onProgress(`טוען ${t.label}…`);
    const fetched = await exportFetchAll((a, b) => sb.from(t.table).select('*').eq('organization_id', org.id).order('id').range(a, b));
    const pictures = exportEmployeePictures(t.table, fetched, used);
    pictureFiles.push(...pictures.files);
    addSheet(t.label, pictures.rows);
    counts.push([t.label, fetched.length]);
    if (t.table === 'employees') fetched.forEach(e => { employeeName[e.id] = e.full_name; });
    if (t.table === 'employee_request_files') employeeFiles = fetched;
  }

  const { data: company, error: companyErr } = await sb.from('organizations').select('stamp_data').eq('id', org.id).single();
  const unread = companyErr ? ['קבצים/חותמת החברה'] : [];
  const stampFile = company && exportStampFile(company.stamp_data);
  if (stampFile) pictureFiles.push(stampFile);

  const zip = new JSZip();
  zip.file('נתונים.xlsx', await wb.xlsx.writeBuffer());
  for (const f of pictureFiles) zip.file(f.path, f.base64, { base64: true });

  let done = 0;
  const documentFiles = documents.filter(d => d.file_path);
  const listed = new Set(documentFiles.map(d => d.file_path));
  const withPath = documentFiles.concat(recordFiles.filter(f => !listed.has(f.file_path)));
  for (let i = 0; i < withPath.length; i += 100) {
    const chunk = withPath.slice(i, i + 100);
    const { data: signed, error } = await sb.storage.from('documents').createSignedUrls(chunk.map(d => d.file_path), 600);
    if (error) throw new Error(error.message);
    const queue = chunk.map((d, j) => ({ d, url: signed?.[j]?.signedUrl }));
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const target = exportFilePath(item.d, siteName[item.d.site_id] || 'ללא אתר', used);
        try {
          if (!item.url) throw new Error('no url');
          const res = await fetch(item.url);
          if (!res.ok) throw new Error(String(res.status));
          zip.file(target, await res.blob());
        } catch (_) { failed.push(target); }
        onProgress(`מוריד קבצים ${++done}/${withPath.length}…`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  // the employees' files are in a private bucket: each one through the Edge Function, which checks who asks
  let fetchedEmployeeFiles = 0;
  for (const f of employeeFiles) {
    const target = exportEmployeeFilePath(f, employeeName[f.employee_id], used);
    try {
      const { url } = await empCall('employee-file', { action: 'link', file_id: f.id });
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      zip.file(target, await res.blob());
      fetchedEmployeeFiles++;
    } catch (_) { unread.push(target); }
    onProgress(`מוריד קבצי עובדים ${fetchedEmployeeFiles}/${employeeFiles.length}…`);
  }

  const fileCount = done - failed.length + pictureFiles.length + fetchedEmployeeFiles, missed = failed.concat(unread);
  zip.file('קרא אותי.txt', exportReadme({ orgName: org.name, date, counts, fileCount, failed: missed }));
  onProgress('דוחס…');
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `TADOK-${org.slug || 'export'}-${date}.zip`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  onProgress(`הקובץ ירד: ${counts.reduce((s, [, n]) => s + n, 0)} רשומות, ${fileCount} קבצים${missed.length ? `, ${missed.length} קבצים לא ירדו (פירוט בקובץ "קרא אותי")` : ''}.`);
}
