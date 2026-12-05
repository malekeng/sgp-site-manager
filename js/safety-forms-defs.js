// ===== טפסי בטיחות: the library and the guided forms (2026-12-05) ==========================================
// Spec: docs/superpowers/specs/2026-12-05-safety-forms-design.md
// ידני = the original file as it is. מילוי מכוון = the answers drawn onto that same page: every field below says where on
// the page its text goes (boxes in page fractions from the top left, measured from the files of the research pack).
// Template files: the private bucket "safety-templates", folder SF_VERSION, served by the Edge Function safety-library.

const SF_VERSION = '2026-12-03';

const SF_OLD = 'ישן — לעדכון', SF_EXAMPLE = 'דוגמה בלבד';
const sfLib = (key, zipName, title, group, badge = '') => ({ key, zipName, title, group, badge });
const SF_LIBRARY = [
  // filled guided or by hand
  sfLib('start_notice.pdf', 'construction_start_declaration.pdf', 'הודעה על התחלת עבודות בנייה ומינוי בעלי תפקידים', 'fill'),
  sfLib('temp_foreman.pdf', 'temporary_foreman_14days.pdf', 'מינוי מנהל עבודה מחליף עד 14 ימים', 'fill'),
  sfLib('role_change.pdf', 'role_replacement_declaration.pdf', 'הודעה על החלפת בעלי תפקידים', 'fill'),
  sfLib('completion.pdf', 'construction_completion_declaration.pdf', 'הודעה על סיום פעולות בנייה', 'fill'),
  sfLib('lift_operator.pdf', '18G.pdf', 'טופס 18(ג) — מינוי מפעיל מכונת הרמה', 'fill'),
  sfLib('pro_declaration.pdf', 'professional_declaration_official_extract.pdf', 'הצהרת בעל מקצוע מתאים (עריכת הדרכה)', 'fill'),
  // download, print and fill by hand
  sfLib('committee_notice.docx', 'committee_notice.docx', 'הודעה על הקמת ועדת בטיחות', 'manual'),
  sfLib('committee_minutes.pdf', 'committee_minutes.pdf', 'פרוטוקול ועדת בטיחות', 'manual'),
  sfLib('qualified_person.doc', 'qualified_person.doc', 'כתב מינוי לאדם כשיר', 'manual'),
  sfLib('rope_access.doc', 'rope_access_notice.doc', 'הודעה מוקדמת על ביצוע עבודת גלישה', 'manual'),
  sfLib('bl250.pdf', 'BL250.pdf', 'ביטוח לאומי בל/250', 'manual'),
  sfLib('bl211.pdf', 'BL211.pdf', 'ביטוח לאומי בל/211 — תביעה לדמי פגיעה', 'manual'),
  sfLib('bl283.pdf', 'BL283.pdf', 'ביטוח לאומי בל/283 — עצמאי', 'manual'),
  sfLib('bl284.pdf', 'BL284.pdf', 'ביטוח לאומי בל/284 — הצהרת מעסיק', 'manual'),
  sfLib('accident_report.xlsx', 'accident_report_legacy.xlsx', 'דיווח על תאונת עבודה', 'manual', SF_OLD),
  sfLib('training_register.pdf', 'training_register.pdf', 'פנקס הדרכות בטיחות', 'manual', SF_OLD),
  sfLib('height_example.pdf', 'height_training_example.pdf', 'אישור הדרכת עבודה בגובה', 'manual', SF_EXAMPLE),
  // reading material
  sfLib('guide_18g.pdf', '18G_guide.pdf', 'מדריך למינוי מפעיל מכונת הרמה', 'reference'),
  sfLib('training_amendment_2026.pdf', 'professional_training_amendment_2026.pdf', 'תיקון תקנות הדרכת עובדים 2026', 'reference'),
  sfLib('construction_amendment_2025.pdf', 'construction_amendment_2025.pdf', 'תקנות בטיחות בעבודות בנייה — תיקון 2025', 'reference'),
  sfLib('roles_guide_2026.pdf', 'roles_guide_2026.pdf', 'מדריך אחריות בעלי תפקידים 2026', 'reference'),
  sfLib('worker_info_2022.pdf', 'worker_information_2022.pdf', 'חוברת מידע לעובד 2022', 'reference', SF_OLD),
  sfLib('self_audit_2009.pdf', 'self_audit_2009.pdf', 'מבדק עצמי לאתר בנייה — מדריך 2009', 'reference', SF_OLD),
  sfLib('lifting_machine_example.pdf', 'lifting_machine_report_example.pdf', 'תסקיר בדיקה למכונת הרמה', 'reference', SF_EXAMPLE),
  sfLib('lifting_accessories_example.pdf', 'lifting_accessories_report_example.pdf', 'תסקיר בדיקת אביזרי הרמה', 'reference', SF_EXAMPLE),
];

