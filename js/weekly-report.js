// ===== Weekly quality report (דוח איכות שבועי) ==========================================
// What the QC specification asks the contractor to report every week (4.6.2): the work done,
// tests and their results, non-conformances, instructions — built from what is already in
// the system, including what the attached documents say (js/doc-insights.js). Nothing to fill in.
// Needs js/page-helpers.js (sgpFetchAll, sgpWithSiteColumn) and js/policies.js (tadokLocalIso).
//
// 2026-12-01 (Codex pages2 inspection): every table is read page by page (more than 1,000 rows are all in), a query that
// fails stops the report (no empty section standing for "nothing happened"), "today" is the viewer's calendar day,
// lab results are picked by the date of the lab report (a 28-day result of a pour made four weeks ago is this week's
// result), the deliveries section says what was ordered and whether it was supplied, and several sites show a site column.

async function sgpWeeklyQualityReport({ siteIds, siteNames, siteNameOf, from, to }) {
  const inRange = (q, field) => q.gte(field, from).lte(field, to);
  const today = tadokLocalIso(new Date());
  const inWeek = d => !!d && d >= from && d <= to;
  const sections = [];

  // every row of a query, or the report stops: an empty section must never stand for a failed read
  async function rows(what, makeQuery) {
    const { data, error } = await sgpFetchAll(makeQuery);
    if (error) throw new Error(`נכשלה טעינת ${what}: ${error.message}`);
    return data;
  }

  // records of the materials tables, with their documents, for the document findings
  // (dateField null: every record of the sites, e.g. the older pours whose lab results arrive now)
  async function withDocs(table, dateField) {
    const [recs, docs] = await Promise.all([
      rows(table, () => {
        const q = sb.from(table).select('*').in('site_id', siteIds);
        return dateField ? inRange(q, dateField).order(dateField, { ascending: true }) : q;
      }),
      rows(`מסמכי ${table}`, () => sb.from('documents').select('id, linked_record_id, doc_type, file_name, file_path, extracted').in('site_id', siteIds).eq('linked_table', table)),
    ]);
    const byRec = {};
    docs.forEach(d => { (byRec[d.linked_record_id] ||= []).push(d); });
    return recs.map(r => ({ r, ins: byRec[r.id] ? sgpInsights(table, r, byRec[r.id]) : null }));
  }
  const LEVEL = { bad: 'לא תקין', warn: 'לבדיקה', ok: 'תקין', info: '—' };

  // 1. the week's pours, with what their delivery notes and lab reports say
  const everyPour = await withDocs('concrete_pours', null);
  const pours = everyPour.filter(({ r }) => inWeek(r.pour_date));
  sections.push({
    title: 'יציקות בטון בשבוע', ico: 'concrete',
    columns: [
      { key: 'pour_date', label: 'תאריך', type: 'date' }, { key: 'location', label: 'מיקום', type: 'text' },
      { key: 'element', label: 'אלמנט', type: 'text' }, { key: 'concrete_grade', label: 'סוג', type: 'text' },
      { key: 'volume_m3', label: 'מ"ק', type: 'number', total: true }, { key: 'trucks', label: 'משאיות בתעודות', type: 'text' },
      { key: 'result', label: 'מהמסמכים', type: 'text' },
    ],
    rows: pours.map(({ r, ins }) => ({
      ...r,
      trucks: ins && ins.facts.trucks && ins.facts.trucks.length ? String(ins.facts.trucks.length) : '—',
      result: ins && ins.level ? LEVEL[ins.level] : (ins && ins.pending.length ? 'טרם נקרא' : '—'),
    })),
  });

  // 2. findings from the documents (every materials record with something to check). A 28-day result that is
  // overdue is a finding of every week until it arrives, whatever the age of the pour.
  const findings = [];
  const add = (label, ins, site, only) => ins && ins.checks.filter(c => (c.level === 'bad' || c.level === 'warn') && (!only || only.test(c.text)))
    .forEach(c => findings.push({ site_id: site, what: label, result: LEVEL[c.level], text: c.text }));
  pours.forEach(({ r, ins }) => add(`יציקה ${r.element || ''} ${fmtDate(r.pour_date)}`, ins, r.site_id));
  everyPour.filter(({ r }) => !inWeek(r.pour_date))
    .forEach(({ r, ins }) => add(`יציקה ${r.element || ''} ${fmtDate(r.pour_date)}`, ins, r.site_id, /^תוצאת 28 יום הייתה צפויה/));
  (await withDocs('rebar_deliveries', 'order_date')).forEach(({ r, ins }) => add(`ברזל ${r.supplier || ''} ${fmtDate(r.order_date)}`, ins, r.site_id));
  (await withDocs('prestressed_slabs', 'order_date')).forEach(({ r, ins }) => add(`לוח"דים הזמנה ${r.order_number || ''}`, ins, r.site_id));
  sections.push({
    title: 'ממצאים מהמסמכים המצורפים', ico: 'documents',
    columns: [{ key: 'what', label: 'רשומה', type: 'text' }, { key: 'result', label: 'רמה', type: 'text' }, { key: 'text', label: 'ממצא', type: 'text' }],
    rows: findings,
  });

  // 3. lab results that arrived this week (by the date printed on the lab report; a report that prints none belongs to the
  // week of its pour), whatever the age of the pour
  const labRows = [];
  everyPour.forEach(({ r, ins }) => {
    if (!ins) return;
    (ins.facts.labs || []).forEach(l => {
      if (!inWeek(l.report_date || r.pour_date)) return;
      const age = l.ages && l.ages.length ? Math.max(...l.ages) : null;
      const avg = l.averages && l.averages.length ? l.averages[l.averages.length - 1] : null;
      const c = l.criteria;
      const cubes = (l.samples || []).map(s => (s.mpa || [])[0]).filter(v => v != null);
      const low = cubes.length ? Math.min(...cubes) : null;
      labRows.push({
        site_id: r.site_id, pour_date: r.pour_date, element: r.element, lab: l.lab_no || '', age: age ? `${age} יום` : '—', avg,
        rule: c ? `≥ ${c.avg_min} / ${c.single_min}` : '—',
        result: c && age === c.age && avg != null && low != null ? (avg >= c.avg_min && low >= c.single_min ? 'עומד' : 'לא עומד') : 'ממתין',
      });
    });
  });
  sections.push({
    title: 'תוצאות מעבדה', ico: 'quality',
    columns: [
      { key: 'pour_date', label: 'יציקה', type: 'date' }, { key: 'element', label: 'אלמנט', type: 'text' }, { key: 'lab', label: 'דוח', type: 'text' },
      { key: 'age', label: 'גיל', type: 'text' }, { key: 'avg', label: 'ממוצע מגפ"ס', type: 'number' }, { key: 'rule', label: 'דרישה (ממוצע/בודדת)', type: 'text' },
      { key: 'result', label: 'תוצאה', type: 'text' },
    ],
    rows: labRows,
  });

  // 4. quality control of the week
  const qc = await rows('בקרת איכות', () => inRange(sb.from('quality_controls').select('*').in('site_id', siteIds), 'control_date').order('control_date'));
  sections.push({
    title: 'בקרת איכות', ico: 'quality',
    columns: [
      { key: 'control_date', label: 'תאריך', type: 'date' }, { key: 'stage_label', label: 'סוג', type: 'text' },
      { key: 'subject', label: 'נושא', type: 'text' }, { key: 'list', label: 'רשימת בדיקה', type: 'text' },
      { key: 'result', label: 'תוצאה', type: 'text' }, { key: 'approved_by', label: 'נקודת עצירה אושרה ע״י', type: 'text' },
    ],
    rows: qc.map(q => {
      const l = q.checklist || [];
      return { ...q, stage_label: q.stage === 'preliminary' ? 'מוקדמת' : 'שוטפת',
        list: l.length ? `${l.filter(c => c.status).length}/${l.length}${l.some(c => c.status === 'fail') ? ` · ${l.filter(c => c.status === 'fail').length} לא תקין` : ''}` : '—' };
    }),
  });

  // 5. failed checks (non-conformances): found this week, and every one not fixed yet
  const defects = await rows('ליקויי בקרת איכות', () => sb.from('quality_controls').select('*').in('site_id', siteIds).eq('result', 'לא תקין').order('control_date'));
  sections.push({
    title: 'ליקויים מבקרת איכות — שנמצאו השבוע ופתוחים', ico: 'quality',
    columns: [
      { key: 'control_date', label: 'נמצא', type: 'date' }, { key: 'subject', label: 'נושא', type: 'text' },
      { key: 'severity', label: 'חומרה', type: 'text' }, { key: 'planned_close_date', label: 'תיקון עד', type: 'date' },
      { key: 'status', label: 'סטטוס', type: 'text' }, { key: 'corrective_action', label: 'פעולה מתקנת', type: 'text' },
    ],
    rows: defects.filter(q => !q.closed_date || (q.control_date >= from && q.control_date <= to)).map(q => ({
      ...q, severity: q.severity ? String(q.severity) : '—',
      status: q.closed_date ? 'נסגר' : (q.planned_close_date && q.planned_close_date < today ? 'באיחור' : 'פתוח'),
    })),
  });

  // 5b. extra work (חריגים): what was submitted or decided this week, and what is waiting
  const xw = await rows('חריגים', () => sb.from('exceptions').select('*').in('site_id', siteIds).order('exception_date'));
  sections.push({
    title: 'חריגים — עבודות נוספות', ico: 'exceptions',
    columns: [
      { key: 'exception_date', label: 'תאריך', type: 'date' }, { key: 'direction', label: 'כיוון', type: 'text' },
      { key: 'party_name', label: 'מול', type: 'text' }, { key: 'description', label: 'העבודה', type: 'text' },
      { key: 'claimed_amount', label: 'נדרש ₪', type: 'number', total: true }, { key: 'approved_amount', label: 'אושר ₪', type: 'number', total: true },
      { key: 'status', label: 'סטטוס', type: 'text' },
    ],
    rows: xw.filter(x => ['הוגש', 'בבדיקה'].includes(x.status)
      || (x.submitted_date >= from && x.submitted_date <= to) || (x.decision_date >= from && x.decision_date <= to)),
  });

  // 6. deliveries of the week. A row of the rebar tracking sheet is an ORDER with a date and a weight: the weight is what was
  // ordered, so the report says so and shows whether it was supplied ("סופק": כן / חלקית / לא).
  const [rebar, slabs] = await Promise.all([
    rows('אספקות ברזל', () => inRange(sb.from('rebar_deliveries').select('*').in('site_id', siteIds), 'delivery_date').order('delivery_date')),
    rows('אספקות לוח"דים', () => inRange(sb.from('prestressed_slabs').select('*').in('site_id', siteIds), 'delivery_date').order('delivery_date')),
  ]);
  sections.push({
    title: 'אספקות בשבוע', ico: 'rebar',
    columns: [
      { key: 'delivery_date', label: 'תאריך', type: 'date' }, { key: 'kind', label: 'חומר', type: 'text' },
      { key: 'supplier', label: 'ספק', type: 'text' }, { key: 'qty', label: 'כמות שהוזמנה', type: 'text' },
      { key: 'supply_status', label: 'סופק', type: 'text' },
      { key: 'delivery_note_number', label: 'תעודות', type: 'text' },
    ],
    rows: [
      ...rebar.map(r => ({ ...r, kind: 'ברזל', qty: r.weight_kg != null ? `${fmtNum(r.weight_kg, 0)} ק"ג` : '—', supply_status: r.supply_status || '—' })),
      ...slabs.map(r => ({ ...r, kind: 'לוח"דים', qty: r.quantity_m2 != null ? fmtNum(r.quantity_m2, 2) : '—', supply_status: r.installed_date ? 'הותקן' : '—' })),
    ],
  });

  // 7. action items from the meetings that are still open
  const tasks = await rows('משימות', () => sb.from('tasks').select('*').in('site_id', siteIds).not('meeting_id', 'is', null).neq('status', 'done').order('due_date'));
  sections.push({
    title: 'משימות פתוחות מישיבות', ico: 'tasks',
    columns: [{ key: 'title', label: 'משימה', type: 'text' }, { key: 'due_date', label: 'עד', type: 'date' }, { key: 'status_label', label: 'סטטוס', type: 'text' }],
    rows: tasks.map(t => ({ ...t, status_label: t.due_date && t.due_date < today ? 'באיחור' : ({ todo: 'לביצוע', in_progress: 'בתהליך' }[t.status] || t.status) })),
  });

  // several sites in one file: every row says which site it is from
  const nameOf = siteNameOf || (() => '—');
  const final = sections.map(s => ({ ...s, ...sgpWithSiteColumn(s.columns, s.rows, siteIds, nameOf) }));

  await sgpExportFullSystem({
    sections: final, siteNames, periodText: `${fmtDate(from)} — ${fmtDate(to)}`,
    fileTitle: 'דוח איכות שבועי',
  });
}
