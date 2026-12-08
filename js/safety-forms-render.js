// ===== טפסי בטיחות: the original page, with the answers and signatures drawn on it ==========================
// Needs pdf.js 3.11.174 (pdfjsLib), jsPDF 2.5.1 for saving, js/safety-forms-core.js (sfFitText, sfFitAcross).
// The page is the original file rendered as it is; nothing of it is changed or cut. The browser writes the Hebrew
// (right to left); a value without Hebrew letters (numbers, phones, e-mail) is written left to right.

const SF_PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
const SF_PDF_FONTS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/';
const SF_PEN = '#11235a';                 // the answers are written in pen blue, apart from the printed black
const SF_FONT = 'Arial, "Liberation Sans", sans-serif';
const SF_PAGE_W = 595;                    // the width of an A4 page in points

function sfLoadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('טעינת תמונת חתימה נכשלה'));
    img.src = src;
  });
}

const sfIsRtl = text => /[֐-׿؀-ۿ]/.test(text);

function sfWrite(ctx, lines, size, box, W, H, k) {
  const right = (box.x + box.w) * W - 2 * k, lineH = size * 1.15 * k;
  const top = box.y * H + (box.h * H - lines.length * lineH) / 2;
  lines.forEach((line, i) => {
    if (!line) return;
    ctx.direction = sfIsRtl(line) ? 'rtl' : 'ltr';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `${size * k}px ${SF_FONT}`;
    ctx.fillStyle = SF_PEN;
    ctx.fillText(line, right, top + i * lineH + lineH / 2);
  });
}

// Draws one page's part of the plan over its canvas.
async function sfDrawOn(canvas, pageNo, plan) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, k = W / SF_PAGE_W;
  const measure = (t, s) => { ctx.font = `${s * k}px ${SF_FONT}`; return ctx.measureText(t).width / k; };
  const ptW = b => b.w * SF_PAGE_W - 4, ptH = b => b.h * (H / k);
  for (const item of plan.filter(x => x.p === pageNo)) {
    const b = item.box;
    if (item.kind === 'text' && item.long) {
      const boxes = item.boxes;
      const fit = sfFitAcross(item.text, boxes.map(ptW), ptH(boxes[0]), 10, measure);
      boxes.forEach((bx, i) => sfWrite(ctx, [fit.lines[i] || ''], fit.size, bx, W, H, k));
    } else if (item.kind === 'text') {
      const fit = sfFitText(item.text, ptW(b), ptH(b), 10, measure);
      sfWrite(ctx, fit.lines, fit.size, b, W, H, k);
    } else if (item.kind === 'circle') {
      ctx.save();
      ctx.strokeStyle = SF_PEN;
      ctx.lineWidth = 1.2 * k;
      ctx.beginPath();
      ctx.ellipse((b.x + b.w / 2) * W, (b.y + b.h / 2) * H, (b.w / 2) * W + 1.5 * k, (b.h / 2) * H + 1.5 * k, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'image') {
      const img = await sfLoadImage(item.src);
      const bw = b.w * W, bh = b.h * H, s = Math.min(bw / img.width, bh / img.height);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';   // a picture with a white background still shows the printed lines
      ctx.drawImage(img, b.x * W + (bw - img.width * s) / 2, b.y * H + (bh - img.height * s) / 2, img.width * s, img.height * s);
      ctx.restore();
    }
  }
}

// The original file's pages as canvases, with the plan drawn on them. pdfBytes: ArrayBuffer of the template.
async function sfRenderPages(pdfBytes, plan, scale = 2.2) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = SF_PDF_WORKER;
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes.slice(0)), standardFontDataUrl: SF_PDF_FONTS }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    await sfDrawOn(canvas, n, plan);
    out.push(canvas);
  }
  return out;
}

// the rendered pages as a PDF file (A4 portrait, one picture per page)
function sfSavePdf(canvases, filename) {
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  canvases.forEach((c, i) => {
    if (i) pdf.addPage('a4', 'portrait');
    const w = 210, h = Math.min(297, (c.height / c.width) * w);
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
  });
  pdf.save(filename);
}

function sfPdfName(title, siteName) {
  const safe = s => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 60);
  return `${safe(title)}${siteName ? ' - ' + safe(siteName) : ''}.pdf`;
}

// A template file from the private library (Edge Function safety-library): with the signed-in session, or with a signing
// link's token. Kept for the visit.
const sfFileCache = new Map();
async function sfFetchFile(key, token) {
  if (sfFileCache.has(key)) return sfFileCache.get(key);
  let url = `${SUPABASE_FUNCTIONS_URL}/safety-library?key=${encodeURIComponent(key)}`;
  const headers = {};
  if (token) url += `&token=${encodeURIComponent(token)}`;
  else {
    const { data: { session } } = await sb.auth.getSession();
    headers.Authorization = `Bearer ${session ? session.access_token : ''}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    let msg = 'טעינת הקובץ נכשלה';
    try { msg = (await res.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
  const bytes = await res.arrayBuffer();
  sfFileCache.set(key, bytes);
  return bytes;
}

// a signature as saved (signed_at) with its calendar day in Israel, the same on every device
const sfIsraelDay = at => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const sfLocalSigners = signers => (signers || []).map(s => (s.signed_at ? { ...s, signed_local: sfIsraelDay(s.signed_at) } : s));

// the pages of one saved or still-edited form, answers and signatures drawn on
async function sfFormPages(def, answers, signers, { token, stamp, scale } = {}) {
  const bytes = await sfFetchFile(def.file, token);
  return sfRenderPages(bytes, sfDrawPlan(def, answers, sfLocalSigners(signers), stamp || ''), scale || 2.2);
}