// ---- building blocks of the definitions ----
// a box on page p, from (x0,y0) to (x1,y1) in page fractions
const sfB = (p, x0, y0, x1, y1) => ({ p, x: x0, y: y0, w: Math.round((x1 - x0) * 1e4) / 1e4, h: Math.round((y1 - y0) * 1e4) / 1e4 });
// a field: type text | date | id | company_id | phone | email | number | long | choice | computed
const sfF = (key, label, type, at, more = {}) => ({ key, label, type, at: Array.isArray(at) ? at : [at], required: true, ...more });
const sfSec = (key, title, fields, more = {}) => ({ key, title, fields, ...more });

const SF_DISTRICT = box => sfSec('head', 'למי ההודעה', [sfF('district', 'מפקח עבודה אזורי — מחוז', 'text', box, { max: 18 })]);

// the client / the builder, as the three ministry notices ask for them
function sfPartyFields(prefix, boxes, srcOrg) {
  const src = k => (srcOrg ? { source: 'org.' + k } : {});
  const defs = {
    name: sfF(prefix + '_name', 'שם רשמי', 'text', boxes.name, { max: 60, ...src('name') }),
    company_id: sfF(prefix + '_company_id', 'ח.פ. החברה / ת.ז. (9 ספרות)', 'company_id', boxes.company_id, src('tax_id')),
    contact: sfF(prefix + '_contact', 'שם איש קשר מטעם המזמין', 'text', boxes.contact || [], { max: 30 }),
    license: sfF(prefix + '_license', 'מס׳ הרישוי של קבלן רשום בפנקס הקבלנים', 'text', boxes.license || [], { max: 20 }),
    address: sfF(prefix + '_address', 'מען למכתבים', 'text', boxes.address, { max: 60, ...src('address') }),
    email: sfF(prefix + '_email', 'דואר אלקטרוני', 'email', boxes.email || [], { max: 50, ...src('email') }),
    phone: sfF(prefix + '_phone', 'מס׳ טלפון', 'phone', boxes.phone || [], src('phone')),
  };
  return Object.keys(defs).filter(k => boxes[k]).map(k => defs[k]);
}

// a role holder of the appointment tables (site manager, work manager, safety controller)
function sfPersonFields(prefix, boxes) {
  const defs = {
    name: sfF(prefix + '_name', 'שם מלא', 'text', boxes.name, { max: 32, ...(boxes.nameSource ? { source: boxes.nameSource } : {}) }),
    date: sfF(prefix + '_date', 'תאריך המינוי', 'date', boxes.date || [], { source: 'today' }),
    end: sfF(prefix + '_end', 'תאריך סיום המינוי', 'date', boxes.end || [], { source: 'today' }),
    id: sfF(prefix + '_id', 'מס׳ הזיהוי (9 ספרות)', 'id', boxes.id),
    email: sfF(prefix + '_email', 'דואר אלקטרוני', 'email', boxes.email || [], { max: 50 }),
    phone: sfF(prefix + '_phone', 'טלפון נייד', 'phone', boxes.phone || [], boxes.phoneSource ? { source: boxes.phoneSource } : {}),
    registry: sfF(prefix + '_registry', 'מספר במרשם', 'text', boxes.registry || [], { max: 18 }),
    education: sfF(prefix + '_education', 'השכלה', 'text', boxes.education || [], { max: 22 }),
  };
  return Object.keys(defs).filter(k => boxes[k]).map(k => defs[k]);
}

function sfPlaceFields(b) {
  const f = [
    sfF('project_name', 'שם הפרויקט', 'text', b.project_name, { max: 50, source: 'site.name' }),
    sfF('city', 'ישוב', 'text', b.city, { max: 24 }),
    sfF('street', 'רחוב ומספר', 'text', b.street, { max: 34, source: 'site.location' }),
  ];
  if (b.neighborhood) f.push(sfF('neighborhood', 'שכונה', 'text', b.neighborhood, { max: 30, required: false }));
  f.push(sfF('gush', 'גוש', 'text', b.gush, { max: 24 }), sfF('helka', 'חלקה', 'text', b.helka, { max: 24 }));
  return f;
}

// the questions of one person (or party) where a section asks about two: shown under a heading of their own
const sfGroup = (heading, fields) => fields.map(f => ({ ...f, heading }));

// ---- the six guided forms ----
const SF_FORMS = {};

