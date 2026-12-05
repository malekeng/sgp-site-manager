// ===== חותמת החברה: one small picture kept as text on the company's row (organizations.stamp_data) ==========
// Drawn by טפסי בטיחות in the builder's stamp place (js/safety-forms-core.js, sfDrawPlan).
const STAMP_MAX = 300000;                         // what the database column takes
const STAMP_SIDES = [600, 480, 360, 280, 200];    // the longer side, largest first

const stampOk = url => typeof url === 'string' && url.length <= STAMP_MAX && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url);

// w×h shrunk so the longer side is at most max
function stampSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

// draw(w, h) → data URL. The largest size the database takes, or null.
function stampEncode(width, height, draw) {
  for (const side of STAMP_SIDES) {
    const s = stampSize(width, height, side);
    const url = draw(s.w, s.h);
    if (stampOk(url)) return url;
  }
  return null;
}

// A chosen picture file (PNG/JPEG/WEBP) → PNG data URL; PNG keeps a transparent background.
async function stampFromFile(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('הקובץ אינו תמונה שאפשר לקרוא'));
      i.src = src;
    });
    const out = stampEncode(img.width, img.height, (w, h) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/png');
    });
    if (!out) throw new Error('התמונה מורכבת מדי גם אחרי הקטנה — חתכו אותה סביב החותמת ונסו שוב');
    return out;
  } finally { URL.revokeObjectURL(src); }
}
