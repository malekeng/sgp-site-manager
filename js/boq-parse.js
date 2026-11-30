// BOQ lines read from a scanned document (quantity.html, "ייבוא מסמך"). 2026-11-30 (Codex DOCS-06/07):
// the unit is kept and chooses the calculation type, numbers with a thousands comma are read as such, and a
// number that could be read two ways is flagged for the person instead of being converted silently.

// unit written in the document -> the calculation type of quantity.html, the unit it is counted in, and the factor
const BOQ_UNITS = [
  { re: /^מ["']?ק$/, calc_type: 'volume', unit: 'מ"ק', factor: 1 },
  { re: /^מ["']?ר$/, calc_type: 'area', unit: 'מ"ר', factor: 1 },
  { re: /^יח['"]?$/, calc_type: 'count', unit: 'יח\'', factor: 1 },
  { re: /^ק["']?ג$/, calc_type: 'weight', unit: 'ק"ג', factor: 1 },
  { re: /^מטר$/, calc_type: 'linear', unit: 'מ\'', factor: 1 },
  { re: /^טון$/, calc_type: 'weight', unit: 'ק"ג', factor: 1000 },
];

// "1,500" -> 1500 (flagged: could be 1.5), "12,5" -> 12.5, "1,234,567" -> 1234567, "1,500.25" -> 1500.25,
// "2.5" -> 2.5, "1.500" -> 1.5 (flagged: could be 1500)
function boqNumber(raw) {
  const s = String(raw).trim();
  let value, ambiguous = false;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    value = parseFloat(s.replace(/,/g, ''));
    ambiguous = /^\d{1,3},\d{3}$/.test(s);
  } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) && (s.match(/\./g) || []).length > 1) {
    value = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  } else {
    value = parseFloat(s.replace(',', '.'));
    ambiguous = /^\d{1,3}\.\d{3}$/.test(s);
  }
  return { value, ambiguous };
}

// Heuristic: a BOQ line typically ends with a quantity number and a unit. Everything before the number is the
// item description. A line whose unit is not one of the known ones gets calc_type '' (the page asks which).
function parseBoqLines(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    const match = line.match(/^(.{3,}?)[\s.:\-]*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(מ["']?ק|מ["']?ר|יח['"]?|ק["']?ג|מטר|טון)?$/);
    if (!match) continue;
    const desc = match[1].trim();
    const num = boqNumber(match[2]);
    const u = match[3] ? BOQ_UNITS.find(x => x.re.test(match[3])) : null;
    const qty = Math.round(num.value * (u ? u.factor : 1) * 1e6) / 1e6;
    if (desc.length >= 3 && !isNaN(qty) && qty > 0) {
      const row = { description: desc, qty, unit: u ? u.unit : '', calc_type: u ? u.calc_type : '' };
      if (num.ambiguous) row.note = 'נקרא כ-' + num.value + ' — בדקו אם זה נכון';
      rows.push(row);
    }
  }
  return rows;
}
