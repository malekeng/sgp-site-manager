// users.html — the member editor and the invite rules, in plain functions (tests/audit-pages1.test.mjs).
// Added 2026-11-30 after the Codex inspection of the pages1 area (PAGES1-003, 006, 007).

// Who may invite a user, or approve an access request (which opens the invite window). The server says the same:
// invite-user.ts calls authorizeOrg(..., ["owner"]), so an admin who pressed the button only ever got a 403.
function memberCanInvite(role) {
  return role === 'owner';
}

// profile.html lets the company write its own job title ("אחר"). The editor's list has only the fixed titles, so a
// title outside it used to select nothing, and saving an unrelated change then sent null and erased it.
// Returns the title that must be added to the list as an option, or '' when the list already has it (or there is none).
function memberJobTitleExtra(knownTitles, current) {
  const t = String(current == null ? '' : current).trim();
  if (!t) return '';
  return (knownTitles || []).includes(t) ? '' : t;
}

// save_member (database/migrations/2026-11-30-audit-pages1-save-member.sql) answers with these codes
function memberSaveError(message) {
  const m = String(message || '');
  const known = {
    member_not_found: 'העדכון לא בוצע — אין הרשאה לערוך את המשתמש הזה',
    profile_not_updated: 'העדכון לא בוצע — אין הרשאה לערוך את המשתמש הזה',
    role_not_updated: 'התפקיד לא עודכן — אין הרשאה, או שזה הבעלים האחרון בחברה',
    'an organization must keep at least one owner': 'לא ניתן לשנות את התפקיד של הבעלים האחרון בחברה',
    site_not_in_company: 'אחד האתרים שנבחרו אינו שייך לחברה',
    sites_required: 'יש לבחור לפחות אתר אחד',
    'a role cannot be changed into or out of contractor': 'לא ניתן לשנות תפקיד של קבלן',
    username_locked: 'לא ניתן לשנות את שם המשתמש הזה',
    job_title_locked: 'התפקיד בשטח נקבע על ידי מנהל החברה',
  };
  return known[m] || 'שגיאה בשמירה: ' + m;
}