SF_FORMS.start_notice = {
  key: 'start_notice', file: 'start_notice.pdf', pages: 2, title: 'הודעה על התחלת עבודות בנייה ומינוי בעלי תפקידים',
  sections: [
    SF_DISTRICT(sfB(1, 0.549, 0.043, 0.668, 0.061)),
    sfSec('client', 'מזמין העבודה', sfPartyFields('client', {
      name: sfB(1, 0.490, 0.204, 0.912, 0.236), company_id: sfB(1, 0.264, 0.214, 0.485, 0.236), contact: sfB(1, 0.062, 0.204, 0.259, 0.236),
      address: sfB(1, 0.621, 0.251, 0.912, 0.274), email: sfB(1, 0.264, 0.251, 0.616, 0.274), phone: sfB(1, 0.062, 0.251, 0.259, 0.274) })),
    sfSec('builder', 'מבצע הבנייה', sfPartyFields('builder', {
      name: sfB(1, 0.467, 0.323, 0.913, 0.354), company_id: sfB(1, 0.229, 0.332, 0.461, 0.354), license: sfB(1, 0.062, 0.335, 0.224, 0.354),
      address: sfB(1, 0.622, 0.370, 0.913, 0.392), email: sfB(1, 0.229, 0.370, 0.616, 0.392), phone: sfB(1, 0.062, 0.370, 0.224, 0.392) }, true)),
    sfSec('site', 'האתר', sfPlaceFields({
      project_name: sfB(1, 0.491, 0.441, 0.913, 0.473), city: sfB(1, 0.336, 0.441, 0.485, 0.473), street: sfB(1, 0.062, 0.441, 0.330, 0.473),
      neighborhood: sfB(1, 0.601, 0.488, 0.913, 0.510), gush: sfB(1, 0.336, 0.488, 0.595, 0.510), helka: sfB(1, 0.062, 0.488, 0.330, 0.510) })),
    sfSec('works', 'מאפייני העבודות', [
      sfF('work_types', 'מאפייני עבודות הבנייה (נא לסמן)', 'choice', [], { options: [
        { value: 'renovation', label: 'עבודות שיפוץ', circle: sfB(1, 0.812, 0.525, 0.911, 0.540) },
        { value: 'infra', label: 'תשתיות', circle: sfB(1, 0.739, 0.525, 0.803, 0.540) },
        { value: 'development', label: 'פיתוח', circle: sfB(1, 0.682, 0.525, 0.732, 0.540) },
        { value: 'engineering', label: 'בנייה הנדסית', circle: sfB(1, 0.572, 0.525, 0.676, 0.540) },
        { value: 'demolition', label: 'הריסה', circle: sfB(1, 0.508, 0.525, 0.564, 0.540) },
        { value: 'residential', label: 'מגורים', circle: sfB(1, 0.445, 0.525, 0.501, 0.540) },
        { value: 'industry', label: 'תעשייה', circle: sfB(1, 0.374, 0.525, 0.438, 0.540) },
        { value: 'public', label: 'ציבורי', circle: sfB(1, 0.316, 0.525, 0.368, 0.540) },
        { value: 'mixed', label: 'משולב', circle: sfB(1, 0.254, 0.525, 0.308, 0.540) },
        { value: 'exempt', label: 'עבודות פטורות (תקנה 2(ז)) או בנייה עצמית', circle: sfB(1, 0.388, 0.540, 0.905, 0.554) },
      ] }),
      sfF('buildings', 'מספר בניינים להקמה', 'text', sfB(1, 0.601, 0.567, 0.913, 0.589), { max: 24 }),
      sfF('height', 'גובה מבנה סופי (מ׳)', 'text', sfB(1, 0.336, 0.567, 0.595, 0.589), { max: 20 }),
      sfF('area', 'סך הכול שטח בנוי (מ״ר)', 'text', sfB(1, 0.062, 0.567, 0.330, 0.589), { max: 24 }),
      sfF('depth', 'עומק חפירה מרבי (מ׳)', 'text', sfB(1, 0.601, 0.605, 0.913, 0.627), { max: 24 }),
      sfF('cranes', 'מספר צפוי של עגורני צריח', 'text', sfB(1, 0.336, 0.605, 0.595, 0.627), { max: 20 }),
      sfF('months', 'זמן משוער לסיום העבודות (חודשים)', 'text', sfB(1, 0.062, 0.605, 0.330, 0.627), { max: 24 }),
      sfF('engines', 'סוג המנועים שייעשה בהם שימוש', 'text', sfB(1, 0.336, 0.644, 0.913, 0.665), { max: 60 }),
      sfF('max_workers', 'מספר מרבי של עובדים (כולל קבלני משנה)', 'text', sfB(1, 0.062, 0.6545, 0.330, 0.6668), { max: 20 }),
    ]),
    sfSec('wm', 'מנהל העבודה', sfPersonFields('wm', {
      name: sfB(2, 0.454, 0.223, 0.806, 0.244), nameSource: 'member.work_manager.name', date: sfB(2, 0.252, 0.223, 0.448, 0.244),
      id: sfB(2, 0.062, 0.223, 0.246, 0.244), email: sfB(2, 0.252, 0.259, 0.806, 0.280), phone: sfB(2, 0.252, 0.295, 0.448, 0.316),
      phoneSource: 'member.work_manager.phone', registry: sfB(2, 0.062, 0.305, 0.246, 0.317) })),
    sfSec('sm', 'מנהל האתר', sfPersonFields('sm', {
      name: sfB(2, 0.454, 0.123, 0.806, 0.144), date: sfB(2, 0.252, 0.123, 0.448, 0.144), id: sfB(2, 0.062, 0.123, 0.246, 0.144),
      phone: sfB(2, 0.252, 0.159, 0.448, 0.180), education: sfB(2, 0.062, 0.159, 0.246, 0.180) }), { optional: true }),
    sfSec('sc', 'בקר הבטיחות', sfPersonFields('sc', {
      name: sfB(2, 0.454, 0.360, 0.806, 0.380), date: sfB(2, 0.251, 0.360, 0.446, 0.380), id: sfB(2, 0.062, 0.360, 0.245, 0.380),
      email: sfB(2, 0.251, 0.395, 0.806, 0.416), phone: sfB(2, 0.251, 0.431, 0.446, 0.453), registry: sfB(2, 0.062, 0.431, 0.245, 0.453) }), { optional: true }),
  ],
  signers: [
    { role: 'client', label: 'מזמין העבודה', nameFrom: ['client_contact', 'client_name'], sig: [sfB(1, 0.70, 0.712, 0.885, 0.749), sfB(2, 0.70, 0.537, 0.885, 0.574)], date: [sfB(1, 0.71, 0.799, 0.89, 0.816), sfB(2, 0.71, 0.624, 0.89, 0.641)] },
    { role: 'builder', label: 'מבצע הבנייה', nameFrom: ['builder_name'], sig: [sfB(1, 0.165, 0.712, 0.35, 0.749), sfB(2, 0.165, 0.537, 0.35, 0.574)], date: [sfB(1, 0.16, 0.799, 0.355, 0.816), sfB(2, 0.16, 0.624, 0.355, 0.641)],
      stamp: [sfB(1, 0.37, 0.70, 0.47, 0.765), sfB(2, 0.37, 0.52, 0.47, 0.585)] },
    { role: 'work_manager', label: 'מנהל העבודה', section: 'wm', nameFrom: ['wm_name'], sig: [sfB(2, 0.52, 0.283, 0.80, 0.316)], date: [] },
    { role: 'site_manager', label: 'מנהל האתר', section: 'sm', nameFrom: ['sm_name'], sig: [sfB(2, 0.52, 0.147, 0.80, 0.180)], date: [] },
    { role: 'safety_controller', label: 'בקר הבטיחות', section: 'sc', nameFrom: ['sc_name'], sig: [sfB(2, 0.52, 0.419, 0.80, 0.453)], date: [] },
  ],
};

