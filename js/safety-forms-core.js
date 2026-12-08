// ===== טפסי בטיחות: the rules of a filled form, without a page (js/safety-forms-defs.js) ====================

// Israeli ID: up to 9 digits (leading zeros may be left out) with a check digit
function sfIdValid(s) {
  const raw = String(s == null ? '' : s).trim();
  if (!/^[\d\- ]+$/.test(raw)) return false;
  const d = raw.replace(/\D/g, '');
  if (!d || d.length > 9) return false;
  const p = d.padStart(9, '0');
  let sum = 0;
  for (let i = 0; i < 9; i++) { let n = Number(p[i]) * ((i % 2) + 1); if (n > 9) n -= 9; sum += n; }
  return sum % 10 === 0;
}

// dd/mm/yyyy of an ISO date (or timestamp): the calendar day as written, no time zone arithmetic
function sfDateText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// the sections in force: an optional one only when it was switched on (answers['on:key'])
function sfSections(def, answers) {
  const a = answers || {};
  return def.sections.filter(s => !s.optional || a['on:' + s.key]);
}

function sfActiveSigners(def, answers) {
  const on = new Set(sfSections(def, answers).map(s => s.key));
  return def.signers.filter(s => !s.section || on.has(s.section));
}

function sfSignerSlots(def, answers) {
  return sfActiveSigners(def, answers).map((s, i) => ({ role_key: s.role, role_label: s.label, position: i + 1, signer_name: sfSignerName(s, answers) }));
}

// who is expected to sign a slot, from the answers (nameFrom: the first filled key; "a+b" joins two)
function sfSignerName(signer, answers) {
  const a = answers || {};
  for (const k of signer.nameFrom || []) {
    const v = k.split('+').map(x => String(a[x] || '').trim()).filter(Boolean).join(' ');
    if (v) return v.slice(0, 80);
  }
  return null;
}

const sfFilled = v => (Array.isArray(v) ? v.length > 0 : String(v == null ? '' : v).trim() !== '');

// what is missing or wrong, in Hebrew: [{ key, label, message }]
function sfValidate(def, answers) {
  const a = answers || {}, out = [];
  // where a section asks about two people, the message says which one
  const add = (f, message) => out.push({ key: f.key, label: f.label, message: f.heading ? message.replace(f.label, `${f.label} (${f.heading})`) : message });
  for (const section of sfSections(def, a)) {
    // a further table row that was started must be complete
    const started = new Set(section.fields.filter(f => f.row && sfFilled(a[f.key])).map(f => f.row));
    for (const f of section.fields) {
      if (f.type === 'computed') continue;
      const v = a[f.key];
      if (!sfFilled(v)) {
        if (f.required || (f.row && started.has(f.row))) add(f, `חסר: ${f.label}`);
        continue;
      }
      if (f.type === 'choice') continue;
      const s = String(v).trim();
      if (f.type === 'id' && !sfIdValid(s)) add(f, `מספר זהות לא תקין: ${f.label}`);
      else if (f.type === 'company_id' && !/^\d{9}$/.test(s.replace(/[\- ]/g, ''))) add(f, `${f.label}: צריך 9 ספרות`);
      else if (f.type === 'phone' && !(/^[\d\-+ ()]{9,16}$/.test(s) && s.replace(/\D/g, '').length >= 9)) add(f, `${f.label}: מספר טלפון לא תקין`);
      else if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) add(f, `${f.label}: כתובת דוא״ל לא תקינה`);
      else if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) add(f, `${f.label}: תאריך לא תקין`);
      else if (f.type === 'number' && !/^\d+$/.test(s)) add(f, `${f.label}: מספר בלבד`);
      if (s.length > (f.max || 120)) add(f, `${f.label}: ארוך מדי לשורה בטופס (עד ${f.max || 120} תווים)`);
    }
  }
  return out;
}

function sfSourceValue(source, ctx) {
  const c = ctx || {};
  if (source === 'today') return c.today || '';
  if (source === 'me.name') return (c.me && c.me.full_name) || '';
  const [kind, key, sub] = source.split('.');
  if (kind === 'org') return (c.org && c.org[key]) || '';
  if (kind === 'site') return (c.site && c.site[key]) || '';
  if (kind === 'member' && key === 'work_manager') {
    const m = (c.members || []).find(x => x.job_title === 'מנהל עבודה');
    return m ? ((sub === 'name' ? m.full_name : m.phone) || '') : '';
  }
  return '';
}

// The answers a new form starts with. What is already typed stays; then what an earlier form of the site said (shared
// details only, never a date); then what the system knows (company, site, team).
function sfPrefill(def, ctx) {
  const out = { ...((ctx && ctx.answers) || {}) };
  for (const s of def.sections) {
    for (const f of s.fields) {
      if (f.type === 'computed' || f.type === 'choice' || sfFilled(out[f.key])) continue;
      let v = '';
      if (f.type !== 'date' && SF_SHARED_KEYS.includes(f.key)) {
        const prev = ((ctx && ctx.previous) || []).find(p => p && sfFilled(p[f.key]));
        if (prev) v = prev[f.key];
      }
      if (!sfFilled(v) && f.source) v = sfSourceValue(f.source, ctx);
      if (sfFilled(v)) out[f.key] = v;
    }
  }
  return out;
}

// the text a field puts on the page
function sfFieldText(field, answers) {
  const a = answers || {};
  if (field.type === 'computed') return (field.of || []).map(k => String(a[k] || '').trim()).filter(Boolean).join(' ');
  const v = a[field.key];
  if (!sfFilled(v)) return '';
  if (field.type === 'date') return sfDateText(v);
  return String(v).trim();
}

