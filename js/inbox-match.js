// "דואר נכנס" (2026-11-04): which record a document that came by email belongs to.
// Strong only when the match is full and unique; a partial or shared match is shown as options,
// and nothing is filled before a person presses "צרף". Pure: reads its arguments, never changes them.

const INBOX_MATCH_DAYS = 45;

// every note number in a "delivery_note_number" cell (one per line, or commas/spaces)
function sgpInboxNoteList(text) {
  return String(text || '').match(/\d{4,}/g) || [];
}

function sgpInboxNear(iso, ref) {
  if (!iso || !ref) return true;
  return Math.abs(Date.parse(iso) - Date.parse(ref)) <= INBOX_MATCH_DAYS * 86400000;
}

function sgpInboxDdMm(iso) {
  const m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${m[2]}/${m[1]}` : '';
}

function sgpInboxLabel(table, row) {
  if (table === 'concrete_pours') {
    return [sgpInboxDdMm(row.pour_date), row.element, row.location, row.concrete_grade].filter(Boolean).join(' · ');
  }
  if (table === 'prestressed_slabs') {
    const no = String(row.order_number ?? '').trim();
    return [sgpInboxDdMm(row.delivery_date || row.order_date), no ? `הזמנה ${no}` : null, row.location].filter(Boolean).join(' · ') || 'רשומה';
  }
  return [sgpInboxDdMm(row.delivery_date), row.plan_ref].filter(Boolean).join(' · ') || 'רשומה';
}

function sgpInboxStrong(table, row, confidence, reason) {
  return { table, recordId: row.id, siteId: row.site_id, confidence, reason };
}
function sgpInboxOptions(table, rows, reason) {
  return { options: rows.map(r => ({ table, recordId: r.id, siteId: r.site_id, label: sgpInboxLabel(table, r) })), reason };
}

function sgpInboxSuggestLab(ex, pours) {
  const notes = [...new Set((ex.samples || []).map(s => s.note).filter(Boolean))];
  if (notes.length) {
    const hits = pours.map(p => {
      const own = sgpInboxNoteList(p.delivery_note_number);
      return { p, n: notes.filter(x => own.includes(x)).length };
    }).filter(h => h.n > 0).sort((a, b) => b.n - a.n);
    const full = hits.filter(h => h.n === notes.length);
    if (full.length === 1 && hits.length === 1) {
      return sgpInboxStrong('concrete_pours', full[0].p, 'strong', `${notes.length} מתוך ${notes.length} תעודות משלוח תואמות`);
    }
    if (hits.length) {
      return sgpInboxOptions('concrete_pours', hits.map(h => h.p), hits.length > 1
        ? `תעודות המשלוח נמצאות ב-${hits.length} יציקות` : `${hits[0].n} מתוך ${notes.length} תעודות משלוח תואמות`);
    }
  }
  const sameDay = pours.filter(p => ex.pour_date && p.pour_date === ex.pour_date);
  const same = sameDay.filter(p => ex.grade && p.concrete_grade === ex.grade);
  if (same.length === 1) return sgpInboxStrong('concrete_pours', same[0], 'medium', 'תאריך וסוג בטון תואמים');
  if (same.length > 1) return sgpInboxOptions('concrete_pours', same, 'כמה יציקות באותו תאריך ובאותו סוג בטון');
  if (sameDay.length) return sgpInboxOptions('concrete_pours', sameDay, 'יציקות באותו תאריך');
  return null;
}

function sgpInboxSuggestConcreteNote(ex, pours) {
  // the extracted notes are read the way the stored ones are (their digits), or "SH26002917" never matches itself
  // (2026-11-30, Codex DOCS-14)
  const notes = [...new Set((ex.trucks || []).map(t => t.note).filter(Boolean).flatMap(sgpInboxNoteList))];
  const hits = pours.filter(p => sgpInboxNoteList(p.delivery_note_number).some(n => notes.includes(n)));
  if (hits.length === 1) return sgpInboxStrong('concrete_pours', hits[0], 'strong', 'מספר התעודה רשום ביציקה הזאת');
  if (hits.length > 1) return sgpInboxOptions('concrete_pours', hits, 'מספר התעודה רשום בכמה יציקות');
  return { create: true, table: 'concrete_pours', reason: 'אין יציקה עם התעודה הזאת' };
}

function sgpInboxSuggestRebarNote(ex, rows) {
  const orders = ex.orders || [], notes = (ex.notes || []).flatMap(sgpInboxNoteList);
  const hits = rows.filter(r => orders.includes(sgpOrderKeyFromName(r.plan_ref))
    || sgpInboxNoteList(r.delivery_note_number).some(n => notes.includes(n)));
  if (hits.length === 1) {
    const k = sgpOrderKeyFromName(hits[0].plan_ref);
    return sgpInboxStrong('rebar_deliveries', hits[0], 'strong', orders.includes(k) ? `הזמנה ${k}` : 'מספר התעודה רשום ברשומה הזאת');
  }
  if (hits.length > 1) return sgpInboxOptions('rebar_deliveries', hits, 'כמה רשומות עם אותה הזמנה');
  return { create: true, table: 'rebar_deliveries', reason: 'אין רשומה עם ההזמנה או התעודה' };
}

// Slab orders and slab delivery notes (2026-11-17). A slab record is one delivery, and its order
// number is per site ("1", "2" repeat on other sites), so the caller passes the file's site.
function sgpInboxSuggestSlabOrder(ex, rows) {
  const nos = (ex.orders || []).map(o => String(o.order_no ?? '').trim()).filter(Boolean);
  if (!nos.length) return null;
  const hits = rows.filter(r => nos.includes(String(r.order_number ?? '').trim()))
    .sort((a, b) => String(a.delivery_date || '').localeCompare(String(b.delivery_date || '')));
  if (hits.length === 1) return sgpInboxStrong('prestressed_slabs', hits[0], 'strong', `הזמנה ${nos[0]}`);
  if (hits.length > 1) return sgpInboxOptions('prestressed_slabs', hits, `${hits.length} רשומות (משלוחים) עם הזמנה ${nos.join(', ')}`);
  return { create: true, table: 'prestressed_slabs', reason: `אין רשומה עם הזמנה ${nos.join(', ')} באתר הזה` };
}

function sgpInboxSuggestSlabNote(ex, rows) {
  const notes = (ex.notes || []).flatMap(sgpInboxNoteList);
  const hits = notes.length ? rows.filter(r => sgpInboxNoteList(r.delivery_note_number).some(n => notes.includes(n))) : [];
  if (hits.length === 1) return sgpInboxStrong('prestressed_slabs', hits[0], 'strong', 'מספר התעודה רשום ברשומה הזאת');
  if (hits.length > 1) return sgpInboxOptions('prestressed_slabs', hits, 'מספר התעודה רשום בכמה רשומות');
  return { create: true, table: 'prestressed_slabs', reason: 'אין רשומה עם התעודה הזאת באתר הזה' };
}

// extracted: what the reader stored; candidates: { concrete_pours: [...], rebar_deliveries: [...],
// prestressed_slabs: [...] }; opts.siteId: the file's site, when known (slabs need it)
function sgpInboxSuggest(extracted, candidates, opts = {}) {
  if (!extracted) return null;
  const c = candidates || {};
  const slabs = (c.prestressed_slabs || []).filter(r => !opts.siteId || r.site_id === opts.siteId);
  if (extracted.kind === 'slab_order') return sgpInboxSuggestSlabOrder(extracted, slabs);
  if (extracted.kind === 'slab_note') return sgpInboxSuggestSlabNote(extracted, slabs);
  if (extracted.kind === 'concrete_lab') {
    const ref = extracted.pour_date || extracted.report_date;
    return sgpInboxSuggestLab(extracted, (c.concrete_pours || []).filter(p => sgpInboxNear(p.pour_date, ref)));
  }
  if (extracted.kind === 'concrete_note') {
    const ref = extracted.date || null;
    return sgpInboxSuggestConcreteNote(extracted, (c.concrete_pours || []).filter(p => sgpInboxNear(p.pour_date, ref)));
  }
  if (extracted.kind === 'rebar_note') {
    return sgpInboxSuggestRebarNote(extracted, (c.rebar_deliveries || []).filter(r => sgpInboxNear(r.delivery_date, extracted.date)));
  }
  return null;
}

// A lab report that is already attached somewhere: the same LA number AND the same edition.
// Isotop sends the same number again when later results come in, and that update should be
// attached, so the issue date decides; without one on either side, the results do.
// reports: [{ ex, table, recordId }] → { table, recordId } of the first copy, or null.
function sgpInboxSameReport(ex, reports) {
  const key = e => (e && e.kind === 'concrete_lab' && String(e.lab_no || '').trim().toUpperCase()) || '';
  const k = key(ex);
  if (!k) return null;
  const sameEdition = o => (ex.report_date && o.report_date)
    ? ex.report_date === o.report_date
    : sgpInboxStableJson(ex.avg_by_age) === sgpInboxStableJson(o.avg_by_age);
  const hit = (reports || []).find(r => key(r.ex) === k && sameEdition(r.ex));
  return hit ? { table: hit.table, recordId: hit.recordId } : null;
}

// the same value whatever the key order (jsonb gives keys back in its own order)
function sgpInboxStableJson(v) {
  if (Array.isArray(v)) return '[' + v.map(sgpInboxStableJson).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + sgpInboxStableJson(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