SF_FORMS.temp_foreman = {
  key: 'temp_foreman', file: 'temp_foreman.pdf', pages: 1, title: 'מינוי מנהל עבודה מחליף עד 14 ימים',
  sections: [
    SF_DISTRICT(sfB(1, 0.566, 0.043, 0.668, 0.061)),
    sfSec('foreman', 'מנהל העבודה המחליף', [
      sfF('fm_name', 'שם מלא', 'text', sfB(1, 0.790, 0.162, 0.904, 0.194), { max: 28 }),
      sfF('fm_id', 'מספר זהות', 'id', sfB(1, 0.671, 0.162, 0.784, 0.194)),
      sfF('fm_phone', 'טלפון נייד', 'phone', sfB(1, 0.539, 0.162, 0.665, 0.194)),
      sfF('fm_registry', 'מספר במרשם', 'text', sfB(1, 0.409, 0.162, 0.533, 0.194), { max: 18 }),
      sfF('fm_start', 'תאריך תחילת מינוי', 'date', sfB(1, 0.242, 0.162, 0.403, 0.194), { source: 'today' }),
    ]),
    sfSec('site', 'המקום שבו מבוצעת העבודה', [
      sfF('city', 'יישוב', 'text', sfB(1, 0.062, 0.2715, 0.450, 0.2838), { max: 40 }),
      sfF('street', 'רחוב ומספר', 'text', sfB(1, 0.062, 0.2848, 0.450, 0.2972), { max: 40, source: 'site.location' }),
      sfF('gush_helka', 'גוש וחלקה', 'text', sfB(1, 0.062, 0.2982, 0.450, 0.3105), { max: 40 }),
      sfF('project_name', 'שם פרויקט', 'text', sfB(1, 0.062, 0.3115, 0.450, 0.3245), { max: 40, source: 'site.name' }),
      sfF('site_number', 'מספר אתר (לא חובה)', 'text', sfB(1, 0.062, 0.3255, 0.450, 0.3375), { max: 30, required: false }),
    ]),
  ],
  signers: [
    { role: 'foreman_sub', label: 'מנהל העבודה המחליף', nameFrom: ['fm_name'], sig: [sfB(1, 0.150, 0.173, 0.236, 0.194)], date: [] },
    { role: 'builder', label: 'מבצע הבנייה', nameFrom: [], sig: [sfB(1, 0.061, 0.173, 0.147, 0.194), sfB(1, 0.60, 0.346, 0.84, 0.385)], date: [sfB(1, 0.07, 0.368, 0.31, 0.386)],
      stamp: [sfB(1, 0.47, 0.34, 0.57, 0.40)] },
  ],
};