// What is drawn on the pages: [{ p, kind: 'text'|'circle'|'image', box, text?, long?, src?, key? }]
// signers: the saved slots [{ role_key, signature, signed_at }]; stamp: a picture for the builder's stamp place, or ''
function sfDrawPlan(def, answers, signers, stamp = '') {
  const a = answers || {}, plan = [];
  for (const s of sfSections(def, a)) {
    for (const f of s.fields) {
      if (f.type === 'choice') {
        const picked = Array.isArray(a[f.key]) ? a[f.key] : [];
        for (const o of f.options) if (picked.includes(o.value)) plan.push({ p: o.circle.p, kind: 'circle', box: o.circle, key: f.key });
        continue;
      }
      const text = sfFieldText(f, a);
      if (!text) continue;
      if (f.type === 'long' && f.at.length > 1) plan.push({ p: f.at[0].p, kind: 'text', box: f.at[0], boxes: f.at, text, long: true, key: f.key });
      else for (const box of f.at) plan.push({ p: box.p, kind: 'text', box, text, key: f.key });
    }
  }
  const on = new Set(sfSections(def, a).map(s => s.key));
  const inForce = list => (list || []).filter(b => !b.section || on.has(b.section));
  for (const role of sfActiveSigners(def, a)) {
    const slot = (signers || []).find(x => x.role_key === role.role && x.signature);
    if (!slot) continue;
    for (const box of inForce(role.sig)) plan.push({ p: box.p, kind: 'image', box, src: slot.signature, key: role.role });
    for (const box of inForce(role.date)) plan.push({ p: box.p, kind: 'text', box, text: sfDateText(slot.signed_local || slot.signed_at), key: role.role + ':date' });
  }
  if (stamp) {
    for (const role of sfActiveSigners(def, a)) for (const box of inForce(role.stamp)) plan.push({ p: box.p, kind: 'image', box, src: stamp, key: 'stamp' });
  }
  return plan;
}

// Fit a text into a box of maxW x maxH: the largest size from `size` down to `min` at which it fits on one line, else on as
// many lines as the height takes; what still does not fit ends with "…". measure(text, size) -> width.
function sfFitText(text, maxW, maxH, size, measure, min = 6) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const wrap = s => {
    const lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (measure(t, s) <= maxW) { line = t; continue; }
      if (line) lines.push(line);
      line = w;
      // a single word wider than the box is cut into pieces
      while (measure(line, s) > maxW && line.length > 1) {
        let i = line.length - 1;
        while (i > 1 && measure(line.slice(0, i), s) > maxW) i--;
        lines.push(line.slice(0, i));
        line = line.slice(i);
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  for (let s = size; s >= min; s -= 0.5) {
    if (measure(text, s) <= maxW && s <= maxH) return { size: s, lines: [String(text)] };
  }
  for (let s = size; s >= min; s -= 0.5) {
    const lines = wrap(s);
    if (lines.length * s * 1.15 <= maxH) return { size: s, lines };
  }
  const lines = wrap(min).slice(0, Math.max(1, Math.floor(maxH / (min * 1.15))));
  let last = lines[lines.length - 1];
  while (last.length > 1 && measure(last + '…', min) > maxW) last = last.slice(0, -1);
  lines[lines.length - 1] = last + '…';
  return { size: min, lines };
}

// A long answer over several one-line boxes (widths in the order they are read): the largest size at which it all fits.
function sfFitAcross(text, widths, maxH, size, measure, min = 6) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const flow = s => {
    const lines = widths.map(() => '');
    let i = 0;
    for (const w of words) {
      while (i < widths.length) {
        const t = lines[i] ? lines[i] + ' ' + w : w;
        if (measure(t, s) <= widths[i]) { lines[i] = t; break; }
        i++;
      }
      if (i >= widths.length) return null;
    }
    return lines;
  };
  for (let s = Math.min(size, maxH); s >= min; s -= 0.5) {
    const lines = flow(s);
    if (lines) return { size: s, lines };
  }
  const all = sfFitText(text, widths[0], maxH, min, measure, min);
  return { size: all.size, lines: widths.map((_, i) => all.lines[i] || '') };
}

// the saved signer list against what the form needs now: a slot that is still needed is kept (so is its link)
function sfSignerChanges(existing, slots) {
  const want = new Map((slots || []).map(s => [s.role_key, s]));
  // another name in an unsigned place gets a new row, so the link the earlier person has stops working
  const gone = s => !want.has(s.role_key) || (!s.signed_at && !!s.signer_name && want.get(s.role_key).signer_name !== s.signer_name);
  const remove = (existing || []).filter(gone);
  const stays = new Set((existing || []).filter(s => !gone(s)).map(s => s.role_key));
  return { add: (slots || []).filter(s => !stays.has(s.role_key)), remove };
}

function sfProgress(signers) {
  const list = signers || [];
  return { done: list.filter(s => s.signed_at).length, total: list.length };
}

function sfStatusText(form, signers) {
  if (form.status === 'signed') return 'נחתם';
  if (form.status === 'waiting') { const p = sfProgress(signers); return `ממתין לחתימה · ${p.done} מתוך ${p.total}`; }
  return 'טיוטה';
}

// the personal signing link: sign-form.html next to the page that makes it
function sfSignLink(pageHref, token) {
  return new URL('sign-form.html?t=' + token, pageHref).href;
}
