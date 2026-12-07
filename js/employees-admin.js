// users.html → "עובדים — תיק עובד" (2026-12-07), owner/admin. Logins are made and closed by the Edge Function
// employee-account; details are edited by the database function emp_update. Nothing here deletes anything.
async function empAdminStart({ org, showSecret }) {
  const $ = id => document.getElementById(id);
  const form = $('employeeForm');
  const link = new URL(`worker-login.html?org=${encodeURIComponent(org.slug || '')}`, location.href).href;
  let employees = [], staff = [], sites = [];
  let mode = 'create', current = null, busy = false;

  $('workerLink').textContent = link;
  $('workerLinkCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); toast('הקישור הועתק', 'success'); }
    catch (_) { toast('ההעתקה נכשלה — סמנו את הקישור והעתיקו', 'error'); }
  });

  async function load() {
    const [e, m, s] = await Promise.all([
      sb.from('employees').select('*').eq('organization_id', org.id).order('created_at', { ascending: true }),
      sb.from('profiles').select('id, full_name, username, job_title, organization_members!inner(role, organization_id)')
        .eq('organization_members.organization_id', org.id),
      sb.from('sites').select('id, name').eq('organization_id', org.id).order('name', { ascending: true }),
    ]);
    if (e.error || m.error || s.error) {
      $('employeesList').innerHTML = '<div class="emp-empty">טעינת העובדים נכשלה. רעננו את הדף.</div>';
      return;
    }
    const roleOf = p => (Array.isArray(p.organization_members) ? p.organization_members[0] : p.organization_members)?.role;
    staff = (m.data || []).filter(p => ['owner', 'admin', 'site_user'].includes(roleOf(p)))
      .map(p => ({ id: p.id, name: p.full_name || p.username, job_title: p.job_title }));
    employees = e.data || [];
    sites = s.data || [];
    render();
  }

  const nameOf = id => staff.find(p => p.id === id)?.name;

  function render() {
    $('employeesList').innerHTML = employees.length ? employees.map(row).join('')
      : '<div class="emp-empty">עדיין אין תיקי עובדים.</div>';
  }

  function row(e) {
    const off = e.status !== 'active';
    const details = [e.job_title, e.phone, sites.find(s => s.id === e.site_id)?.name,
      nameOf(e.approver_id) ? `מאשר/ת: ${nameOf(e.approver_id)}` : 'ללא מאשר/ת'].filter(Boolean).map(esc).join(' · ');
    return `<div class="emp-person ${off ? 'off' : ''}" data-id="${esc(e.id)}">
      <div>
        <b>${esc(e.full_name)}</b>
        ${e.kind === 'member' ? '<span class="emp-chip off">משתמש המערכת</span>' : ''}
        ${off ? '<span class="emp-chip bad">מושבת</span>' : ''}
        <div class="emp-sub">${details}</div>
      </div>
      <div class="emp-person-actions">
        <button type="button" class="btn btn-outline btn-sm" data-do="edit">עריכה</button>
        ${e.kind === 'worker' && !off ? '<button type="button" class="btn btn-outline btn-sm" data-do="reset">סיסמה זמנית</button>' : ''}
        ${off ? '<button type="button" class="btn btn-outline btn-sm" data-do="reactivate">הפעלה מחדש</button>'
          : '<button type="button" class="btn btn-ghost btn-sm" data-do="deactivate">השבתה</button>'}
      </div>
    </div>`;
  }

  const options = (list, selected, empty) => `<option value="">${empty}</option>`
    + list.map(o => `<option value="${esc(o.id)}" ${o.id === selected ? 'selected' : ''}>${esc(o.name)}</option>`).join('');

  function fillApprovers(selected) {
    const self = mode === 'member' ? form.elements.user_id.value : current?.user_id;
    form.elements.approver_id.innerHTML = options(staff.filter(p => p.id !== self), selected, 'ללא — ישר להנהלה');
  }

  function open(newMode, employee) {
    mode = newMode;
    current = employee || null;
    form.reset();
    hideMsg($('employeeMsg'));
    $('employeeTitle').textContent = mode === 'create' ? 'עובד/ת חדש/ה' : mode === 'member' ? 'פתיחת תיק למשתמש קיים' : 'עריכת תיק';
    form.querySelectorAll('[data-mode]').forEach(el => { el.hidden = !el.dataset.mode.split(' ').includes(mode); });
    if (mode === 'member') {
      const free = staff.filter(p => !employees.some(e => e.user_id === p.id));
      if (!free.length) return toast('לכל משתמשי המערכת כבר יש תיק', 'error');
      form.elements.user_id.innerHTML = options(free, null, 'בחרו משתמש');
    }
    const titles = [...JOB_TITLE_OPTIONS];
    if (current?.job_title && !titles.includes(current.job_title)) titles.push(current.job_title);
    form.elements.job_title.innerHTML = options(titles.map(t => ({ id: t, name: t })), current?.job_title, 'ללא');
    form.elements.site_id.innerHTML = options(sites, current?.site_id, 'ללא');
    form.elements.full_name.value = current?.full_name || '';
    fillApprovers(current?.approver_id);
    $('employeeBackdrop').classList.add('open');
  }

  form.elements.user_id.addEventListener('change', () => {
    const p = staff.find(x => x.id === form.elements.user_id.value);
    if (p?.job_title && [...form.elements.job_title.options].some(o => o.value === p.job_title)) form.elements.job_title.value = p.job_title;
    fillApprovers(form.elements.approver_id.value);
  });

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy) return;
    hideMsg($('employeeMsg'));
    const f = form.elements;
    const details = { job_title: f.job_title.value || null, site_id: f.site_id.value || null, approver_id: f.approver_id.value || null };
    const name = f.full_name.value.trim();
    if (mode !== 'member' && !name) return showMsg($('employeeMsg'), 'חסר שם', 'error');
    if (mode === 'member' && !f.user_id.value) return showMsg($('employeeMsg'), 'בחרו משתמש', 'error');
    busy = true;
    try {
      if (mode === 'edit') {
        const { error } = await sb.rpc('emp_update', {
          p_employee: current.id, p_full_name: name, p_job_title: details.job_title, p_site: details.site_id, p_approver: details.approver_id,
        });
        if (error) throw new Error(empError(error));
        toast('נשמר', 'success');
      } else if (mode === 'member') {
        await empCall('employee-account', { action: 'open_member', organization_id: org.id, user_id: f.user_id.value, ...details });
        toast('התיק נפתח — המשתמש יראה ״התיק שלי״ בתפריט', 'success');
      } else {
        const out = await empCall('employee-account', { action: 'create', organization_id: org.id, full_name: name, phone: f.phone.value, ...details });
        showSecret(`עבור ${name}`, out.password,
          `מסרו לעובד/ת באופן אישי את מספר הטלפון, את הסיסמה ואת קישור הכניסה. בכניסה הראשונה תיקבע סיסמה אישית. הסיסמה מוצגת פעם אחת בלבד. קישור הכניסה: ${link}`);
      }
      $('employeeBackdrop').classList.remove('open');
      await load();
    } catch (err) {
      showMsg($('employeeMsg'), err.message, 'error');
    } finally {
      busy = false;
    }
  });

  $('employeeCancel').addEventListener('click', () => $('employeeBackdrop').classList.remove('open'));
  $('addEmployeeBtn').addEventListener('click', () => open('create'));
  $('openMemberFileBtn').addEventListener('click', () => open('member'));

  $('employeesList').addEventListener('click', async ev => {
    const btn = ev.target.closest('[data-do]');
    if (!btn || busy) return;
    const e = employees.find(x => x.id === btn.closest('[data-id]').dataset.id);
    if (!e) return;
    const act = btn.dataset.do;
    if (act === 'edit') return open('edit', e);
    const ask = {
      reset: `לתת ל${e.full_name} סיסמה זמנית?\n\nהסיסמה הנוכחית תפסיק לעבוד מיד, והעובד/ת יראה בתיק שניתנה סיסמה זמנית, מתי ועל ידי מי.`,
      deactivate: `להשבית את התיק של ${e.full_name}?\n\nהגישה לתיק תיסגר. הבקשות נשמרות אצל החברה ולא נמחקות.`,
      reactivate: `להפעיל מחדש את התיק של ${e.full_name}?`,
    }[act];
    if (!confirm(ask)) return;
    busy = true;
    btn.disabled = true;
    try {
      const out = await empCall('employee-account', {
        action: act === 'reset' ? 'reset_password' : act, organization_id: org.id, employee_id: e.id,
      });
      if (act === 'reset') {
        showSecret(`עבור ${e.full_name}`, out.password, 'מסרו את הסיסמה באופן אישי. בכניסה הבאה תיקבע סיסמה חדשה. הסיסמה מוצגת פעם אחת בלבד.');
      } else {
        toast(act === 'deactivate' ? 'התיק הושבת' : 'התיק הופעל', 'success');
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      busy = false;
      btn.disabled = false;
      await load();
    }
  });

  await load();
}