// one side of a role change: the one who left or the new one, in the table's two rows
const sfChangeSig = (y0, y1) => sfB(1, 0.585, y0, 0.70, y1);
const sfChangeOther = (y0, y1) => sfB(1, 0.46, y0, 0.575, y1);

SF_FORMS.role_change = {
  key: 'role_change', file: 'role_change.pdf', pages: 2, title: 'הודעה על החלפת בעלי תפקידים',
  sections: [
    SF_DISTRICT(sfB(1, 0.531, 0.043, 0.668, 0.061)),
    sfSec('sm', 'החלפת מנהל האתר', [
      ...sfGroup('מנהל האתר שהוחלף', sfPersonFields('sm_old', { name: sfB(1, 0.454, 0.176, 0.806, 0.203), end: sfB(1, 0.252, 0.176, 0.448, 0.203), id: sfB(1, 0.062, 0.176, 0.246, 0.203), phone: sfB(1, 0.252, 0.218, 0.448, 0.239) })),
      ...sfGroup('מנהל האתר החדש', sfPersonFields('sm_new', { name: sfB(1, 0.454, 0.272, 0.806, 0.299), id: sfB(1, 0.062, 0.272, 0.246, 0.299), phone: sfB(1, 0.252, 0.314, 0.448, 0.336), registry: sfB(1, 0.062, 0.314, 0.246, 0.336) })),
    ], { optional: true }),
    sfSec('wm', 'החלפת מנהל העבודה', [
      ...sfGroup('מנהל העבודה שהוחלף', sfPersonFields('wm_old', { name: sfB(1, 0.454, 0.369, 0.806, 0.396), end: sfB(1, 0.252, 0.369, 0.448, 0.396), id: sfB(1, 0.062, 0.369, 0.246, 0.396), phone: sfB(1, 0.252, 0.411, 0.448, 0.432), registry: sfB(1, 0.062, 0.411, 0.246, 0.432) })),
      ...sfGroup('מנהל העבודה החדש', sfPersonFields('wm_new', { name: sfB(1, 0.454, 0.466, 0.806, 0.493), date: sfB(1, 0.252, 0.466, 0.448, 0.493), id: sfB(1, 0.062, 0.466, 0.246, 0.493), phone: sfB(1, 0.252, 0.507, 0.448, 0.529), registry: sfB(1, 0.062, 0.507, 0.246, 0.529) })),
    ], { optional: true }),
    sfSec('sc', 'החלפת בקר הבטיחות', [
      ...sfGroup('בקר הבטיחות שהוחלף', sfPersonFields('sc_old', { name: sfB(1, 0.453, 0.563, 0.806, 0.590), end: sfB(1, 0.251, 0.563, 0.447, 0.590), id: sfB(1, 0.062, 0.563, 0.245, 0.590), phone: sfB(1, 0.251, 0.605, 0.447, 0.626), registry: sfB(1, 0.062, 0.605, 0.245, 0.626) })),
      ...sfGroup('בקר הבטיחות החדש', sfPersonFields('sc_new', { name: sfB(1, 0.453, 0.659, 0.806, 0.686), date: sfB(1, 0.251, 0.659, 0.447, 0.686), id: sfB(1, 0.062, 0.659, 0.245, 0.686), phone: sfB(1, 0.251, 0.702, 0.447, 0.723), registry: sfB(1, 0.062, 0.702, 0.245, 0.723) })),
    ], { optional: true }),
    sfSec('client_swap', 'החלפת מזמין העבודה', [
      ...sfGroup('מזמין העבודה הקודם', sfPartyFields('old_client', { name: sfB(1, 0.490, 0.768, 0.838, 0.788), company_id: sfB(1, 0.251, 0.768, 0.485, 0.788), contact: sfB(1, 0.062, 0.768, 0.246, 0.788), address: sfB(1, 0.490, 0.804, 0.920, 0.824), email: sfB(1, 0.251, 0.804, 0.485, 0.824), phone: sfB(1, 0.062, 0.804, 0.246, 0.824) })),
      ...sfGroup('מזמין העבודה החדש', sfPartyFields('new_client', { name: sfB(1, 0.490, 0.870, 0.838, 0.889), company_id: sfB(1, 0.251, 0.870, 0.485, 0.889), contact: sfB(1, 0.062, 0.870, 0.246, 0.889), address: sfB(1, 0.490, 0.906, 0.920, 0.926), email: sfB(1, 0.251, 0.906, 0.485, 0.926), phone: sfB(1, 0.062, 0.906, 0.246, 0.926) })),
    ], { optional: true }),
    sfSec('site', 'האתר', sfPlaceFields({
      project_name: sfB(2, 0.336, 0.087, 0.913, 0.110), street: sfB(2, 0.062, 0.087, 0.330, 0.110),
      city: sfB(2, 0.601, 0.125, 0.913, 0.147), gush: sfB(2, 0.336, 0.125, 0.595, 0.147), helka: sfB(2, 0.062, 0.125, 0.330, 0.147) })),
  ],
  signers: [
    { role: 'client', label: 'מזמין העבודה', nameFrom: ['new_client_name'], sig: [sfB(2, 0.70, 0.191, 0.885, 0.228), { ...sfChangeOther(0.604, 0.626), section: 'sc' }, { ...sfChangeOther(0.701, 0.723), section: 'sc' }], date: [sfB(2, 0.71, 0.279, 0.89, 0.296)] },
    { role: 'builder', label: 'מבצע הבנייה', nameFrom: [], sig: [sfB(2, 0.165, 0.191, 0.35, 0.228), { ...sfChangeOther(0.216, 0.239), section: 'sm' }, { ...sfChangeOther(0.314, 0.336), section: 'sm' }, { ...sfChangeOther(0.411, 0.433), section: 'wm' }, { ...sfChangeOther(0.507, 0.529), section: 'wm' }], date: [sfB(2, 0.16, 0.279, 0.355, 0.296)],
      stamp: [sfB(2, 0.37, 0.18, 0.47, 0.245)] },
    { role: 'sm_old', label: 'מנהל האתר שהוחלף', section: 'sm', nameFrom: ['sm_old_name'], sig: [sfChangeSig(0.216, 0.239)], date: [] },
    { role: 'sm_new', label: 'מנהל האתר החדש', section: 'sm', nameFrom: ['sm_new_name'], sig: [sfChangeSig(0.314, 0.336)], date: [] },
    { role: 'wm_old', label: 'מנהל העבודה שהוחלף', section: 'wm', nameFrom: ['wm_old_name'], sig: [sfChangeSig(0.411, 0.433)], date: [] },
    { role: 'wm_new', label: 'מנהל העבודה החדש', section: 'wm', nameFrom: ['wm_new_name'], sig: [sfChangeSig(0.507, 0.529)], date: [] },
    { role: 'sc_old', label: 'בקר הבטיחות שהוחלף', section: 'sc', nameFrom: ['sc_old_name'], sig: [sfChangeSig(0.604, 0.626)], date: [] },
    { role: 'sc_new', label: 'בקר הבטיחות החדש', section: 'sc', nameFrom: ['sc_new_name'], sig: [sfChangeSig(0.701, 0.723)], date: [] },
  ],
};

