// ===== טפסי בטיחות: the operator's upload of the template files out of the research ZIP =====================
// Needs js/safety-forms-defs.js (SF_LIBRARY) and js/supabase-client.js. Only the files the library names are sent, one by
// one, to the Edge Function safety-library (platform admins only). Nothing else in the ZIP leaves the browser.

const SF_JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';

// paths of the ZIP's entries → { found: [{ key, title, path }], missing: [{ key, title, zipName }] }, in library order
function sfZipEntries(paths) {
  const byName = new Map();
  for (const p of paths || []) {
    if (p.endsWith('/') || p.startsWith('__MACOSX/')) continue;
    const name = p.slice(p.lastIndexOf('/') + 1).toLowerCase();
    if (!byName.has(name)) byName.set(name, p);
  }
  const found = [], missing = [];
  for (const e of SF_LIBRARY) {
    const path = byName.get(e.zipName.toLowerCase());
    if (path) found.push({ key: e.key, title: e.title, path });
    else missing.push({ key: e.key, title: e.title, zipName: e.zipName });
  }
  return { found, missing };
}

// zip: a loaded JSZip; send(key, blob) throws with a message when refused; onItem(entry, errorText | null)
async function sfUploadLibrary(zip, send, onItem) {
  const { found, missing } = sfZipEntries(Object.keys(zip.files));
  let done = 0;
  const failed = [];
  for (const e of found) {
    try {
      await send(e.key, await zip.file(e.path).async('blob'));
      done++;
      if (onItem) onItem(e, null);
    } catch (err) {
      failed.push(e);
      if (onItem) onItem(e, err.message);
    }
  }
  return { done, failed, missing };
}

async function sfSendTemplate(key, blob) {
  const { data: { session } } = await sb.auth.getSession();
  const form = new FormData();
  form.append('key', key);
  form.append('file', new File([blob], key));
  const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/safety-library`,
    { method: 'POST', headers: { Authorization: `Bearer ${session ? session.access_token : ''}` }, body: form });
  if (!res.ok) {
    let msg = `שגיאה ${res.status}`;
    try { msg = (await res.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
}

function sfLoadJsZip() {
  if (window.JSZip) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SF_JSZIP_URL;
    s.onload = resolve;
    s.onerror = () => reject(new Error('טעינת רכיב הדחיסה נכשלה'));
    document.head.appendChild(s);
  });
}

// the card in platform-admin.html: choose the ZIP, upload, one line per file
function sfLibraryUploadMount(input, button, status, list) {
  const line = (title, text, color) => {
    const li = document.createElement('li');
    li.textContent = `${text} ${title}`;
    if (color) li.style.color = color;
    list.appendChild(li);
  };
  button.addEventListener('click', async () => {
    const file = input.files && input.files[0];
    if (!file) { status.textContent = 'בחרו קודם את קובץ ה-ZIP'; return; }
    button.disabled = true;
    list.replaceChildren();
    try {
      status.textContent = 'פותח את הקובץ…';
      await sfLoadJsZip();
      const zip = await JSZip.loadAsync(file);
      const { found, missing } = sfZipEntries(Object.keys(zip.files));
      if (!found.length) { status.textContent = 'בקובץ הזה אין אף אחד מקובצי המאגר'; button.disabled = false; return; }
      let n = 0;
      const r = await sfUploadLibrary(zip, sfSendTemplate, (e, err) => {
        status.textContent = `מעלה ${++n}/${found.length}…`;
        line(e.title, err ? `✗ (${err})` : '✓', err ? 'var(--danger)' : '');
      });
      for (const m of missing) line(`${m.title} (${m.zipName})`, '— חסר ב-ZIP:', 'var(--danger)');
      status.textContent = `הועלו ${r.done} מתוך ${SF_LIBRARY.length}` + (r.failed.length ? `, ${r.failed.length} נכשלו` : '') + (r.missing.length ? `, ${r.missing.length} חסרים` : '');
    } catch (err) { status.textContent = 'ההעלאה נכשלה: ' + err.message; }
    button.disabled = false;
  });
}