SF_FORMS.completion = {
  key: 'completion', file: 'completion.pdf', pages: 1, title: 'הודעה על סיום פעולות בנייה',
  sections: [
    SF_DISTRICT(sfB(1, 0.549, 0.043, 0.668, 0.061)),
    sfSec('client', 'מזמין העבודה', sfPartyFields('client', {
      name: sfB(1, 0.490, 0.206, 0.912, 0.230), company_id: sfB(1, 0.263, 0.208, 0.485, 0.230), contact: sfB(1, 0.062, 0.198, 0.259, 0.230),
      address: sfB(1, 0.620, 0.246, 0.912, 0.268), email: sfB(1, 0.263, 0.246, 0.616, 0.268), phone: sfB(1, 0.062, 0.246, 0.259, 0.268) })),
    sfSec('builder', 'מבצע הבנייה', sfPartyFields('builder', {
      name: sfB(1, 0.263, 0.318, 0.913, 0.349), company_id: sfB(1, 0.062, 0.328, 0.259, 0.349),
      address: sfB(1, 0.263, 0.364, 0.913, 0.386), license: sfB(1, 0.062, 0.374, 0.259, 0.387) }, true)),
    sfSec('site', 'המקום שבו בוצעו העבודות', sfPlaceFields({
      project_name: sfB(1, 0.336, 0.431, 0.913, 0.464), street: sfB(1, 0.062, 0.431, 0.330, 0.464),
      city: sfB(1, 0.601, 0.478, 0.913, 0.502), gush: sfB(1, 0.336, 0.478, 0.595, 0.502), helka: sfB(1, 0.062, 0.478, 0.330, 0.502) })),
  ],
  signers: [
    { role: 'client', label: 'מזמין העבודה', nameFrom: ['client_contact', 'client_name'], sig: [sfB(1, 0.70, 0.538, 0.885, 0.576)], date: [sfB(1, 0.71, 0.626, 0.89, 0.643)] },
    { role: 'builder', label: 'מבצע הבנייה', nameFrom: ['builder_name'], sig: [sfB(1, 0.165, 0.538, 0.35, 0.576)], date: [sfB(1, 0.16, 0.626, 0.355, 0.643)], stamp: [sfB(1, 0.37, 0.53, 0.47, 0.60)] },
  ],
};

const SF_MACHINE_COLS = [['name', 'שם המכונה', 0.721, 0.878], ['maker', 'היצרן', 0.587, 0.717], ['serial', 'מס׳ מזהה', 0.456, 0.583],
  ['swl', 'עומס עבודה בטוח', 0.239, 0.452], ['power', 'מופעלת ע״י (כוח, מכני, חשמלי, הידראולי, פנאומטי)', 0.078, 0.235]];
const SF_MACHINE_ROWS = [0.392, 0.409, 0.426, 0.443, 0.460, 0.477];

SF_FORMS.lift_operator = {
  key: 'lift_operator', file: 'lift_operator.pdf', pages: 1, title: 'טופס 18(ג) — מינוי מפעיל מכונת הרמה',
  sections: [
    sfSec('appointer', 'הממנה', [
      sfF('app_name', 'שם (תופש המפעל, מבצע הבנייה, בעל מכונת ההרמה)', 'text', sfB(1, 0.590, 0.215, 0.810, 0.233), { max: 32, source: 'org.name' }),
      sfF('app_address', 'כתובת', 'text', sfB(1, 0.652, 0.264, 0.809, 0.282), { max: 28, source: 'org.address' }),
      sfF('app_zip', 'מיקוד', 'text', sfB(1, 0.442, 0.264, 0.587, 0.282), { max: 10, required: false }),
      sfF('app_phone', 'טלפון', 'phone', sfB(1, 0.176, 0.264, 0.376, 0.282), { source: 'org.phone' }),
      sfF('app_role', 'תפקיד', 'text', sfB(1, 0.614, 0.281, 0.793, 0.298), { max: 26 }),
      sfF('app_person', 'שם הממנה (החותם)', 'text', sfB(1, 0.447, 0.739, 0.592, 0.756), { max: 22, source: 'me.name' }),
    ]),
    sfSec('machines', 'מכונות ההרמה', SF_MACHINE_ROWS.flatMap((y, i) => SF_MACHINE_COLS.map(([col, label, x0, x1]) =>
      sfF(`m${i + 1}_${col}`, label, 'text', sfB(1, x0, y + 0.001, x1, y + 0.0165), { required: i === 0, row: i + 1, max: col === 'swl' ? 24 : 20 }))), { rows: SF_MACHINE_ROWS.length }),
    sfSec('operator', 'המפעיל', [
      sfF('op_family', 'שם המשפחה', 'text', sfB(1, 0.582, 0.541, 0.754, 0.559), { max: 24 }),
      sfF('op_first', 'שם פרטי', 'text', sfB(1, 0.412, 0.541, 0.495, 0.559), { max: 14 }),
      sfF('op_father', 'שם האב', 'text', sfB(1, 0.240, 0.541, 0.340, 0.559), { max: 14 }),
      sfF('op_id', 'מס׳ ת״ז', 'id', sfB(1, 0.632, 0.558, 0.794, 0.575)),
      sfF('op_birth_year', 'שנת לידה', 'number', sfB(1, 0.444, 0.558, 0.539, 0.575), { max: 4 }),
      sfF('op_profession', 'מקצוע', 'text', sfB(1, 0.244, 0.558, 0.384, 0.575), { max: 20 }),
      sfF('op_address', 'כתובת', 'text', sfB(1, 0.519, 0.575, 0.808, 0.592), { max: 44 }),
      sfF('op_full', '', 'computed', sfB(1, 0.447, 0.871, 0.560, 0.887), { required: false, of: ['op_first', 'op_family'] }),
    ]),
  ],
  signers: [
    { role: 'appointer', label: 'הממנה', nameFrom: ['app_person'], sig: [sfB(1, 0.250, 0.722, 0.360, 0.756)], date: [sfB(1, 0.706, 0.739, 0.815, 0.756)] },
    { role: 'operator', label: 'המפעיל', nameFrom: ['op_first+op_family'], sig: [sfB(1, 0.250, 0.853, 0.360, 0.888)], date: [sfB(1, 0.706, 0.871, 0.815, 0.887)] },
  ],
};

SF_FORMS.pro_declaration = {
  key: 'pro_declaration', file: 'pro_declaration.pdf', pages: 1, title: 'הצהרת בעל מקצוע מתאים (עריכת הדרכה)',
  sections: [
    sfSec('workplace', 'מקום העבודה', [
      sfF('wp_name', 'שם מקום העבודה', 'text', sfB(1, 0.296, 0.216, 0.614, 0.233), { max: 48, source: 'site.name' }),
      sfF('wp_address', 'כתובת מקום העבודה', 'text', sfB(1, 0.295, 0.241, 0.589, 0.258), { max: 46, source: 'site.location' }),
      sfF('wp_company_id', 'מספר ח״פ / עוסק מורשה', 'company_id', sfB(1, 0.301, 0.266, 0.573, 0.283), { source: 'org.tax_id' }),
    ]),
    sfSec('pro', 'בעל המקצוע', [
      sfF('pro_name', 'שם מלא', 'text', sfB(1, 0.300, 0.325, 0.692, 0.342), { max: 50 }),
      sfF('pro_id', 'מספר זהות / דרכון', 'text', sfB(1, 0.304, 0.350, 0.621, 0.367), { max: 20 }),
      sfF('pro_experience', 'ניסיון', 'text', sfB(1, 0.307, 0.375, 0.714, 0.392), { max: 80 }),
      sfF('pro_training', 'הכשרה', 'text', sfB(1, 0.317, 0.400, 0.698, 0.417), { max: 80 }),
      sfF('pro_other', 'כישורים נוספים', 'text', sfB(1, 0.311, 0.425, 0.633, 0.442), { max: 64, required: false }),
      sfF('pro_phone', 'מספר טלפון נייד', 'phone', sfB(1, 0.317, 0.450, 0.631, 0.467)),
      sfF('pro_email', 'כתובת דואר אלקטרוני', 'email', sfB(1, 0.310, 0.475, 0.583, 0.492), { max: 50 }),
    ]),
    sfSec('declaration', 'ההצהרה', [
      sfF('topics', 'פירוט הנושאים שלגביהם נערכת ההדרכה', 'long', [sfB(1, 0.090, 0.632, 0.431, 0.649), sfB(1, 0.090, 0.678, 0.515, 0.699)], { max: 150 }),
      sfF('pro_role', 'תפקיד החותם', 'text', sfB(1, 0.274, 0.732, 0.475, 0.749), { max: 28 }),
      sfF('pro_sign_name', '', 'computed', sfB(1, 0.541, 0.732, 0.696, 0.749), { required: false, of: ['pro_name'] }),
    ]),
  ],
  signers: [
    { role: 'pro', label: 'בעל המקצוע', nameFrom: ['pro_name'], sig: [sfB(1, 0.095, 0.718, 0.206, 0.751)], date: [] },
  ],
};

// answers that mean the same on every form of a site, so an earlier form may fill them
const SF_SHARED_KEYS = ['district', 'client_name', 'client_company_id', 'client_contact', 'client_address', 'client_email', 'client_phone',
  'builder_name', 'builder_company_id', 'builder_license', 'builder_address', 'builder_email', 'builder_phone',
  'project_name', 'city', 'street', 'neighborhood', 'gush', 'helka', 'gush_helka', 'site_number',
  'app_name', 'app_address', 'app_zip', 'app_phone', 'app_role', 'wp_name', 'wp_address', 'wp_company_id'];

const sfFileEntry = key => SF_LIBRARY.find(e => e.key === key) || null;
