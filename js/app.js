/* =====================================================================
   نظام أوسيا — المرحلة الأولى
   العملاء المحتملون، المتابعات، الدفعات (الشُّعب)، التسجيلات، الأقساط، الدفعات
   وصفحات الإدارة (لمعتصم وسالي فقط)
   ===================================================================== */
(function () {
'use strict';

const CFG = window.OSIA_CONFIG || {};
const app = document.getElementById('app');

if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes('YOUR-PROJECT') || CFG.SUPABASE_ANON_KEY.includes('YOUR-')) {
  app.innerHTML = '<div class="login"><h1>نظام أوسيا</h1><div class="warn">لم يتم ضبط الاتصال بعد. افتح الملف <b>js/config.js</b> وضع فيه رابط Supabase والمفتاح anon كما في دليل التشغيل.</div></div>';
  return;
}

const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
const S = { user: null, me: null, programs: [], staff: [], settings: {} };

/* ---------------------------------------------------------------------
   أدوات عامة
   --------------------------------------------------------------------- */
const esc = v => (v === null || v === undefined) ? '' : String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const money = n => (n === null || n === undefined || n === '') ? '—' : ('$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: CFG.TIMEZONE || 'Asia/Amman' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const fdate = d => d ? String(d).slice(0, 10) : '—';
const fdt = d => d ? new Date(d).toLocaleString('en-GB', { timeZone: CFG.TIMEZONE || 'Asia/Amman', dateStyle: 'short', timeStyle: 'short' }) : '—';
const isAdmin = () => S.me && S.me.role === 'admin';
const canVerify = () => S.me && ['admin', 'operations'].includes(S.me.role);

const L = {
  status: { new: 'جديد', contacted: 'تم التواصل', interested: 'مهتم', waiting: 'قائمة انتظار', reserved: 'حجز مقعد', enrolled: 'مسجّل', not_interested: 'غير مهتم', lost: 'فُقد' },
  source: { facebook: 'فيسبوك', instagram: 'إنستغرام', whatsapp: 'واتساب', messenger: 'ماسنجر', referral: 'توصية', website: 'الموقع', other: 'أخرى' },
  objection: { price: 'التكلفة', time: 'الوقت', content: 'المحتوى', trust: 'الثقة/الاعتماد', payment_method: 'طريقة الدفع', other: 'أخرى' },
  temperature: { hot: 'ساخن', warm: 'دافئ', cold: 'بارد' },
  channel: { whatsapp: 'واتساب', call: 'اتصال', messenger: 'ماسنجر', instagram: 'إنستغرام', other: 'أخرى' },
  method: { bank: 'حوالة بنكية', western_union: 'ويسترن يونيون', moneygram: 'موني غرام', paypal: 'PayPal', exchange: 'شركة صرافة', cash: 'نقدًا', other: 'أخرى' },
  cohort: { collecting: 'جمع تسجيلات', scheduled: 'موعد محدد', running: 'قيد التدريب', finished: 'انتهت', cancelled: 'أُلغيت' },
  enroll: { reserved: 'محجوز (لم يدفع)', active: 'فعّال', completed: 'أنهى البرنامج', withdrawn: 'انسحب', refunded: 'مسترد' },
  role: { admin: 'إدارة', sales: 'مبيعات', operations: 'متابعة وشهادات' },
  kind: { diploma: 'دبلوم', course: 'دورة', workshop: 'ورشة' },
  cert: { british_special: 'البورد البريطاني للتربية الخاصة والنطق واللغة وعلومها المساندة', british_medical: 'البورد البريطاني الطبي والعلوم المساندة', west_bridge: 'West Bridge College', aqaba: 'شهادة التربية والتعليم وتنمية الموارد البشرية (جامعة العقبة)', osia: 'شهادة أكاديمية أوسيا' },
  category: { trainer: 'أجور مدربين', ads: 'إعلانات', salary: 'رواتب', commission: 'عمولات', tools: 'أدوات واشتراكات', other: 'أخرى' }
};
const CLOSED = ['enrolled', 'not_interested', 'lost'];
const badge = (map, v, cls) => v ? `<span class="badge b-${esc(cls || v)}">${esc(map[v] || v)}</span>` : '—';
const opts = (map, sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : '') +
  Object.entries(map).map(([k, v]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const progName = id => (S.programs.find(p => p.id === id) || {}).name_ar || '—';
const staffName = id => (S.staff.find(p => p.id === id) || {}).full_name || '—';
const programOpts = (sel, empty = 'اختر البرنامج') => `<option value="">${esc(empty)}</option>` +
  ['diploma', 'course', 'workshop'].map(k => `<optgroup label="${L.kind[k]}">` +
    S.programs.filter(p => p.kind === k && (p.active || p.id === sel))
      .map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name_ar)}</option>`).join('') + '</optgroup>').join('');
const staffOpts = (sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : '') +
  S.staff.filter(p => p.active || p.id === sel).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('');

function toast(msg, err) {
  const d = document.createElement('div');
  if (err) d.className = 'err';
  d.textContent = msg;
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), err ? 6000 : 3000);
}
function fail(error) {
  if (!error) return false;
  console.error(error);
  let m = error.message || String(error);
  if (/row-level security|permission denied/i.test(m)) m = 'ليست لديك صلاحية لهذه العملية';
  if (/duplicate key/i.test(m)) m = 'هذه القيمة موجودة مسبقًا';
  toast('حدث خطأ: ' + m, true);
  return true;
}
function formData(form) {
  const o = {};
  new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
  $$('input[type=checkbox]', form).forEach(c => { o[c.name] = c.checked; });
  Object.keys(o).forEach(k => { if (o[k] === '') o[k] = null; });
  return o;
}
function modal(title, bodyHtml, onSubmit, submitLabel = 'حفظ') {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal"><h2>${esc(title)}</h2><form class="f">${bodyHtml}
    <div class="foot full"><button class="btn primary" type="submit">${esc(submitLabel)}</button>
    <button class="btn" type="button" data-close>إلغاء</button></div></form></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', e => { if (e.target === bg || e.target.hasAttribute('data-close')) close(); });
  const form = $('form', bg);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    try { const ok = await onSubmit(formData(form), form); if (ok !== false) close(); }
    finally { btn.disabled = false; }
  });
  const first = $('input,select,textarea', form);
  if (first) first.focus();
  return form;
}

/* واتساب: رابط wa.me مجاني مع رسالة جاهزة */
function waPhone(phone) {
  let d = String(phone || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = (CFG.DEFAULT_COUNTRY_CODE || '962') + d.slice(1);
  return d.replace(/\D/g, '');
}
function fillTpl(key, vars) {
  let t = S.settings[key] || '';
  Object.entries(vars).forEach(([k, v]) => { t = t.split('{' + k + '}').join(v ?? ''); });
  return t;
}
function waLink(phone, text) {
  const p = waPhone(phone);
  return p ? `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}` : '#';
}
const waBtn = (phone, text, label = 'واتساب') => phone ?
  `<a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(phone, text))}">${esc(label)}</a>` : '';

function table(cols, rows, onRowHref) {
  if (!rows.length) return '<div class="table-wrap"><div class="empty">لا توجد بيانات</div></div>';
  return `<div class="table-wrap"><table><thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr ${onRowHref ? `class="click" data-href="${esc(onRowHref(r))}"` : ''}>` +
      cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.f(r)}</td>`).join('') + '</tr>').join('') +
    '</tbody></table></div>';
}
function bindRowLinks(root) {
  $$('tr[data-href]', root).forEach(tr => tr.addEventListener('click', e => {
    if (e.target.closest('a,button,input,select')) return;
    location.hash = tr.dataset.href;
  }));
}
function csvDownload(name, header, rows) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = '\ufeff' + [header.map(q).join(',')].concat(rows.map(r => r.map(q).join(','))).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
}

/* ---------------------------------------------------------------------
   تحميل البيانات المشتركة
   --------------------------------------------------------------------- */
async function loadShared() {
  const [p, s, st] = await Promise.all([
    sb.from('programs').select('*').order('kind').order('name_ar'),
    sb.from('profiles').select('id,full_name,role,active,email,phone').order('full_name'),
    sb.from('settings').select('*')
  ]);
  S.programs = p.data || [];
  S.staff = s.data || [];
  S.settings = Object.fromEntries((st.data || []).map(r => [r.key, r.value]));
}

/* ---------------------------------------------------------------------
   الدخول والهيكل العام
   --------------------------------------------------------------------- */
function renderLogin(msg) {
  app.innerHTML = `<div class="login"><h1>نظام أوسيا</h1><p class="muted">تسجيل دخول الفريق</p>
    ${msg ? `<div class="warn">${esc(msg)}</div>` : ''}
    <form id="lf"><label>البريد الإلكتروني<input name="email" type="email" required autocomplete="username"></label>
    <label>كلمة المرور<input name="password" id="lpw" type="password" required autocomplete="current-password"></label>
    <label class="chk"><input type="checkbox" id="showpw"> إظهار كلمة المرور</label>
    <button class="btn primary" type="submit">دخول</button></form></div>`;
  $('#showpw').onchange = e => { $('#lpw').type = e.target.checked ? 'text' : 'password'; };
  $('#lf').addEventListener('submit', async e => {
    e.preventDefault();
    const f = formData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: String(f.email).trim().toLowerCase(), password: f.password });
    if (error) renderLogin(/invalid/i.test(error.message) ? 'البريد أو كلمة المرور غير صحيحة. تأكد أن لوحة المفاتيح على اللغة الإنجليزية.' : 'تعذر الدخول: ' + error.message);
    else boot();
  });
}

const NAV = [
  { h: '#/today', t: 'مهامي اليوم', i: '📋' },
  { h: '#/leads', t: 'العملاء والمتابعات', i: '👥' },
  { h: '#/pipeline', t: 'لوحة مراحل البيع', i: '🧭' },
  { h: '#/daily', t: 'تقريري اليومي', i: '💬' },
  { h: '#/enrollments', t: 'التسجيلات والدفعات', i: '💳' },
  { h: '#/certificates', t: 'الشهادات', i: '🎓', ops: true },
  { h: '#/cohorts', t: 'الدفعات وقوائم الانتظار', i: '📅' },
  { h: '#/programs', t: 'البرامج', i: '📚' },
  { sec: 'الإدارة', admin: true },
  { h: '#/invoices', t: 'الفواتير', i: '🧾', admin: true },
  { h: '#/admin/daily', t: 'تقارير المبيعات اليومية', i: '🗂️', admin: true },
  { h: '#/admin/ads', t: 'الحسابات الإعلانية', i: '📣', admin: true },
  { h: '#/admin/reports', t: 'التقارير والأرباح', i: '📊', admin: true },
  { h: '#/admin/expenses', t: 'المصاريف', i: '🧾', admin: true },
  { h: '#/admin/users', t: 'الموظفون والصلاحيات', i: '🔐', admin: true },
  { h: '#/admin/settings', t: 'الإعدادات', i: '⚙️', admin: true }
];

function shell() {
  app.innerHTML = `<div class="layout">
    <div class="topbar"><b>نظام أوسيا</b><button class="btn sm" id="menuBtn">القائمة</button></div>
    <aside class="sidebar" id="sb">
      <div class="brand">نظام أوسيا<small>OSIA Management</small></div>
      <nav>${NAV.filter(n => (!n.admin || isAdmin()) && (!n.ops || canVerify())).map(n => n.sec
        ? `<div class="sec">${esc(n.sec)}</div>`
        : `<a href="${n.h}">${n.i} ${esc(n.t)}</a>`).join('')}</nav>
      <div class="me">${esc(S.me.full_name)}<br><span class="muted" style="color:#b9c6d6">${esc(L.role[S.me.role])}</span><br>
        <button class="btn sm" id="chpass">تغيير كلمة المرور</button> <button class="btn sm" id="logout">تسجيل الخروج</button></div>
    </aside>
    <main class="main" id="main"></main></div>`;
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; renderLogin(); };
  $('#menuBtn').onclick = () => $('#sb').classList.toggle('open');
  $('#chpass').onclick = () => modal('تغيير كلمة المرور', `
    <label>كلمة المرور الجديدة (8 أحرف على الأقل)<input type="password" name="p1" required minlength="8" autocomplete="new-password"></label>
    <label>أعد كتابتها<input type="password" name="p2" required minlength="8" autocomplete="new-password"></label>`,
  async f => {
    if (f.p1 !== f.p2) { toast('كلمتا المرور غير متطابقتين', true); return false; }
    const { error } = await sb.auth.updateUser({ password: f.p1 });
    if (error) { toast(/different|same/i.test(error.message) ? 'اختر كلمة مرور مختلفة عن الحالية' : 'تعذر التغيير: ' + error.message, true); return false; }
    toast('تم تغيير كلمة المرور');
  });
}

/* ---------------------------------------------------------------------
   الموجّه (Router)
   --------------------------------------------------------------------- */
const ROUTES = [
  [/^#\/today$/, viewToday],
  [/^#\/leads(?:\?.*)?$/, viewLeads],
  [/^#\/lead\/([\w-]+)$/, viewLead],
  [/^#\/enrollments$/, viewEnrollments],
  [/^#\/enrollment\/([\w-]+)$/, viewEnrollment],
  [/^#\/invoice\/([\w-]+)$/, viewInvoice, true],
  [/^#\/invoices$/, viewInvoices, true],
  [/^#\/receipt\/([\w-]+)$/, viewReceipt],
  [/^#\/certificates$/, viewCertificates],
  [/^#\/cohorts$/, viewCohorts],
  [/^#\/cohort\/([\w-]+)$/, viewCohort],
  [/^#\/programs$/, viewPrograms],
  [/^#\/admin\/reports$/, viewReports, true],
  [/^#\/admin\/expenses$/, viewExpenses, true],
  [/^#\/admin\/ads$/, viewAdAccounts, true],
  [/^#\/admin\/daily$/, viewAdminDaily, true],
  [/^#\/daily$/, viewMyDaily],
  [/^#\/pipeline$/, viewPipeline],
  [/^#\/admin\/users$/, viewUsers, true],
  [/^#\/admin\/settings$/, viewSettings, true]
];
async function route() {
  if (!S.me) return;
  const h = location.hash || '#/today';
  const main = $('#main');
  if (!main) return;
  $$('.sidebar nav a').forEach(a => a.classList.toggle('active', h.startsWith(a.getAttribute('href'))));
  $('#sb') && $('#sb').classList.remove('open');
  for (const [re, fn, adminOnly] of ROUTES) {
    const m = h.match(re);
    if (m) {
      if (adminOnly && !isAdmin()) { main.innerHTML = '<div class="warn">هذه الصفحة خاصة بالإدارة فقط.</div>'; return; }
      main.innerHTML = '<div class="empty">جارٍ التحميل…</div>';
      try { await fn(main, ...m.slice(1)); bindRowLinks(main); }
      catch (e) { console.error(e); main.innerHTML = `<div class="warn">تعذر عرض الصفحة: ${esc(e.message)}</div>`; }
      return;
    }
  }
  location.hash = '#/today';
}
window.addEventListener('hashchange', route);

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderLogin();
  S.user = session.user;
  const { data: me } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
  if (!me || !me.active) {
    await sb.auth.signOut();
    return renderLogin('حسابك غير مفعّل بعد. اطلب من الإدارة تفعيله.');
  }
  S.me = me;
  await loadShared();
  shell();
  route();
}

/* ---------------------------------------------------------------------
   1) مهامي اليوم
   --------------------------------------------------------------------- */
async function viewToday(main) {
  const t = today();
  const scope = sessionStorage.getItem('todayScope') || (S.me.role === 'sales' ? 'mine' : 'all');
  let fq = sb.from('leads').select('id,full_name,phone,program_id,status,next_follow_up,follow_up_count,owner_id,objection')
    .lte('next_follow_up', t).not('status', 'in', `(${CLOSED.join(',')})`).order('next_follow_up').limit(300);
  let nq = sb.from('leads').select('id,full_name,phone,program_id,source,created_at,owner_id').eq('status', 'new').order('created_at').limit(300);
  if (scope === 'mine') { fq = fq.eq('owner_id', S.me.id); nq = nq.eq('owner_id', S.me.id); }
  const [fu, nl, bal, unv] = await Promise.all([
    fq, nq,
    sb.from('enrollment_balances').select('*').gt('overdue', 0).not('status', 'in', '(withdrawn,refunded)').order('next_due_date').limit(300),
    canVerify() ? sb.from('payments').select('id,amount,method,paid_at,reference,enrollment_id,enrollments(invoice_no,lead_id,leads(full_name))').eq('verified', false).order('paid_at').limit(100) : Promise.resolve({ data: [] })
  ]);
  let overdue = bal.data || [];
  if (scope === 'mine') overdue = overdue.filter(r => r.seller_id === S.me.id);
  const leadIds = [...new Set(overdue.map(r => r.lead_id))];
  const lm = {};
  if (leadIds.length) {
    const { data } = await sb.from('leads').select('id,full_name,phone').in('id', leadIds);
    (data || []).forEach(l => { lm[l.id] = l; });
  }
  const follow = fu.data || [], news = nl.data || [];
  const late = follow.filter(r => r.next_follow_up < t);

  main.innerHTML = `<div class="head"><h1>مهامي اليوم — ${esc(t)}</h1>
    <div class="actions"><select id="scope"><option value="mine">مهامي أنا</option><option value="all">كل الفريق</option></select>
    ${isAdmin() ? '<button class="btn" id="newInv2">+ فاتورة جديدة</button>' : ''}
    <a class="btn primary" href="#/leads?new=1" id="addLead">+ عميل جديد</a></div></div>
    <div class="grid k4">
      <div class="kpi orange"><div class="n">${follow.length - late.length}</div><div class="l">متابعات مستحقة اليوم</div></div>
      <div class="kpi red"><div class="n">${late.length}</div><div class="l">متابعات متأخرة</div></div>
      <div class="kpi"><div class="n">${news.length}</div><div class="l">عملاء جدد لم يُتواصل معهم</div></div>
      <div class="kpi red"><div class="n">${overdue.length}</div><div class="l">طلاب عليهم دفعات متأخرة</div></div>
    </div>
    <h2>المتابعات المستحقة</h2>
    ${table([
      { t: 'العميل', f: r => `<a href="#/lead/${r.id}">${esc(r.full_name)}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'موعد المتابعة', f: r => `<span class="${r.next_follow_up < t ? 'badge b-bad' : ''}">${esc(r.next_follow_up)}</span>` },
      { t: 'عدد المتابعات', num: true, f: r => r.follow_up_count },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: '', f: r => waBtn(r.phone, fillTpl('wa_follow_up', { name: r.full_name, program: progName(r.program_id), seller: S.me.full_name })) }
    ], follow, r => '#/lead/' + r.id)}
    <h2>عملاء جدد بانتظار أول تواصل</h2>
    ${table([
      { t: 'العميل', f: r => `<a href="#/lead/${r.id}">${esc(r.full_name)}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'المصدر', f: r => esc(L.source[r.source] || r.source) },
      { t: 'تاريخ الإضافة', f: r => esc(fdt(r.created_at)) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: '', f: r => waBtn(r.phone, fillTpl('wa_first_contact', { name: r.full_name, program: progName(r.program_id), seller: S.me.full_name })) }
    ], news, r => '#/lead/' + r.id)}
    <h2>دفعات متأخرة (لا يدخل الطالب الجروب قبل الدفع)</h2>
    ${table([
      { t: 'الفاتورة', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc(r.invoice_no)}</a>` },
      { t: 'الطالب', f: r => esc((lm[r.lead_id] || {}).full_name) },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'المتأخر', num: true, f: r => money(r.overdue) },
      { t: 'المتبقي الكلي', num: true, f: r => money(r.balance) },
      { t: 'منذ', f: r => esc(fdate(r.next_due_date)) },
      { t: '', f: r => waBtn((lm[r.lead_id] || {}).phone, fillTpl('wa_payment_reminder', { name: (lm[r.lead_id] || {}).full_name, amount: r.overdue, program: progName(r.program_id), due: fdate(r.next_due_date) }), 'تذكير بالدفع') }
    ], overdue, r => '#/enrollment/' + r.enrollment_id)}
    ${canVerify() ? `<h2>دفعات بانتظار التأكيد</h2>${table([
      { t: 'الطالب', f: r => esc(r.enrollments?.leads?.full_name) },
      { t: 'الفاتورة', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc(r.enrollments?.invoice_no)}</a>` },
      { t: 'المبلغ', num: true, f: r => money(r.amount) },
      { t: 'الطريقة', f: r => esc(L.method[r.method]) },
      { t: 'التاريخ', f: r => esc(r.paid_at) },
      { t: 'المرجع', f: r => esc(r.reference) },
      { t: '', f: r => `<button class="btn green sm" data-verify="${r.id}">تأكيد الاستلام</button>` }
    ], unv.data || [])}` : ''}`;
  $('#scope').value = scope;
  $('#scope').onchange = e => { sessionStorage.setItem('todayScope', e.target.value); route(); };
  $('#addLead').onclick = e => { e.preventDefault(); leadForm(); };
  if ($('#newInv2')) $('#newInv2').onclick = newInvoiceForm;
  $$('[data-verify]', main).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('payments').update({ verified: true }).eq('id', b.dataset.verify);
    if (!fail(error)) { toast('تم تأكيد الدفعة'); route(); }
  });
}

/* ---------------------------------------------------------------------
   2) العملاء والمتابعات
   --------------------------------------------------------------------- */
// أسماء الحسابات الإعلانية (متاحة لكل الموظفين بدون الأرقام المالية)
async function adList() {
  if (!S.adList) { const { data } = await sb.rpc('ad_account_list'); S.adList = Array.isArray(data) ? data : []; }
  return S.adList;
}
const adOpts = sel => `<option value="">— غير معروف —</option>` + (S.adList || []).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
const adName = id => ((S.adList || []).find(a => a.id === id) || {}).name || '';

async function leadForm(lead = {}, after) {
  await adList();
  const isNew = !lead.id;
  modal(isNew ? 'عميل جديد' : 'تعديل بيانات العميل', `
    <label>الاسم الكامل *<input name="full_name" required value="${esc(lead.full_name)}"></label>
    <label>رقم الهاتف / واتساب *<input name="phone" required dir="ltr" placeholder="+962 7..." value="${esc(lead.phone)}"></label>
    <label>الدولة<input name="country" value="${esc(lead.country)}"></label>
    <label>المدينة<input name="city" value="${esc(lead.city)}"></label>
    <label>التخصص / المهنة<input name="specialty" value="${esc(lead.specialty)}"></label>
    <label>البرنامج المهتم به<select name="program_id">${programOpts(lead.program_id)}</select></label>
    <label>المصدر<select name="source">${opts(L.source, lead.source || 'facebook')}</select></label>
    <label>الحساب الإعلاني<select name="ad_account_id">${adOpts(lead.ad_account_id)}</select></label>
    <label>الحملة / الإعلان<input name="campaign" value="${esc(lead.campaign)}"></label>
    <label>البائع المسؤول<select name="owner_id" ${!isNew && !isAdmin() ? 'disabled' : ''}>${staffOpts(lead.owner_id || S.me.id)}</select></label>
    <label>الحالة<select name="status">${opts(L.status, lead.status || 'new')}</select></label>
    <label>درجة الاهتمام<select name="temperature">${opts(L.temperature, lead.temperature, '—')}</select></label>
    <label>الاعتراض الرئيسي<select name="objection">${opts(L.objection, lead.objection, 'لا يوجد')}</select></label>
    <label>موعد المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(lead.next_follow_up || (isNew ? today() : ''))}"></label>
    <label class="full">تفاصيل الاعتراض<input name="objection_details" value="${esc(lead.objection_details)}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(lead.notes)}</textarea></label>`,
  async f => {
    if (!isNew && !isAdmin()) delete f.owner_id;
    if (isNew) {
      const { data: dup } = await sb.from('leads').select('id,full_name,owner_id').eq('phone', f.phone).limit(1);
      if (dup && dup.length && !confirm(`هذا الرقم مسجّل مسبقًا باسم "${dup[0].full_name}" مع ${staffName(dup[0].owner_id)}. هل تريد إضافته مرة أخرى؟`)) return false;
      const { data, error } = await sb.from('leads').insert(f).select('id').single();
      if (fail(error)) return false;
      toast('تمت إضافة العميل');
      location.hash = '#/lead/' + data.id;
    } else {
      f.updated_at = new Date().toISOString();
      const { error } = await sb.from('leads').update(f).eq('id', lead.id);
      if (fail(error)) return false;
      toast('تم الحفظ');
      after ? after() : route();
    }
  });
}

async function viewLeads(main) {
  const F = JSON.parse(sessionStorage.getItem('leadFilters') || '{}');
  main.innerHTML = `<div class="head"><h1>العملاء والمتابعات</h1>
    <div class="actions"><button class="btn" id="csv">تصدير Excel (CSV)</button><button class="btn primary" id="add">+ عميل جديد</button></div></div>
    <div class="filters">
      <input id="q" placeholder="بحث بالاسم أو الرقم" value="${esc(F.q)}">
      <select id="fs">${opts(L.status, F.status, 'كل الحالات')}<option value="open" ${F.status === 'open' ? 'selected' : ''}>المفتوحة فقط</option></select>
      <select id="fp">${programOpts(F.program, 'كل البرامج')}</select>
      <select id="fo">${staffOpts(F.owner, 'كل البائعين')}</select>
      <select id="fsrc">${opts(L.source, F.source, 'كل المصادر')}</select>
      <select id="fobj">${opts(L.objection, F.objection, 'كل الاعتراضات')}</select>
      <label class="chk"><input type="checkbox" id="fdue" ${F.due ? 'checked' : ''}> مستحقة المتابعة</label>
    </div><div id="list"><div class="empty">جارٍ التحميل…</div></div>`;
  let rows = [];
  const load = async () => {
    const f = { q: $('#q').value.trim(), status: $('#fs').value, program: $('#fp').value, owner: $('#fo').value, source: $('#fsrc').value, objection: $('#fobj').value, due: $('#fdue').checked };
    sessionStorage.setItem('leadFilters', JSON.stringify(f));
    let q = sb.from('leads').select('*').order('created_at', { ascending: false }).limit(1000);
    if (f.q) { const s = f.q.replace(/[%,()]/g, ''); q = q.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%`); }
    if (f.status === 'open') q = q.not('status', 'in', `(${CLOSED.join(',')})`);
    else if (f.status) q = q.eq('status', f.status);
    if (f.program) q = q.eq('program_id', f.program);
    if (f.owner) q = q.eq('owner_id', f.owner);
    if (f.source) q = q.eq('source', f.source);
    if (f.objection) q = q.eq('objection', f.objection);
    if (f.due) q = q.lte('next_follow_up', today());
    const { data, error } = await q;
    if (fail(error)) return;
    rows = data;
    const t = today();
    $('#list').innerHTML = `<p class="muted">عدد النتائج: ${rows.length}</p>` + table([
      { t: 'الاسم', f: r => `<a href="#/lead/${r.id}">${esc(r.full_name)}</a>` },
      { t: 'الهاتف', f: r => `<span dir="ltr">${esc(r.phone)}</span>` },
      { t: 'الدولة', f: r => esc(r.country) },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'الاعتراض', f: r => esc(L.objection[r.objection] || '') },
      { t: 'المتابعة القادمة', f: r => r.next_follow_up ? `<span class="${r.next_follow_up < t && !CLOSED.includes(r.status) ? 'badge b-bad' : ''}">${esc(r.next_follow_up)}</span>` : '—' },
      { t: 'المتابعات', num: true, f: r => r.follow_up_count },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: '', f: r => waBtn(r.phone, '') }
    ], rows, r => '#/lead/' + r.id);
    bindRowLinks($('#list'));
  };
  let timer;
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 350); });
  $$('.filters select, #fdue', main).forEach(el => el.addEventListener('change', load));
  $('#add').onclick = () => leadForm();
  $('#csv').onclick = () => csvDownload(`osia-leads-${today()}.csv`,
    ['الاسم', 'الهاتف', 'الدولة', 'المدينة', 'التخصص', 'البرنامج', 'المصدر', 'الحملة', 'الحالة', 'الاهتمام', 'الاعتراض', 'تفاصيل الاعتراض', 'آخر تواصل', 'المتابعة القادمة', 'عدد المتابعات', 'البائع', 'ملاحظات', 'تاريخ الإضافة'],
    rows.map(r => [r.full_name, r.phone, r.country, r.city, r.specialty, progName(r.program_id), L.source[r.source], r.campaign, L.status[r.status], L.temperature[r.temperature], L.objection[r.objection], r.objection_details, fdt(r.last_contact_at), r.next_follow_up, r.follow_up_count, staffName(r.owner_id), r.notes, fdt(r.created_at)]));
  if (location.hash.includes('new=1')) leadForm();
  await load();
}

async function viewLead(main, id) {
  const [{ data: lead, error }, { data: fus }, { data: ens }, { data: cohorts }] = await Promise.all([
    sb.from('leads').select('*').eq('id', id).single(),
    sb.from('follow_ups').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
    sb.from('enrollments').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
    sb.from('cohorts').select('id,title,program_id,start_date,status').in('status', ['collecting', 'scheduled', 'running']).order('start_date')
  ]);
  if (fail(error)) return;
  const enIds = (ens || []).map(x => x.id);
  const [{ data: lpays }, { data: lchats }, { data: lbals }] = await Promise.all([
    enIds.length ? sb.from('payments').select('id,enrollment_id,receipt_no,amount,paid_at,created_at,verified,created_by').in('enrollment_id', enIds) : Promise.resolve({ data: [] }),
    sb.from('chat_logs').select('*').eq('lead_id', id),
    enIds.length ? sb.from('enrollment_balances').select('enrollment_id,paid,balance').in('enrollment_id', enIds) : Promise.resolve({ data: [] })
  ]);
  await adList();
  const journey = leadJourney(lead, fus || [], ens || [], lpays || [], lchats || [], lbals || []);
  const pn = progName(lead.program_id);
  const vars = { name: lead.full_name, program: pn, seller: staffName(lead.owner_id) };
  const cohort = (cohorts || []).find(c => c.id === lead.cohort_id);
  main.innerHTML = `<div class="head"><h1>${esc(lead.full_name)} ${badge(L.status, lead.status)}</h1>
    <div class="actions">
      ${waBtn(lead.phone, fillTpl('wa_first_contact', vars), 'رسالة ترحيب')}
      ${waBtn(lead.phone, fillTpl('wa_follow_up', vars), 'رسالة متابعة')}
      <button class="btn" id="edit">تعديل</button>
      <button class="btn green" id="enroll">تسجيل في برنامج</button>
      ${isAdmin() ? '<button class="btn danger" id="del">حذف</button>' : ''}</div></div>
  <div class="grid c2">
    <div class="card"><dl class="dl">
      <dt>الهاتف</dt><dd dir="ltr" style="text-align:right">${esc(lead.phone)}</dd>
      <dt>الدولة / المدينة</dt><dd>${esc([lead.country, lead.city].filter(Boolean).join(' — ') || '—')}</dd>
      <dt>التخصص</dt><dd>${esc(lead.specialty || '—')}</dd>
      <dt>البرنامج</dt><dd>${esc(pn)}</dd>
      <dt>الدفعة المنتظرة</dt><dd><select id="cohortSel"><option value="">— غير محددة —</option>${(cohorts || []).filter(c => c.program_id === lead.program_id || c.id === lead.cohort_id).map(c => `<option value="${c.id}" ${c.id === lead.cohort_id ? 'selected' : ''}>${esc(c.title || '')} ${esc(c.start_date || '')}</option>`).join('')}</select></dd>
      <dt>المصدر</dt><dd>${esc(L.source[lead.source])} ${lead.ad_account_id ? '— <b dir="ltr">' + esc(adName(lead.ad_account_id)) + '</b>' : ''} ${lead.campaign ? '— ' + esc(lead.campaign) : ''}</dd>
      <dt>البائع</dt><dd>${esc(staffName(lead.owner_id))}</dd>
      <dt>درجة الاهتمام</dt><dd>${badge(L.temperature, lead.temperature)}</dd>
      <dt>الاعتراض</dt><dd>${esc(L.objection[lead.objection] || '—')} ${lead.objection_details ? '— ' + esc(lead.objection_details) : ''}</dd>
      <dt>المتابعة القادمة</dt><dd>${esc(lead.next_follow_up || '—')}</dd>
      <dt>عدد المتابعات</dt><dd>${lead.follow_up_count}</dd>
      <dt>أُضيف في</dt><dd>${esc(fdt(lead.created_at))}</dd>
      <dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(lead.notes || '—')}</dd></dl>
      ${cohort ? '' : ''}
    </div>
    <div class="card"><h3>تسجيل متابعة جديدة</h3>
      <form class="f" id="fuForm">
        <label>وسيلة التواصل<select name="channel">${opts(L.channel, 'whatsapp')}</select></label>
        <label>الحالة بعد التواصل<select name="status">${opts(L.status, lead.status === 'new' ? 'contacted' : lead.status)}</select></label>
        <label>الاعتراض<select name="objection">${opts(L.objection, lead.objection, 'لا يوجد')}</select></label>
        <label>المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(addDays(today(), 2))}"></label>
        <label class="full">ماذا حدث؟<input name="result" placeholder="مثال: طلب السعر وسيرد بعد استشارة الأهل"></label>
        <label class="full">ملاحظات<textarea name="notes"></textarea></label>
        <div class="full"><button class="btn primary">حفظ المتابعة</button></div>
      </form></div>
  </div>
  <h2>التسجيلات</h2>
  ${table([
    { t: 'الفاتورة', f: r => `<a href="#/enrollment/${r.id}">${esc(r.invoice_no)}</a>` },
    { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
    { t: 'السعر المتفق', num: true, f: r => money(r.agreed_price) },
    { t: 'الحالة', f: r => badge(L.enroll, r.status) },
    { t: 'التاريخ', f: r => esc(fdate(r.created_at)) }
  ], ens || [], r => '#/enrollment/' + r.id)}
  ${journey}`;

  $('#edit').onclick = () => leadForm(lead);
  $('#enroll').onclick = () => enrollForm(lead, cohorts || []);
  $('#cohortSel').onchange = async e => {
    const v = e.target.value || null;
    const upd = { cohort_id: v, updated_at: new Date().toISOString() };
    if (v && ['new', 'contacted', 'interested'].includes(lead.status)) upd.status = 'waiting';
    const { error } = await sb.from('leads').update(upd).eq('id', id);
    if (!fail(error)) { toast('تم الحفظ'); route(); }
  };
  if ($('#del')) $('#del').onclick = async () => {
    if (!confirm('حذف العميل وكل متابعاته نهائيًا؟')) return;
    const { error } = await sb.from('leads').delete().eq('id', id);
    if (!fail(error)) { toast('تم الحذف'); location.hash = '#/leads'; }
  };
  $('#fuForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = formData(e.target);
    if (!f.result && !f.notes) return toast('اكتب ماذا حدث في المتابعة', true);
    const { error } = await sb.from('follow_ups').insert({ lead_id: id, channel: f.channel, result: f.result, notes: f.notes, next_follow_up: f.next_follow_up });
    if (fail(error)) return;
    const upd = { status: f.status, objection: f.objection, updated_at: new Date().toISOString() };
    if (CLOSED.includes(f.status)) upd.next_follow_up = null;
    const r2 = await sb.from('leads').update(upd).eq('id', id);
    if (fail(r2.error)) return;
    toast('تم حفظ المتابعة');
    route();
  });
}

/* نموذج التسجيل: يُنشئ فاتورة وأقساطًا */
function enrollForm(lead, cohorts) {
  const p = S.programs.find(x => x.id === lead.program_id) || {};
  const form = modal('تسجيل ' + lead.full_name + ' في برنامج', `
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(lead.program_id)}</select></label>
    <label>الدفعة<select name="cohort_id"><option value="">— لاحقًا —</option></select></label>
    <label>السعر الأصلي ($)<input type="number" step="0.01" min="0" name="list_price" value="${esc(p.list_price_usd || '')}"></label>
    <label>السعر المتفق عليه ($) *<input type="number" step="0.01" min="0" name="agreed_price" required></label>
    <label>نوع الخصم / المنحة<input name="scholarship" placeholder="مثال: خصم مبكر 60%"></label>
    <label>عدد الدفعات<select name="parts"><option value="1">دفعة واحدة</option><option value="2">دفعتان</option></select></label>
    <label>تاريخ الدفعة الأولى<input type="date" name="due1" value="${esc(today())}"></label>
    <label>تاريخ الدفعة الثانية<input type="date" name="due2" value="${esc(addDays(today(), 30))}"></label>
    <label>مبلغ الدفعة الأولى ($)<input type="number" step="0.01" min="0" name="amount1" placeholder="تلقائي: النصف"></label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    const price = Number(f.agreed_price);
    if (!(price >= 0)) return toast('أدخل السعر المتفق عليه', true), false;
    const { data: en, error } = await sb.from('enrollments').insert({
      lead_id: lead.id, program_id: f.program_id, cohort_id: f.cohort_id, seller_id: lead.owner_id || S.me.id,
      list_price: Number(f.list_price || 0), agreed_price: price, scholarship: f.scholarship, notes: f.notes
    }).select('id').single();
    if (fail(error)) return false;
    let inst = [];
    if (price > 0) {
      if (f.parts === '2') {
        const a1 = f.amount1 ? Number(f.amount1) : Math.round(price / 2 * 100) / 100;
        inst = [{ enrollment_id: en.id, due_date: f.due1 || today(), amount: a1 }, { enrollment_id: en.id, due_date: f.due2 || addDays(today(), 30), amount: Math.round((price - a1) * 100) / 100 }].filter(i => i.amount > 0);
      } else inst = [{ enrollment_id: en.id, due_date: f.due1 || today(), amount: price }];
      const r = await sb.from('installments').insert(inst);
      fail(r.error);
    }
    await sb.from('leads').update({ status: 'reserved', program_id: f.program_id, cohort_id: f.cohort_id, updated_at: new Date().toISOString() }).eq('id', lead.id);
    toast('تم إنشاء التسجيل والفاتورة');
    location.hash = '#/enrollment/' + en.id;
  }, 'إنشاء التسجيل');
  const ps = $('select[name=program_id]', form), cs = $('select[name=cohort_id]', form), lp = $('input[name=list_price]', form);
  const fillCohorts = () => {
    cs.innerHTML = '<option value="">— لاحقًا —</option>' + cohorts.filter(c => c.program_id === ps.value)
      .map(c => `<option value="${c.id}" ${c.id === lead.cohort_id ? 'selected' : ''}>${esc(c.title || '')} ${esc(c.start_date || '')}</option>`).join('');
  };
  ps.onchange = () => { fillCohorts(); const pp = S.programs.find(x => x.id === ps.value); lp.value = pp && pp.list_price_usd ? pp.list_price_usd : ''; };
  fillCohorts();
}

/* ---------------------------------------------------------------------
   3) التسجيلات والدفعات
   --------------------------------------------------------------------- */
async function viewEnrollments(main) {
  const F = JSON.parse(sessionStorage.getItem('enrFilters') || '{}');
  main.innerHTML = `<div class="head"><h1>التسجيلات والدفعات</h1><button class="btn" id="csv">تصدير Excel (CSV)</button></div>
    <div class="filters">
      <input id="q" placeholder="بحث برقم الفاتورة" value="${esc(F.q)}">
      <select id="fs">${opts(L.enroll, F.status, 'كل الحالات')}</select>
      <select id="fp">${programOpts(F.program, 'كل البرامج')}</select>
      <select id="fo">${staffOpts(F.seller, 'كل البائعين')}</select>
      <label class="chk"><input type="checkbox" id="fod" ${F.overdue ? 'checked' : ''}> عليهم دفعات متأخرة</label>
      <label class="chk"><input type="checkbox" id="fbal" ${F.balance ? 'checked' : ''}> عليهم رصيد متبقٍ</label>
    </div><div id="list"></div>`;
  let rows = [];
  const load = async () => {
    const f = { q: $('#q').value.trim(), status: $('#fs').value, program: $('#fp').value, seller: $('#fo').value, overdue: $('#fod').checked, balance: $('#fbal').checked };
    sessionStorage.setItem('enrFilters', JSON.stringify(f));
    let q = sb.from('enrollment_balances').select('*').limit(1000);
    if (f.q) q = q.ilike('invoice_no', `%${f.q.replace(/[%,()]/g, '')}%`);
    if (f.status) q = q.eq('status', f.status);
    if (f.program) q = q.eq('program_id', f.program);
    if (f.seller) q = q.eq('seller_id', f.seller);
    if (f.overdue) q = q.gt('overdue', 0);
    if (f.balance) q = q.gt('balance', 0);
    const { data, error } = await q.order('invoice_no', { ascending: false });
    if (fail(error)) return;
    const ids = [...new Set(data.map(r => r.lead_id))];
    const lm = {};
    for (let i = 0; i < ids.length; i += 200) {
      const { data: ls } = await sb.from('leads').select('id,full_name,phone,country').in('id', ids.slice(i, i + 200));
      (ls || []).forEach(l => { lm[l.id] = l; });
    }
    rows = data.map(r => ({ ...r, lead: lm[r.lead_id] || {} }));
    const sum = k => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    $('#list').innerHTML = `<div class="grid k4" style="margin-bottom:12px">
        <div class="kpi"><div class="n">${rows.length}</div><div class="l">عدد التسجيلات</div></div>
        <div class="kpi green"><div class="n">${money(sum('paid'))}</div><div class="l">المحصّل</div></div>
        <div class="kpi orange"><div class="n">${money(sum('balance'))}</div><div class="l">المتبقي</div></div>
        <div class="kpi red"><div class="n">${money(sum('overdue'))}</div><div class="l">المتأخر</div></div></div>` +
      table([
        { t: 'الفاتورة', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc(r.invoice_no)}</a>` },
        { t: 'الطالب', f: r => esc(r.lead.full_name) },
        { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
        { t: 'الحالة', f: r => badge(L.enroll, r.status) },
        { t: 'السعر', num: true, f: r => money(r.agreed_price) },
        { t: 'المدفوع', num: true, f: r => money(r.paid) },
        { t: 'المتبقي', num: true, f: r => money(r.balance) },
        { t: 'المتأخر', num: true, f: r => Number(r.overdue) > 0 ? `<span class="badge b-bad">${money(r.overdue)}</span>` : '—' },
        { t: 'البائع', f: r => esc(staffName(r.seller_id)) },
        { t: '', f: r => Number(r.overdue) > 0 ? waBtn(r.lead.phone, fillTpl('wa_payment_reminder', { name: r.lead.full_name, amount: r.overdue, program: progName(r.program_id), due: fdate(r.next_due_date) }), 'تذكير') : '' }
      ], rows, r => '#/enrollment/' + r.enrollment_id);
    bindRowLinks($('#list'));
  };
  let timer;
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 350); });
  $$('.filters select, .filters input[type=checkbox]', main).forEach(el => el.addEventListener('change', load));
  $('#csv').onclick = () => csvDownload(`osia-enrollments-${today()}.csv`,
    ['الفاتورة', 'الطالب', 'الهاتف', 'الدولة', 'البرنامج', 'الحالة', 'السعر', 'المدفوع', 'المتبقي', 'المتأخر', 'الاستحقاق القادم', 'البائع'],
    rows.map(r => [r.invoice_no, r.lead.full_name, r.lead.phone, r.lead.country, progName(r.program_id), L.enroll[r.status], r.agreed_price, r.paid, r.balance, r.overdue, r.next_due_date, staffName(r.seller_id)]));
  await load();
}

async function viewEnrollment(main, id) {
  const [{ data: e, error }, { data: bal }, { data: inst }, { data: pays }, { data: cohorts }] = await Promise.all([
    sb.from('enrollments').select('*, leads(id,full_name,phone,country)').eq('id', id).single(),
    sb.from('enrollment_balances').select('*').eq('enrollment_id', id).maybeSingle(),
    sb.from('installments').select('*').eq('enrollment_id', id).order('due_date'),
    sb.from('payments').select('*').eq('enrollment_id', id).order('paid_at'),
    sb.from('cohorts').select('id,title,start_date,program_id').order('start_date', { ascending: false })
  ]);
  if (fail(error)) return;
  const lead = e.leads || {};
  const b = bal || { paid: 0, balance: e.agreed_price, overdue: 0 };
  const paidFull = Number(b.balance) <= 0;
  main.innerHTML = `<div class="head"><h1>فاتورة ${esc(e.invoice_no)} ${badge(L.enroll, e.status)}</h1>
    <div class="actions"><a class="btn" href="#/lead/${lead.id}">ملف العميل</a>${isAdmin() ? `<a class="btn" href="#/invoice/${e.id}">الفاتورة</a>` : ''}
    ${Number(b.overdue) > 0 ? waBtn(lead.phone, fillTpl('wa_payment_reminder', { name: lead.full_name, amount: b.overdue, program: progName(e.program_id), due: fdate(b.next_due_date) }), 'تذكير بالدفع') : ''}
    <button class="btn green" id="pay">+ تسجيل دفعة</button>
    ${isAdmin() ? '<button class="btn danger" id="del">حذف</button>' : ''}</div></div>
    ${!paidFull && e.in_group ? '<div class="warn">تنبيه: الطالب داخل جروب الواتساب ولم يُكمل الدفع.</div>' : ''}
    ${Number(b.paid) === 0 ? '<div class="warn">لم يدفع الطالب أي مبلغ بعد. القاعدة: لا يُضاف للجروب قبل دفع العربون أو الدفعة الأولى.</div>' : ''}
    <div class="grid k4">
      <div class="kpi"><div class="n">${money(e.agreed_price)}</div><div class="l">السعر المتفق عليه (الأصلي ${money(e.list_price)})</div></div>
      <div class="kpi green"><div class="n">${money(b.paid)}</div><div class="l">المدفوع</div></div>
      <div class="kpi orange"><div class="n">${money(b.balance)}</div><div class="l">المتبقي</div></div>
      <div class="kpi red"><div class="n">${money(b.overdue)}</div><div class="l">المتأخر حتى اليوم</div></div></div>
    <div class="grid c2" style="margin-top:16px">
      <div class="card"><h3>بيانات التسجيل</h3>
        <form class="f" id="ef">
          <label class="full">الطالب<input disabled value="${esc(lead.full_name)} — ${esc(lead.phone)}"></label>
          <label class="full">البرنامج<select name="program_id">${programOpts(e.program_id)}</select></label>
          <label>الدفعة<select name="cohort_id"><option value="">—</option>${(cohorts || []).filter(c => c.program_id === e.program_id || c.id === e.cohort_id).map(c => `<option value="${c.id}" ${c.id === e.cohort_id ? 'selected' : ''}>${esc(c.title || '')} ${esc(c.start_date || '')}</option>`).join('')}</select></label>
          <label>الحالة<select name="status">${opts(L.enroll, e.status)}</select></label>
          <label>السعر الأصلي<input type="number" step="0.01" name="list_price" value="${esc(e.list_price)}"></label>
          <label>السعر المتفق عليه<input type="number" step="0.01" name="agreed_price" value="${esc(e.agreed_price)}"></label>
          <label>الخصم / المنحة<input name="scholarship" value="${esc(e.scholarship)}"></label>
          <label>البائع<select name="seller_id" ${isAdmin() ? '' : 'disabled'}>${staffOpts(e.seller_id)}</select></label>
          <label class="chk"><input type="checkbox" name="in_group" ${e.in_group ? 'checked' : ''}> أُضيف لجروب الواتساب</label>
          <label class="chk"><input type="checkbox" name="left_group" ${e.left_group ? 'checked' : ''}> غادر الجروب</label>
          <label class="full">ملاحظات<textarea name="notes">${esc(e.notes)}</textarea></label>
          <div class="full"><button class="btn primary">حفظ</button></div>
        </form></div>
      <div class="card"><h3>الأقساط</h3>
        ${table([
          { t: 'تاريخ الاستحقاق', f: r => esc(r.due_date) },
          { t: 'المبلغ', num: true, f: r => money(r.amount) },
          { t: 'ملاحظة', f: r => esc(r.note) },
          { t: '', f: r => `<button class="btn sm danger" data-di="${r.id}">حذف</button>` }
        ], inst || [])}
        <div class="actions" style="margin-top:8px"><button class="btn sm" id="addInst">+ قسط</button></div>
        <h3>الدفعات المستلمة</h3>
        ${table([
          { t: 'سند القبض', f: r => canVerify() ? `<a href="#/receipt/${r.id}"><b>${esc(r.receipt_no)}</b></a>` : esc(r.receipt_no) },
          { t: 'التاريخ', f: r => esc(r.paid_at) },
          { t: 'المبلغ', num: true, f: r => money(r.amount) },
          { t: 'الطريقة', f: r => esc(L.method[r.method]) },
          { t: 'المرجع', f: r => esc(r.reference) },
          { t: 'مؤكدة', f: r => r.verified ? '<span class="badge b-ok">مؤكدة</span>' : (canVerify() ? `<button class="btn green sm" data-v="${r.id}">تأكيد</button>` : '<span class="badge b-waiting">بانتظار التأكيد</span>') }
        ], pays || [])}
      </div></div>
    <div class="card"><h3>الشهادة</h3>
      <p class="muted">شروط الشهادة: سداد كامل المبلغ + الحضور + اجتياز الامتحان.</p>
      <form class="f" id="cf">
        <label class="full">الشهادة المطلوبة<select name="cert_body" ${canVerify() ? '' : 'disabled'}>${opts(L.cert, e.cert_body || (S.programs.find(p => p.id === e.program_id) || {}).cert_body || 'osia')}</select></label>
        <label class="chk"><input type="checkbox" name="attendance_ok" ${e.attendance_ok ? 'checked' : ''} ${canVerify() ? '' : 'disabled'}> أكمل الحضور</label>
        <label class="chk"><input type="checkbox" name="exam_passed" ${e.exam_passed ? 'checked' : ''} ${canVerify() ? '' : 'disabled'}> اجتاز الامتحان</label>
        <label>رقم الشهادة<input name="certificate_no" value="${esc(e.certificate_no)}" ${canVerify() ? '' : 'disabled'}></label>
        <label>تاريخ الإصدار<input type="date" name="certificate_issued_at" value="${esc(e.certificate_issued_at)}" ${canVerify() ? '' : 'disabled'}></label>
        ${canVerify() ? `<div class="full"><button class="btn primary">حفظ بيانات الشهادة</button> ${paidFull ? '' : '<span class="muted">لا يمكن تسجيل رقم الشهادة قبل سداد كامل المبلغ</span>'}</div>` : ''}
      </form></div>`;

  $('#ef').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = formData(ev.target);
    if (!isAdmin()) delete f.seller_id;
    f.list_price = Number(f.list_price || 0); f.agreed_price = Number(f.agreed_price || 0);
    const { error } = await sb.from('enrollments').update(f).eq('id', id);
    if (!fail(error)) { toast('تم الحفظ'); route(); }
  });
  $('#cf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = formData(ev.target);
    if (f.certificate_no && !paidFull) return toast('لا يمكن تسجيل رقم الشهادة قبل سداد كامل المبلغ', true);
    const { error } = await sb.from('enrollments').update({ cert_body: f.cert_body, attendance_ok: f.attendance_ok, exam_passed: f.exam_passed, certificate_no: f.certificate_no, certificate_issued_at: f.certificate_issued_at }).eq('id', id);
    if (!fail(error)) { toast('تم الحفظ'); route(); }
  });
  $('#pay').onclick = () => paymentForm(id, b);
  $('#addInst').onclick = () => modal('إضافة قسط', `
    <label>تاريخ الاستحقاق<input type="date" name="due_date" required value="${esc(addDays(today(), 30))}"></label>
    <label>المبلغ ($)<input type="number" step="0.01" min="0.01" name="amount" required></label>
    <label class="full">ملاحظة<input name="note"></label>`,
  async f => {
    f.enrollment_id = id; f.amount = Number(f.amount);
    const { error } = await sb.from('installments').insert(f);
    if (fail(error)) return false;
    route();
  });
  $$('[data-di]', main).forEach(x => x.onclick = async () => {
    if (!confirm('حذف هذا القسط؟')) return;
    const { error, count } = await sb.from('installments').delete({ count: 'exact' }).eq('id', x.dataset.di);
    if (fail(error)) return;
    if (!count) return toast('حذف الأقساط مسموح للإدارة فقط. عدّل المبلغ أو اطلب من الإدارة.', true);
    route();
  });
  $$('[data-v]', main).forEach(x => x.onclick = async () => {
    const { error } = await sb.from('payments').update({ verified: true }).eq('id', x.dataset.v);
    if (!fail(error)) { toast('تم التأكيد'); route(); }
  });
  if ($('#del')) $('#del').onclick = async () => {
    if (!confirm('حذف التسجيل مع أقساطه ودفعاته نهائيًا؟')) return;
    const { error } = await sb.from('enrollments').delete().eq('id', id);
    if (!fail(error)) { toast('تم الحذف'); location.hash = '#/enrollments'; }
  };
}

/* فاتورة جديدة مباشرة من بيانات الطالب (تنشئ العميل والتسجيل والأقساط معًا) */
function newInvoiceForm() {
  const form = modal('فاتورة جديدة', `
    <label>اسم الطالب *<input name="full_name" required></label>
    <label>الهاتف / واتساب *<input name="phone" required dir="ltr" placeholder="+962 7..."></label>
    <label>الدولة<input name="country"></label>
    <label>المصدر<select name="source">${opts(L.source, 'facebook')}</select></label>
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(null)}</select></label>
    <label>السعر الأصلي ($)<input type="number" step="0.01" min="0" name="list_price"></label>
    <label>نسبة الخصم %<input type="number" step="0.001" min="0" max="100" name="disc"></label>
    <label>المبلغ المطلوب ($) *<input type="number" step="0.01" min="0" name="agreed_price" required></label>
    <label>نوع الخصم / المنحة<input name="scholarship" placeholder="اختياري"></label>
    <label>عدد الدفعات<select name="parts"><option value="1">دفعة واحدة</option><option value="2">دفعتان</option></select></label>
    <label>تاريخ الاستحقاق (الدفعة الأولى)<input type="date" name="due1" value="${esc(addDays(today(), 30))}"></label>
    <label class="p2">مبلغ الدفعة الأولى ($)<input type="number" step="0.01" min="0" name="amount1" placeholder="تلقائي: النصف"></label>
    <label class="p2">تاريخ الدفعة الثانية<input type="date" name="due2" value="${esc(addDays(today(), 60))}"></label>
    <p class="muted full">رقم الفاتورة يصدر تلقائيًا بالتسلسل بعد آخر فاتورة، ولا يمكن تكراره أو تعديله.</p>`,
  async f => {
    const price = Number(f.agreed_price);
    if (!(price > 0)) { toast('أدخل المبلغ المطلوب', true); return false; }
    let leadId;
    const { data: found } = await sb.from('leads').select('id,full_name,country').eq('phone', f.phone).limit(1);
    if (found && found.length) {
      if (!confirm(`هذا الرقم مسجّل باسم "${found[0].full_name}". هل تريد إصدار الفاتورة على نفس الطالب؟`)) return false;
      leadId = found[0].id;
      await sb.from('leads').update({ status: 'reserved', program_id: f.program_id, country: found[0].country || f.country, updated_at: new Date().toISOString() }).eq('id', leadId);
    } else {
      const { data: nl, error: le } = await sb.from('leads').insert({ full_name: f.full_name, phone: f.phone, country: f.country, source: f.source, program_id: f.program_id, status: 'reserved' }).select('id').single();
      if (fail(le)) return false;
      leadId = nl.id;
    }
    const { data: en, error } = await sb.from('enrollments').insert({
      lead_id: leadId, program_id: f.program_id, seller_id: S.me.id,
      list_price: Number(f.list_price || price), agreed_price: price, scholarship: f.scholarship
    }).select('id,invoice_no').single();
    if (fail(error)) return false;
    let inst;
    if (f.parts === '2') {
      const a1 = f.amount1 ? Number(f.amount1) : Math.round(price / 2 * 100) / 100;
      inst = [{ enrollment_id: en.id, due_date: f.due1 || today(), amount: a1 }, { enrollment_id: en.id, due_date: f.due2 || addDays(today(), 60), amount: Math.round((price - a1) * 100) / 100 }].filter(i => i.amount > 0);
    } else inst = [{ enrollment_id: en.id, due_date: f.due1 || today(), amount: price }];
    fail((await sb.from('installments').insert(inst)).error);
    toast('تم إصدار الفاتورة ' + en.invoice_no);
    location.hash = '#/invoice/' + en.id;
  }, 'إصدار الفاتورة');
  const ps = $('select[name=program_id]', form), lp = $('input[name=list_price]', form), dc = $('input[name=disc]', form), ap = $('input[name=agreed_price]', form), parts = $('select[name=parts]', form);
  const r2 = n => Math.round(n * 100) / 100;
  ps.onchange = () => { const pp = S.programs.find(x => x.id === ps.value); if (pp && pp.list_price_usd) { lp.value = pp.list_price_usd; if (dc.value) ap.value = r2(lp.value * (1 - dc.value / 100)); } };
  dc.oninput = () => { if (lp.value && dc.value !== '') ap.value = r2(lp.value * (1 - dc.value / 100)); };
  ap.oninput = () => { if (lp.value && ap.value) dc.value = Math.round((1 - ap.value / lp.value) * 100000) / 1000; };
  lp.oninput = () => { if (dc.value !== '') ap.value = r2(lp.value * (1 - dc.value / 100)); };
  const tog = () => $$('.p2', form).forEach(x => { x.style.display = parts.value === '2' ? '' : 'none'; });
  parts.onchange = tog; tog();
}

async function viewInvoices(main) {
  const q0 = sessionStorage.getItem('invQ') || '';
  main.innerHTML = `<div class="head"><h1>الفواتير</h1><button class="btn primary" id="newInv">+ فاتورة جديدة</button></div>
    <div class="filters"><input id="q" placeholder="بحث برقم الفاتورة" value="${esc(q0)}"></div><div id="list"></div>`;
  const load = async () => {
    const qv = $('#q').value.trim(); sessionStorage.setItem('invQ', qv);
    let q = sb.from('enrollments').select('id,invoice_no,created_at,program_id,agreed_price,status,seller_id,leads(full_name,country)').not('invoice_no', 'like', 'OLD-%').order('created_at', { ascending: false }).limit(500);
    if (qv) q = q.ilike('invoice_no', `%${qv.replace(/[%,()]/g, '')}%`);
    const { data, error } = await q;
    if (fail(error)) return;
    const ids = data.map(r => r.id), bm = {};
    for (let i = 0; i < ids.length; i += 200) {
      const { data: bs } = await sb.from('enrollment_balances').select('enrollment_id,paid,balance').in('enrollment_id', ids.slice(i, i + 200));
      (bs || []).forEach(b => { bm[b.enrollment_id] = b; });
    }
    $('#list').innerHTML = table([
      { t: 'رقم الفاتورة', f: r => `<a href="#/invoice/${r.id}"><b>${esc(r.invoice_no)}</b></a>` },
      { t: 'التاريخ', f: r => esc(fdate(r.created_at)) },
      { t: 'الطالب', f: r => esc(r.leads?.full_name) },
      { t: 'الدولة', f: r => esc(r.leads?.country) },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'المبلغ', num: true, f: r => money(r.agreed_price) },
      { t: 'المدفوع', num: true, f: r => money((bm[r.id] || {}).paid) },
      { t: 'المتبقي', num: true, f: r => Number((bm[r.id] || {}).balance) > 0 ? `<span class="badge b-bad">${money(bm[r.id].balance)}</span>` : '<span class="badge b-ok">مدفوعة</span>' },
      { t: 'البائع', f: r => esc(staffName(r.seller_id)) }
    ], data, r => '#/invoice/' + r.id);
    bindRowLinks($('#list'));
  };
  let t; $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 350); });
  $('#newInv').onclick = newInvoiceForm;
  await load();
}

async function viewInvoice(main, id) {
  const [{ data: e, error }, { data: bal }, { data: pays }, { data: inst }] = await Promise.all([
    sb.from('enrollments').select('*, leads(full_name,phone,country,city)').eq('id', id).single(),
    sb.from('enrollment_balances').select('*').eq('enrollment_id', id).maybeSingle(),
    sb.from('payments').select('*').eq('enrollment_id', id).order('paid_at'),
    sb.from('installments').select('*').eq('enrollment_id', id).order('due_date')
  ]);
  if (fail(error)) return;
  const l = e.leads || {}, b = bal || { paid: 0, balance: e.agreed_price };
  const prog = S.programs.find(p => p.id === e.program_id) || {};
  const amount = Number(e.agreed_price || 0);
  const list = Math.max(Number(e.list_price || 0), amount);
  const discount = list - amount;
  const discPct = list > 0 ? discount / list * 100 : 0;
  const paid = Number(b.paid || 0), balance = Number(b.balance ?? amount);
  const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dmy = d => { if (!d) return '—'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
  const issue = String(e.created_at).slice(0, 10);
  const due = (b && b.next_due_date) || ((inst || []).length ? inst[0].due_date : addDays(issue, 30));
  const st = S.settings;
  const status = balance <= 0 ? { cls: 'paid', en: 'PAID', ar: 'مدفوعة' } : paid > 0 ? { cls: 'part', en: 'PARTIALLY PAID', ar: 'مدفوعة جزئيًا' } : { cls: 'unpaid', en: 'UNPAID', ar: 'غير مدفوعة' };
  const payLines = t => String(t || '').split('\n').filter(x => x.trim()).map(x => {
    const m = x.match(/^([A-Za-z ]{2,20}):\s*(.+)$/);
    return m ? `<div class="pl"><span class="k">${esc(m[1])}</span><span class="v">${esc(m[2])}</span></div>` : `<div class="pl one">${esc(x)}</div>`;
  }).join('');
  const contact = String(st.academy_contact || '').split('\n').filter(Boolean);
  const hd = (en, ar) => `<div class="h"><span>${en}</span><span class="har" dir="rtl">${ar}</span></div>`;
  const goodEn = n => n && /^[A-Za-z]/.test(n) && !/[()]/.test(n) && n.trim().split(/\s+/).length >= 2;
  const pdfName = `${e.invoice_no} - ${l.full_name}`;
  const waText = `مرحبًا ${l.full_name} 🌷\nفاتورة أكاديمية أوسيا رقم ${e.invoice_no}\nالبرنامج: ${prog.name_ar || ''}\nالمبلغ المطلوب: ${usd(amount)}${paid > 0 ? `\nالمدفوع: ${usd(paid)}\nالمتبقي: ${usd(balance)}` : ''}\nتاريخ الاستحقاق: ${dmy(due)}\n\nمرفق ملف الفاتورة PDF وفيه طرق الدفع.`;

  main.innerHTML = `<div class="actions no-print" style="margin-bottom:12px">
      <button class="btn primary" id="pdf">⬇ تنزيل PDF</button>
      <button class="btn" id="print">🖨 طباعة</button>
      ${l.phone ? `<button class="btn wa" id="wa">إرسال الفاتورة PDF واتساب</button>` : ''}
      ${balance > 0 ? '<button class="btn green" id="payInv">✔ الطالب دفع — إصدار سند قبض</button>' : ''}
      <a class="btn" href="#/enrollment/${e.id}">رجوع</a></div>
    <p class="muted no-print" id="wahint">زر واتساب: على الهاتف تفتح قائمة المشاركة ومعها ملف الفاتورة، فاختر واتساب ثم الطالب. على الكمبيوتر يُنزَّل الملف وتُفتح محادثة الطالب، فاسحب الملف إلى المحادثة وأرسله.</p>
  <div class="iv" dir="ltr">
    <header class="iv-head">
      <div class="iv-shape"></div>
      <div class="iv-brand">
        <img class="iv-logo" src="img/logo.png?v=1" alt="OSIA">
        <div><div class="iv-org">Open Skies International Academy</div>
          <div class="iv-org-ar" dir="rtl">${esc(st.academy_name_ar || 'أكاديمية أوسيا')}</div>
          <div class="iv-contact">${contact.map(c => `<span>${esc(c)}</span>`).join('')}<span>osia-edu.com</span></div></div>
      </div>
      <div class="iv-title"><div class="t">INVOICE</div><div class="ar" dir="rtl">فاتورة</div><div class="no">${esc(e.invoice_no)}</div></div>
    </header>

    <section class="iv-info">
      <div class="iv-card">
        ${hd('BILLED TO', 'بيانات الطالب')}
        <div class="name" dir="auto">${esc(l.full_name)}</div>
        ${l.country || l.city ? `<div class="line" dir="auto">${esc([l.country, l.city].filter(Boolean).join(' - '))}</div>` : ''}
        <div class="line"><bdi dir="ltr">${esc(l.phone)}</bdi></div>
      </div>
      <div class="iv-card">
        ${hd('INVOICE DETAILS', 'تفاصيل الفاتورة')}
        <div class="kv"><span>Invoice No.</span><b>${esc(e.invoice_no)}</b></div>
        <div class="kv"><span>Issue Date</span><b>${dmy(issue)}</b></div>
        <div class="kv"><span>Due Date</span><b>${balance <= 0 ? '—' : dmy(due)}</b></div>
        <div class="kv"><span>Status</span><b class="iv-badge ${status.cls}">${status.en}</b></div>
      </div>
    </section>

    <table class="iv-table">
      <thead><tr><th class="c">#</th><th class="l">Program / Description</th><th class="c">Qty</th><th class="r">Price</th><th class="r">Discount</th><th class="r">Amount</th></tr></thead>
      <tbody><tr>
        <td class="c">1</td>
        <td class="l"><div class="pn" dir="rtl">${esc(prog.name_ar || '—').replace(/\(([A-Za-z0-9 &;\/\-\.]+)\)/g, '<bdi dir="ltr" class="nw">($1)</bdi>')}</div>${goodEn(prog.name_en) ? `<div class="pa">${esc(prog.name_en)}</div>` : ''}
          ${e.scholarship ? `<div class="ps" dir="auto">${esc(e.scholarship)}</div>` : ''}</td>
        <td class="c">1</td>
        <td class="r">${usd(list)}</td>
        <td class="r">${discount > 0 ? `-${usd(discount)}<div class="pct">${discPct.toFixed(2).replace(/\.00$/, '')}%</div>` : '—'}</td>
        <td class="r b">${usd(amount)}</td>
      </tr></tbody>
    </table>

    <section class="iv-sum-row">
      <div class="iv-left">
        ${(inst || []).length > 1 ? `<div class="iv-mini">${hd('PAYMENT SCHEDULE', 'جدول الدفعات')}
          ${inst.map((i, n) => `<div class="kv"><span>Installment ${n + 1} · ${dmy(i.due_date)}</span><b>${usd(i.amount)}</b></div>`).join('')}</div>` : ''}
        ${(pays || []).length ? `<div class="iv-mini">${hd('PAYMENTS RECEIVED', 'الدفعات المستلمة')}
          ${pays.map(p => `<div class="kv"><span><a class="rcl" href="#/receipt/${p.id}">${esc(p.receipt_no)}</a> · ${dmy(p.paid_at)}</span><b>${usd(p.amount)}</b></div>`).join('')}</div>` : ''}
      </div>
      <div class="iv-sum">
        <div class="kv"><span>Subtotal</span><b>${usd(list)}</b></div>
        ${discount > 0 ? `<div class="kv disc"><span>Discount</span><b>-${usd(discount)}</b></div>` : ''}
        <div class="kv total"><span>Total</span><b>${usd(amount)}</b></div>
        ${paid > 0 ? `<div class="kv"><span>Paid</span><b>-${usd(paid)}</b></div>` : ''}
        <div class="kv due"><span>Balance Due</span><b>${usd(Math.max(balance, 0))}</b></div>
      </div>
    </section>

    <section class="iv-pay">
      <div class="iv-pay-title"><span>PAYMENT METHODS</span><span class="har" dir="rtl">طرق الدفع</span></div>
      <div class="iv-pay-grid">
        <div class="iv-pay-card"><div class="h"><span><span class="n">1</span> Bank Transfer</span><span class="har" dir="rtl">حوالة بنكية</span></div>${payLines(st.invoice_pay_bank)}</div>
        <div class="iv-pay-card"><div class="h"><span><span class="n">2</span> Money Transfer</span><span class="har" dir="rtl">حوالة مالية</span></div>${payLines(st.invoice_pay_transfer)}</div>
      </div>
      <div class="iv-note" dir="rtl">يرجى ذكر رقم الفاتورة <b dir="ltr">${esc(e.invoice_no)}</b> عند التحويل، وإرسال صورة الإيصال على واتساب لتأكيد الدفع.</div>
    </section>

    <footer class="iv-foot">
      <div class="thanks">Thank you for choosing OSIA</div><div class="thanks-ar" dir="rtl">شكرًا لاختياركم أكاديمية أوسيا</div>
      ${st.invoice_footer && !/شكر/.test(st.invoice_footer) ? `<div class="small" dir="auto">${esc(st.invoice_footer)}</div>` : ''}
      <div class="small">This invoice was generated electronically and is valid without a signature.</div>
    </footer>
  </div>`;
  bindDocActions({ node: $('.iv'), fileName: `OSIA-${e.invoice_no}.pdf`, printTitle: pdfName, phone: l.phone, waText });
  if ($('#payInv')) $('#payInv').onclick = () => paymentForm(e.id, b);
}


/* تنزيل الفاتورة ملف PDF مباشرة: المتصفح نفسه يرسم النص (html-to-image)
   فيبقى العربي سليمًا، ثم توضع الصورة في صفحة A4 (jsPDF). */
const loadScript = src => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s);
});
// خط Cairo مضمَّن داخل الصورة (وإلا يُرسم بخط بديل أعرض فتتراكب الكلمات)
let fontCssP = null;
function embeddedFontCss() {
  return fontCssP ||= (async () => {
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].find(l => /fonts\.googleapis\.com/.test(l.href));
    if (!link) return '';
    let css = await fetch(link.href).then(r => r.text());
    const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]))];
    const toData = u => fetch(u).then(r => r.blob()).then(b => new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }));
    const datas = await Promise.all(urls.map(toData));
    urls.forEach((u, i) => { css = css.split(u).join(datas[i]); });
    return css;
  })().catch(err => { console.error(err); fontCssP = null; return ''; });
}

async function makeInvoicePdf(node) {
  await Promise.all([
    loadScript('https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js'),
    loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'),
  ]);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const W = 794, H = node.scrollHeight;
  const fontEmbedCSS = await embeddedFontCss();
  const opts = { pixelRatio: 2, width: W, backgroundColor: '#ffffff', cacheBust: true, ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
    style: { width: W + 'px', maxWidth: W + 'px', margin: '0', boxShadow: 'none' } };
  await window.htmlToImage.toPng(node, opts); // تسخين أول (تحميل الخطوط والصور)
  const img = await window.htmlToImage.toPng(node, opts);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pw = 210, ph = 297, h = H * pw / W;
  if (h <= ph) pdf.addImage(img, 'PNG', 0, 0, pw, h);
  else { const k = ph / h; pdf.addImage(img, 'PNG', (pw - pw * k) / 2, 0, pw * k, ph); }
  return pdf.output('blob');
}
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}


/* ---------------------------------------------------------------------
   الحسابات الإعلانية (للإدارة فقط): البرنامج، الصرف اليومي، الرصيد
   --------------------------------------------------------------------- */
async function viewAdAccounts(main) {
  const [{ data: rows, error }, { data: logs }] = await Promise.all([
    sb.from('ad_accounts').select('*').order('active', { ascending: false }).order('name'),
    sb.from('ad_account_log').select('log_date,daily_spend').gte('log_date', today().slice(0, 7) + '-01')
  ]);
  if (error) {
    main.innerHTML = `<div class="warn">جدول الحسابات الإعلانية غير موجود بعد في قاعدة البيانات. شغّل ملف <b>supabase/03_ad_accounts.sql</b> في Supabase.<br><small>${esc(error.message)}</small></div>`;
    return;
  }
  const act = rows.filter(r => r.active);
  const sum = (a, k) => a.reduce((s, r) => s + Number(r[k] || 0), 0);
  const daysLeft = r => Number(r.daily_spend) > 0 ? Number(r.balance) / Number(r.daily_spend) : null;
  const low = act.filter(r => { const d = daysLeft(r); return d !== null && d < 3; });
  const monthSpend = sum(logs || [], 'daily_spend');
  const ago = t => { if (!t) return '—'; const d = Math.floor((Date.now() - new Date(t)) / 864e5); return d <= 0 ? 'اليوم' : d === 1 ? 'أمس' : `قبل ${d} أيام`; };
  const left = r => {
    const d = daysLeft(r);
    if (d === null) return '<span class="muted">—</span>';
    const cls = d < 3 ? 'b-bad' : d < 7 ? 'b-waiting' : 'b-ok';
    return `<span class="badge ${cls}">${d < 1 ? 'أقل من يوم' : Math.floor(d) + ' يوم'}</span>`;
  };
  main.innerHTML = `<div class="head"><h1>الحسابات الإعلانية (${rows.length})</h1><button class="btn primary" id="add">+ حساب إعلاني</button></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${money(sum(act, 'daily_spend'))}</div><div class="l">الصرف اليومي لكل الحسابات الفعّالة</div></div>
      <div class="kpi green"><div class="n">${money(sum(act, 'balance'))}</div><div class="l">مجموع الأرصدة المتبقية</div></div>
      <div class="kpi ${low.length ? 'red' : ''}"><div class="n">${low.length}</div><div class="l">حسابات رصيدها يكفي أقل من 3 أيام</div></div>
      <div class="kpi orange"><div class="n">${money(monthSpend)}</div><div class="l">الصرف المسجّل هذا الشهر</div></div>
    </div>
    <p class="muted">اضغط «تحديث» كل يوم لتسجيل الصرف والرصيد. كل تحديث يُحفظ في سجل الحساب، وتحديث اليوم نفسه مرة ثانية يستبدل الأول.</p>
    <div class="filters"><input id="adq" type="search" placeholder="🔍 ابحث باسم الحساب أو الدورة أو الدبلوم" style="min-width:320px"> <span class="muted" id="adn"></span></div>
    ${table([
      { t: 'الحساب', f: r => `<b dir="ltr">${esc(r.name)}</b>${r.active ? '' : ' <span class="badge b-bad">متوقف</span>'}` },
      { t: 'الدورة / الدبلوم الحالي', f: r => esc(r.program_id ? progName(r.program_id) : '—') },
      { t: 'الصرف اليومي', num: true, f: r => money(r.daily_spend) },
      { t: 'الرصيد المتبقي', num: true, f: r => money(r.balance) },
      { t: 'يكفي لمدة', f: left },
      { t: 'آخر تحديث', f: r => ago(r.updated_at) },
      { t: 'ملاحظات', f: r => esc(r.notes || '') },
      { t: '', f: r => `<button class="btn sm primary" data-up="${r.id}">تحديث</button> <button class="btn sm" data-log="${r.id}">السجل</button> <button class="btn sm" data-edit="${r.id}">تعديل</button>` }
    ], rows)}`;

  // ===== تكلفة التسجيل: صرف الإعلانات مقابل العملاء والتسجيلات لكل برنامج =====
  const AF = S.adCostF || (S.adCostF = { from: today().slice(0, 8) + '01', to: today() });
  const costBox = document.createElement('div');
  costBox.innerHTML = `<h2 style="margin-top:22px">تكلفة التسجيل لكل برنامج</h2>
    <div class="filters"><label>من <input type="date" id="acFrom" value="${esc(AF.from)}"></label><label>إلى <input type="date" id="acTo" value="${esc(AF.to)}"></label>
      <button class="btn sm" id="acMonth">هذا الشهر</button><button class="btn sm" id="acLast">الشهر الماضي</button></div>
    <div id="acBody"><div class="empty">جارٍ الحساب…</div></div>`;
  main.appendChild(costBox);
  const setAF = (a, b2) => { AF.from = a; AF.to = b2; route(); };
  $('#acFrom').onchange = ev => setAF(ev.target.value || AF.from, AF.to);
  $('#acTo').onchange = ev => setAF(AF.from, ev.target.value || AF.to);
  $('#acMonth').onclick = () => setAF(today().slice(0, 8) + '01', today());
  $('#acLast').onclick = () => { const f1 = addDays(today().slice(0, 8) + '01', -1); setAF(f1.slice(0, 8) + '01', f1); };
  (async () => {
    const toTs = addDays(AF.to, 1);
    const [{ data: lg }, { data: ens }, { data: lds }] = await Promise.all([
      sb.from('ad_account_log').select('account_id,program_id,daily_spend').gte('log_date', AF.from).lte('log_date', AF.to),
      sb.from('enrollments').select('program_id,agreed_price,status').not('invoice_no', 'like', 'OLD-%').gte('created_at', AF.from).lt('created_at', toTs),
      sb.from('leads').select('program_id').gte('created_at', AF.from).lt('created_at', toTs)
    ]);
    const P = {};
    const g = id => (P[id || '-'] ||= { id, spend: 0, leads: 0, regs: 0, rev: 0, acc: {} });
    (lg || []).forEach(x => { const o = g(x.program_id); o.spend += Number(x.daily_spend || 0); o.acc[x.account_id] = (o.acc[x.account_id] || 0) + Number(x.daily_spend || 0); });
    (ens || []).filter(x => !['refunded', 'withdrawn'].includes(x.status)).forEach(x => { const o = g(x.program_id); o.regs++; o.rev += Number(x.agreed_price || 0); });
    (lds || []).forEach(x => { if (x.program_id) g(x.program_id).leads++; });
    const progs = Object.values(P).filter(o => o.spend > 0 || o.regs > 0).sort((a, b2) => b2.spend - a.spend);
    // نصيب كل حساب من التسجيلات حسب نسبة صرفه على البرنامج
    const A = {};
    progs.forEach(o => Object.entries(o.acc).forEach(([aid, sp]) => {
      const x = (A[aid] ||= { spend: 0, regs: 0, progs: new Set() });
      x.spend += sp; x.regs += o.spend > 0 ? o.regs * sp / o.spend : 0; if (o.id) x.progs.add(o.id);
    }));
    const accRows = rows.filter(r => A[r.id]).map(r => ({ ...r, ...A[r.id] })).sort((a, b2) => (a.regs ? a.spend / a.regs : 1e9) - (b2.regs ? b2.spend / b2.regs : 1e9));
    const cpr = (sp, n) => !(sp > 0) ? '—' : n > 0 ? money(Math.round(sp / n * 100) / 100) : (sp > 0 ? '<span class="badge b-bad">لا تسجيلات</span>' : '—');
    const tot = progs.reduce((s2, o) => ({ spend: s2.spend + o.spend, regs: s2.regs + o.regs, rev: s2.rev + o.rev }), { spend: 0, regs: 0, rev: 0 });
    $('#acBody').innerHTML = `<div class="grid k4" style="margin-bottom:12px">
        <div class="kpi red"><div class="n">${money(tot.spend)}</div><div class="l">صرف الإعلانات المسجّل في الفترة</div></div>
        <div class="kpi"><div class="n">${tot.regs}</div><div class="l">تسجيلات جديدة</div></div>
        <div class="kpi orange"><div class="n">${cpr(tot.spend, tot.regs)}</div><div class="l">متوسط تكلفة التسجيل</div></div>
        <div class="kpi green"><div class="n">${tot.spend > 0 ? (Math.round(tot.rev / tot.spend * 10) / 10) + 'x' : '—'}</div><div class="l">العائد مقابل كل دولار إعلان (${money(tot.rev)} مبيعات)</div></div>
      </div>
      <p class="muted">الصرف هنا هو مجموع ما سجّلته بزر «تحديث» في الأيام المحددة، لذلك سجّل الصرف كل يوم حتى يكون الرقم دقيقًا. التسجيلات = الفواتير الجديدة في الفترة نفسها للبرنامج نفسه.</p>
      ${table([
        { t: 'البرنامج', f: o => o.id ? esc(progName(o.id)) : '<span class="muted">حساب بلا برنامج محدد</span>' },
        { t: 'الصرف', num: true, f: o => money(o.spend) },
        { t: 'عملاء جدد', num: true, f: o => o.leads },
        { t: 'تكلفة العميل', num: true, f: o => o.leads && o.spend > 0 ? money(Math.round(o.spend / o.leads * 100) / 100) : '—' },
        { t: 'تسجيلات', num: true, f: o => o.regs },
        { t: 'تكلفة التسجيل', num: true, f: o => cpr(o.spend, o.regs) },
        { t: 'المبيعات', num: true, f: o => money(o.rev) },
        { t: 'العائد', num: true, f: o => o.spend > 0 ? `<span class="badge ${o.rev >= o.spend * 2 ? 'b-ok' : o.rev >= o.spend ? 'b-waiting' : 'b-bad'}">${Math.round(o.rev / o.spend * 10) / 10}x</span>` : '—' }
      ], progs)}
      <h2>حسب الحساب الإعلاني</h2>
      ${table([
        { t: 'الحساب', f: r => `<b dir="ltr">${esc(r.name)}</b>` },
        { t: 'البرامج التي أعلن عنها', f: r => [...r.progs].map(id => esc(progName(id))).join('، ') || '—' },
        { t: 'الصرف', num: true, f: r => money(r.spend) },
        { t: 'نصيبه من التسجيلات', num: true, f: r => Math.round(r.regs * 10) / 10 },
        { t: 'تكلفة التسجيل', num: true, f: r => cpr(r.spend, r.regs) }
      ], accRows)}
      <p class="muted">إذا أعلن أكثر من حساب عن البرنامج نفسه، تُقسم تسجيلات البرنامج بينها حسب نسبة صرف كل حساب. الأرخص تكلفة في الأعلى.</p>`;
  })().catch(err => { console.error(err); $('#acBody').innerHTML = `<div class="warn">تعذّر حساب التكلفة: ${esc(err.message)}</div>`; });

  // ===== روابط التتبع + العملاء القادمون من كل حساب =====
  const trackBox = document.createElement('div');
  const base = location.origin + location.pathname.replace(/[^/]*$/, '') + 'register.html';
  trackBox.innerHTML = `<h2 style="margin-top:22px">روابط التتبع للإعلانات</h2>
    <p class="muted">اصنع رابطًا لكل إعلان وضعه في الإعلان (زر «سجّل الآن» أو في أول رسالة). من يسجّل من الرابط يدخل النظام وحده كعميل جديد، مع اسم الحساب الإعلاني والحملة، ويوزَّع تلقائيًا على موظف مبيعات.</p>
    <div class="card"><form class="f" id="lk">
      <label>الحساب الإعلاني<select name="a"><option value="">—</option>${rows.filter(r => r.active).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></label>
      <label>المنصة<select name="s">${opts({ facebook: 'فيسبوك', instagram: 'إنستغرام', whatsapp: 'واتساب', messenger: 'ماسنجر', other: 'أخرى' }, 'facebook')}</select></label>
      <label class="full">البرنامج (يظهر للعميل مباشرة)<select name="p">${programOpts(null, '— يختار العميل بنفسه —')}</select></label>
      <label class="full">اسم الحملة أو الإعلان (اختياري)<input name="c" placeholder="مثال: إعلان فيديو ديسمبر"></label>
      <div class="full"><input id="lkOut" readonly dir="ltr" style="width:100%;background:#f6f8fb">
        <div class="actions" style="margin-top:6px"><button type="button" class="btn primary" id="lkCopy">نسخ الرابط</button><a class="btn" id="lkOpen" target="_blank" rel="noopener">فتح النموذج</a></div></div>
    </form></div>
    <h2>العملاء القادمون من كل حساب (${esc(AF.from)} إلى ${esc(AF.to)})</h2>
    <div id="srcBody"><div class="empty">جارٍ الحساب…</div></div>`;
  main.appendChild(trackBox);
  const lk = $('#lk');
  const mk = () => {
    const f = formData(lk), u = new URLSearchParams();
    if (f.a) u.set('a', f.a); if (f.p) u.set('p', f.p); if (f.c) u.set('c', f.c); if (f.s && f.s !== 'facebook') u.set('s', f.s);
    const url = base + (u.toString() ? '?' + u : '');
    $('#lkOut').value = url; $('#lkOpen').href = url;
  };
  lk.addEventListener('input', mk); lk.addEventListener('change', mk); mk();
  $('#lkCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#lkOut').value); toast('تم نسخ الرابط'); } catch { $('#lkOut').select(); toast('انسخ الرابط يدويًا (Ctrl + C)'); } };
  (async () => {
    const toTs = addDays(AF.to, 1);
    const { data: ls } = await sb.from('leads').select('id,ad_account_id,status').not('ad_account_id', 'is', null).gte('created_at', AF.from).lt('created_at', toTs);
    const ids = (ls || []).map(x => x.id);
    let en = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await sb.from('enrollments').select('lead_id,agreed_price,status').in('lead_id', ids.slice(i, i + 200));
      en = en.concat((data || []).filter(x => !['refunded', 'withdrawn'].includes(x.status)));
    }
    const spendBy = {};
    const { data: lg } = await sb.from('ad_account_log').select('account_id,daily_spend').gte('log_date', AF.from).lte('log_date', AF.to);
    (lg || []).forEach(x => { spendBy[x.account_id] = (spendBy[x.account_id] || 0) + Number(x.daily_spend || 0); });
    const out = rows.map(r => {
      const mine = (ls || []).filter(x => x.ad_account_id === r.id), mids = new Set(mine.map(x => x.id));
      const e = en.filter(x => mids.has(x.lead_id));
      return { name: r.name, leads: mine.length, regs: e.length, rev: e.reduce((s2, x) => s2 + Number(x.agreed_price || 0), 0), spend: spendBy[r.id] || 0 };
    }).filter(x => x.leads || x.spend).sort((a, b2) => b2.leads - a.leads);
    $('#srcBody').innerHTML = out.length ? table([
      { t: 'الحساب', f: x => `<b dir="ltr">${esc(x.name)}</b>` },
      { t: 'عملاء جاؤوا منه', num: true, f: x => x.leads },
      { t: 'سجّلوا', num: true, f: x => x.regs },
      { t: 'نسبة التحويل', num: true, f: x => x.leads ? Math.round(x.regs * 100 / x.leads) + '%' : '—' },
      { t: 'الصرف', num: true, f: x => money(x.spend) },
      { t: 'تكلفة العميل', num: true, f: x => x.leads && x.spend ? money(Math.round(x.spend / x.leads * 100) / 100) : '—' },
      { t: 'تكلفة التسجيل', num: true, f: x => x.regs && x.spend ? money(Math.round(x.spend / x.regs * 100) / 100) : '—' },
      { t: 'المبيعات', num: true, f: x => money(x.rev) }
    ], out) : '<div class="empty">لا يوجد بعد عملاء مربوطون بحساب إعلاني في هذه الفترة. استخدم روابط التتبع، أو اختر الحساب الإعلاني في ملف العميل وفي التقرير اليومي.</div>';
  })().catch(err => { console.error(err); $('#srcBody').innerHTML = `<div class="warn">${esc(err.message)}</div>`; });

  const norm = t => String(t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  const adq = $('#adq');
  adq.oninput = () => {
    const q = norm(adq.value); let n = 0;
    $$('tbody tr', main.querySelector('.table-wrap')).forEach((tr, i) => {
      const r = rows[i];
      const hit = !q || norm(r.name + ' ' + (r.program_id ? progName(r.program_id) : '') + ' ' + (r.notes || '')).includes(q);
      tr.style.display = hit ? '' : 'none'; if (hit) n++;
    });
    $('#adn').textContent = q ? `${n} من ${rows.length}` : '';
  };
  adq.focus();
  $('#add').onclick = () => modal('حساب إعلاني جديد', `
    <label class="full">اسم الحساب *<input name="name" dir="ltr" required></label>
    <label class="full">الدورة / الدبلوم<select name="program_id">${programOpts(null, '— لا شيء الآن —')}</select></label>
    <label>الصرف اليومي ($)<input type="number" step="0.01" min="0" name="daily_spend" value="0"></label>
    <label>الرصيد الحالي ($)<input type="number" step="0.01" name="balance" value="0"></label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    f.daily_spend = Number(f.daily_spend || 0); f.balance = Number(f.balance || 0);
    const { error } = await sb.from('ad_accounts').insert(f);
    if (fail(error)) return false;
    toast('تمت إضافة الحساب'); route();
  });

  $$('[data-up]', main).forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.up);
    modal('تحديث ' + r.name, `
      <label class="full">الدورة / الدبلوم الذي يعلن عنه الآن<select name="program_id">${programOpts(r.program_id, '— لا شيء الآن —')}</select></label>
      <label>الصرف اليومي ($) *<input type="number" step="0.01" min="0" name="daily_spend" required value="${esc(r.daily_spend)}"></label>
      <label>الرصيد المتبقي ($) *<input type="number" step="0.01" name="balance" required value="${esc(r.balance)}"></label>
      <label>تاريخ التسجيل<input type="date" name="log_date" value="${esc(today())}"></label>
      <label class="full">ملاحظات<textarea name="notes">${esc(r.notes || '')}</textarea></label>`,
    async f => {
      const daily_spend = Number(f.daily_spend || 0), balance = Number(f.balance || 0);
      const { error: e1 } = await sb.from('ad_accounts').update({
        program_id: f.program_id, daily_spend, balance, notes: f.notes,
        updated_at: new Date().toISOString(), updated_by: S.me.id
      }).eq('id', r.id);
      if (fail(e1)) return false;
      const { error: e2 } = await sb.from('ad_account_log').upsert({
        account_id: r.id, log_date: f.log_date || today(), program_id: f.program_id, daily_spend, balance, notes: f.notes
      }, { onConflict: 'account_id,log_date' });
      if (fail(e2)) return false;
      toast('تم التحديث'); route();
    });
  });

  $$('[data-edit]', main).forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.edit);
    const form = modal('تعديل ' + r.name, `
      <label class="full">اسم الحساب *<input name="name" dir="ltr" required value="${esc(r.name)}"></label>
      <label class="chk full"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> الحساب فعّال</label>
      <div class="full"><button type="button" class="btn sm danger" id="delAcc">حذف الحساب وسجله</button></div>`,
    async f => {
      const { error } = await sb.from('ad_accounts').update({ name: f.name, active: f.active }).eq('id', r.id);
      if (fail(error)) return false;
      toast('تم الحفظ'); route();
    });
    $('#delAcc', form).onclick = async () => {
      if (!confirm(`حذف الحساب ${r.name} وكل سجله نهائيًا؟`)) return;
      const { error } = await sb.from('ad_accounts').delete().eq('id', r.id);
      if (fail(error)) return;
      form.closest('.modal-bg').remove(); toast('تم الحذف'); route();
    };
  });

  $$('[data-log]', main).forEach(b => b.onclick = async () => {
    const r = rows.find(x => x.id === b.dataset.log);
    const { data: h, error } = await sb.from('ad_account_log').select('*').eq('account_id', r.id).order('log_date', { ascending: false }).limit(120);
    if (fail(error)) return;
    const total = sum(h, 'daily_spend');
    const form = modal('سجل ' + r.name, `<div class="full">
      <p class="muted">عدد الأيام المسجّلة: ${h.length} — مجموع الصرف المسجّل: ${money(total)}</p>
      ${table([
        { t: 'التاريخ', f: x => esc(x.log_date) },
        { t: 'البرنامج', f: x => esc(x.program_id ? progName(x.program_id) : '—') },
        { t: 'الصرف اليومي', num: true, f: x => money(x.daily_spend) },
        { t: 'الرصيد', num: true, f: x => money(x.balance) },
        { t: 'ملاحظات', f: x => esc(x.notes || '') }
      ], h)}</div>`, () => true, 'إغلاق');
    $('[data-close]', form).remove();
  });
}


/* ---------------------------------------------------------------------
   التقرير اليومي للمبيعات: كل محادثة رد عليها الموظف ونتيجتها.
   الموظف يرى تقريره فقط (تحميه قاعدة البيانات)، والإدارة ترى الجميع.
   --------------------------------------------------------------------- */
const CHAT_RESULT = {
  registered: 'سجّل ودفع', reserved: 'حجز مقعد / وعد بالدفع', interested: 'مهتم — يحتاج متابعة',
  price: 'اعتراض على السعر', time: 'الموعد غير مناسب', info: 'استفسار فقط',
  no_reply: 'لم يرد', not_interested: 'غير مهتم', other: 'أخرى'
};
const CHAT_CLS = { registered: 'ok', reserved: 'reserved', interested: 'interested', price: 'waiting', time: 'waiting', info: 'contacted', no_reply: 'new', not_interested: 'bad', other: 'new' };
const chatBadge = r => `<span class="badge b-${CHAT_CLS[r] || 'new'}">${esc(CHAT_RESULT[r] || r)}</span>`;
const hhmm = t => t ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: CFG.TIMEZONE || 'Asia/Amman' }) : '';

// النتائج التي تحتاج متابعة: تُنشئ/تحدّث ملف العميل وتضع موعد متابعة يظهر في «مهامي اليوم»
const CHAT_FOLLOW = ['interested', 'price', 'time', 'reserved', 'info', 'no_reply'];
const CHAT_LEAD_STATUS = { interested: 'interested', price: 'interested', time: 'interested', reserved: 'reserved', info: 'contacted', no_reply: 'contacted', not_interested: 'not_interested' };
const CHAT_SOURCE = { whatsapp: 'whatsapp', messenger: 'messenger', instagram: 'instagram', call: 'other', other: 'other' };

async function linkChatToLead(f) {
  const digits = String(f.phone || '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  const tail = digits.slice(-9);
  const { data: found } = await sb.from('leads').select('id,status,program_id,full_name,ad_account_id').ilike('phone', `%${tail}%`).order('created_at', { ascending: false }).limit(1);
  let lead = found && found[0];
  const status = CHAT_LEAD_STATUS[f.result];
  const objection = f.result === 'price' ? 'price' : f.result === 'time' ? 'time' : null;
  if (!lead) {
    if (!CHAT_FOLLOW.includes(f.result)) return null;
    const ins = { full_name: f.contact_name, phone: f.phone, program_id: f.program_id, source: CHAT_SOURCE[f.channel] || 'other', status: status || 'contacted', owner_id: S.me.id, ad_account_id: f.ad_account_id };
    if (objection) ins.objection = objection;
    const { data, error } = await sb.from('leads').insert(ins).select('id').single();
    if (error) { console.error(error); return null; }
    lead = data;
  } else {
    const patch = {};
    if (status && !['enrolled'].includes(lead.status) && !(lead.status === 'reserved' && status !== 'not_interested')) patch.status = status;
    if (objection) patch.objection = objection;
    if (!lead.program_id && f.program_id) patch.program_id = f.program_id;
    if (!lead.ad_account_id && f.ad_account_id) patch.ad_account_id = f.ad_account_id;
    if (!lead.full_name && f.contact_name) patch.full_name = f.contact_name;
    if (Object.keys(patch).length) await sb.from('leads').update(patch).eq('id', lead.id);
  }
  await sb.from('follow_ups').insert({
    lead_id: lead.id, channel: f.channel, result: CHAT_RESULT[f.result], notes: f.notes,
    next_follow_up: f.result === 'not_interested' ? null : f.next_follow_up
  });
  return lead.id;
}

async function chatForm(c, onDone) {
  const isNew = !c.id;
  await adList();
  const form = modal(isNew ? 'محادثة جديدة' : 'تعديل المحادثة', `
    <label>نتيجة المحادثة *<select name="result" required>${opts(CHAT_RESULT, c.result, 'اختر النتيجة')}</select></label>
    <label>القناة<select name="channel">${opts(L.channel, c.channel || 'whatsapp')}</select></label>
    <label>اسم العميل<input name="contact_name" value="${esc(c.contact_name || '')}"></label>
    <label>الهاتف<input name="phone" dir="ltr" value="${esc(c.phone || '')}"></label>
    <label class="full">الدورة / الدبلوم الذي سأل عنه<select name="program_id">${programOpts(c.program_id, '— غير محدد —')}</select></label>
    <label>من أي إعلان جاء؟<select name="ad_account_id">${adOpts(c.ad_account_id)}</select></label>
    <label>التاريخ<input type="date" name="log_date" value="${esc(c.log_date || today())}"></label>
    ${isNew ? `<label id="nfWrap">موعد المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(addDays(today(), 1))}"></label>` : ''}
    <label class="full">ملاحظات<textarea name="notes" placeholder="مثال: سأل عن التقسيط، سيرد بعد الراتب">${esc(c.notes || '')}</textarea></label>
    ${isNew ? `<p class="muted full" id="nfHint">إذا كتبت الهاتف وكانت النتيجة تحتاج متابعة، يُضاف العميل تلقائيًا إلى «العملاء والمتابعات» ويظهر في «مهامي اليوم» بموعد المتابعة.</p>
      <label class="chk full"><input type="checkbox" name="again" checked> بعد الحفظ افتح محادثة جديدة مباشرة</label>` : ''}`,
  async f => {
    const again = f.again; delete f.again;
    if (isNew) {
      if (CHAT_FOLLOW.includes(f.result) && !f.phone && !confirm('لم تكتب رقم الهاتف، لذلك لن يُضاف العميل إلى المتابعات. هل تريد الحفظ هكذا؟')) return false;
      if (f.phone) f.lead_id = await linkChatToLead(f);
      f.ad_account_id = f.ad_account_id || null;
      if (!CHAT_FOLLOW.includes(f.result)) f.next_follow_up = null;
    }
    const q = isNew ? sb.from('chat_logs').insert(f) : sb.from('chat_logs').update(f).eq('id', c.id);
    const { error } = await q;
    if (fail(error)) return false;
    toast(f.lead_id ? 'تم الحفظ، وأُضيف العميل إلى المتابعات' : 'تم الحفظ');
    onDone();
    if (isNew && again) setTimeout(() => chatForm({ channel: f.channel, program_id: f.program_id, log_date: f.log_date }, onDone), 50);
  });
  if (isNew) {
    const sel = $('select[name=result]', form), wrap = $('#nfWrap', form);
    const sync = () => { wrap.style.display = !sel.value || CHAT_FOLLOW.includes(sel.value) ? '' : 'none'; };
    sel.addEventListener('change', sync); sync();
  }
  return form;
}

function chatSummary(rows) {
  const n = k => rows.filter(r => r.result === k).length;
  const good = n('registered') + n('reserved');
  return `<div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${rows.length}</div><div class="l">محادثات تم الرد عليها</div></div>
      <div class="kpi green"><div class="n">${good}</div><div class="l">سجّل أو حجز</div></div>
      <div class="kpi orange"><div class="n">${n('interested')}</div><div class="l">مهتم يحتاج متابعة</div></div>
      <div class="kpi"><div class="n">${rows.length ? Math.round(good * 100 / rows.length) : 0}%</div><div class="l">نسبة التحويل</div></div>
    </div>
    <div class="table-wrap" style="margin-bottom:12px"><table><thead><tr>${Object.values(CHAT_RESULT).map(v => `<th class="num">${esc(v)}</th>`).join('')}</tr></thead>
      <tbody><tr>${Object.keys(CHAT_RESULT).map(k => `<td class="num">${n(k)}</td>`).join('')}</tr></tbody></table></div>`;
}

function chatTable(rows, withStaff) {
  return table([
    ...(withStaff ? [{ t: 'الموظف', f: r => esc(staffName(r.staff_id)) }] : []),
    { t: 'التاريخ', f: r => `${esc(r.log_date)} <span class="muted">${hhmm(r.created_at)}</span>` },
    { t: 'العميل', f: r => (r.lead_id ? `<a href="#/lead/${r.lead_id}">${esc(r.contact_name || 'ملف العميل')}</a>` : esc(r.contact_name || '—')) + (r.phone ? `<br><span class="muted" dir="ltr">${esc(r.phone)}</span>` : '') },
    { t: 'القناة', f: r => esc(L.channel[r.channel] || r.channel) },
    { t: 'البرنامج', f: r => esc(r.program_id ? progName(r.program_id) : '—') },
    { t: 'النتيجة', f: r => chatBadge(r.result) },
    { t: 'ملاحظات', f: r => esc(r.notes || '') },
    { t: '', f: r => `<button class="btn sm" data-ce="${r.id}">تعديل</button> <button class="btn sm danger" data-cd="${r.id}">حذف</button>` }
  ], rows);
}

function bindChatRows(main, rows) {
  $$('[data-ce]', main).forEach(b => b.onclick = () => chatForm(rows.find(r => r.id === b.dataset.ce), route));
  $$('[data-cd]', main).forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذه المحادثة من التقرير؟')) return;
    const { error } = await sb.from('chat_logs').delete().eq('id', b.dataset.cd);
    if (!fail(error)) route();
  });
}

// صفحة الموظف: تقريري اليومي (يرى محادثاته فقط)
async function viewMyDaily(main) {
  const F = S.myDaily || (S.myDaily = { from: today(), to: today() });
  const { data: rows, error } = await sb.from('chat_logs').select('*').eq('staff_id', S.me.id)
    .gte('log_date', F.from).lte('log_date', F.to).order('created_at', { ascending: false }).limit(1000);
  if (error) { main.innerHTML = `<div class="warn">التقرير اليومي غير مفعّل بعد في قاعدة البيانات (ملف supabase/04_chat_reports.sql).<br><small>${esc(error.message)}</small></div>`; return; }
  main.innerHTML = `<div class="head"><h1>تقريري اليومي</h1><button class="btn primary" id="addChat">+ محادثة رددت عليها</button></div>
    <div class="filters">
      <label>من <input type="date" id="dFrom" value="${esc(F.from)}"></label>
      <label>إلى <input type="date" id="dTo" value="${esc(F.to)}"></label>
      <button class="btn sm" id="dToday">اليوم</button><button class="btn sm" id="dYest">أمس</button>
    </div>
    <p class="muted">سجّل كل محادثة ترد عليها ونتيجتها. هذا التقرير تراه أنت والإدارة فقط، ولا يراه باقي الموظفين.</p>
    ${chatSummary(rows)}
    ${chatTable(rows, false)}`;
  const set = (a, b) => { F.from = a; F.to = b; route(); };
  $('#dFrom').onchange = e => set(e.target.value || today(), F.to < e.target.value ? e.target.value : F.to);
  $('#dTo').onchange = e => set(F.from, e.target.value || today());
  $('#dToday').onclick = () => set(today(), today());
  $('#dYest').onclick = () => { const y = addDays(today(), -1); set(y, y); };
  $('#addChat').onclick = () => chatForm({}, route);
  bindChatRows(main, rows);
}

// صفحة الإدارة: تقارير كل الموظفين
async function viewAdminDaily(main) {
  const F = S.admDaily || (S.admDaily = { from: today(), to: today(), staff: '' });
  let q = sb.from('chat_logs').select('*').gte('log_date', F.from).lte('log_date', F.to);
  if (F.staff) q = q.eq('staff_id', F.staff);
  const { data: rows, error } = await q.order('created_at', { ascending: false }).limit(3000);
  if (error) { main.innerHTML = `<div class="warn">التقرير اليومي غير مفعّل بعد في قاعدة البيانات (ملف supabase/04_chat_reports.sql).<br><small>${esc(error.message)}</small></div>`; return; }
  const ids = [...new Set([...S.staff.filter(s => s.active && s.role === 'sales').map(s => s.id), ...rows.map(r => r.staff_id)])]
    .filter(id => !F.staff || id === F.staff);
  const per = ids.map(id => {
    const mine = rows.filter(r => r.staff_id === id);
    const n = k => mine.filter(r => r.result === k).length;
    return { id, total: mine.length, good: n('registered') + n('reserved'), n };
  }).sort((a, b) => b.total - a.total);
  main.innerHTML = `<div class="head"><h1>التقارير اليومية للمبيعات</h1></div>
    <div class="filters">
      <label>من <input type="date" id="dFrom" value="${esc(F.from)}"></label>
      <label>إلى <input type="date" id="dTo" value="${esc(F.to)}"></label>
      <button class="btn sm" id="dToday">اليوم</button><button class="btn sm" id="dYest">أمس</button><button class="btn sm" id="dWeek">آخر 7 أيام</button>
      <select id="dStaff">${staffOpts(F.staff, 'كل الموظفين')}</select>
    </div>
    ${chatSummary(rows)}
    <h2>حسب الموظف</h2>
    ${table([
      { t: 'الموظف', f: r => `<b>${esc(staffName(r.id))}</b>` },
      { t: 'المحادثات', num: true, f: r => r.total || '<span class="badge b-bad">0 لم يسجّل</span>' },
      ...Object.keys(CHAT_RESULT).map(k => ({ t: CHAT_RESULT[k], num: true, f: r => r.n(k) || '' })),
      { t: 'التحويل', num: true, f: r => r.total ? Math.round(r.good * 100 / r.total) + '%' : '—' },
      { t: '', f: r => `<button class="btn sm" data-only="${r.id}">التفاصيل</button>` }
    ], per)}
    <h2>كل المحادثات (${rows.length})</h2>
    ${chatTable(rows, true)}`;
  const set = (a, b) => { F.from = a; F.to = b; route(); };
  $('#dFrom').onchange = e => set(e.target.value || today(), F.to < e.target.value ? e.target.value : F.to);
  $('#dTo').onchange = e => set(F.from, e.target.value || today());
  $('#dToday').onclick = () => set(today(), today());
  $('#dYest').onclick = () => { const y = addDays(today(), -1); set(y, y); };
  $('#dWeek').onclick = () => set(addDays(today(), -6), today());
  $('#dStaff').onchange = e => { F.staff = e.target.value; route(); };
  $$('[data-only]', main).forEach(b => b.onclick = () => { F.staff = b.dataset.only; route(); });
  bindChatRows(main, rows);
}


/* ---------------------------------------------------------------------
   أدوات مشتركة لملفات PDF (الفاتورة وسند القبض): تنزيل، طباعة، واتساب
   --------------------------------------------------------------------- */
function bindDocActions({ node, fileName, printTitle, phone, waText }) {
  $('#print').onclick = () => {
    const t = document.title; document.title = printTitle;
    window.print(); setTimeout(() => { document.title = t; }, 1500);
  };
  // نجهّز الملف مسبقًا في الخلفية حتى يعمل زر المشاركة فورًا عند الضغط
  let pdfP = null;
  const getPdf = () => (pdfP ||= makeInvoicePdf(node).catch(err => { pdfP = null; throw err; }));
  setTimeout(() => getPdf().catch(() => {}), 300);
  const busy = async (b, fn) => {
    const label = b.textContent; b.disabled = true; b.textContent = '⏳ جارٍ تجهيز الملف...';
    try { await fn(); }
    catch (err) { if (err && err.name === 'AbortError') return; console.error(err); toast('تعذّر إنشاء الملف، استخدم زر الطباعة واختر حفظ PDF', true); }
    finally { b.disabled = false; b.textContent = label; }
  };
  $('#pdf').onclick = ev => busy(ev.currentTarget, async () => saveBlob(await getPdf(), fileName));
  const wa = $('#wa');
  if (wa) wa.onclick = ev => {
    const mobile = matchMedia('(pointer:coarse)').matches;
    // على الكمبيوتر نفتح نافذة المحادثة فورًا (قبل الانتظار) حتى لا يحجبها المتصفح
    const win = mobile ? null : window.open('about:blank', '_blank');
    busy(ev.currentTarget, async () => {
      const blob = await getPdf();
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: waText });
        return;
      }
      saveBlob(blob, fileName);
      const url = waLink(phone, waText);
      if (win) win.location.href = url; else window.open(url, '_blank');
      toast(`نُزّل الملف ${fileName}. اسحبه إلى محادثة الطالب في واتساب وأرسله.`);
    }).catch(() => {});
  };
}

const usd2 = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy2 = d => { if (!d) return '—'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };

// المبلغ بالكلمات (إنجليزي) للسند
function amountWords(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const t = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const w = x => x < 20 ? a[x] : x < 100 ? t[Math.floor(x / 10)] + (x % 10 ? '-' + a[x % 10] : '')
    : x < 1000 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' and ' + w(x % 100) : '')
    : w(Math.floor(x / 1000)) + ' Thousand' + (x % 1000 ? (x % 1000 < 100 ? ' and ' : ' ') + w(x % 1000) : '');
  const d = Math.floor(Number(n) || 0), c = Math.round(((Number(n) || 0) - d) * 100);
  return (d ? w(d) : 'Zero') + ' US Dollar' + (d === 1 ? '' : 's') + (c ? ' and ' + w(c) + ' Cent' + (c === 1 ? '' : 's') : '') + ' Only';
}

/* تسجيل دفعة (مشترك بين صفحة التسجيل وصفحة الفاتورة). بعد الحفظ يفتح سند القبض */
function paymentForm(enrollmentId, b) {
  const suggest = Number(b.overdue) > 0 ? b.overdue : (Number(b.balance) > 0 ? b.balance : '');
  modal('تسجيل دفعة مستلمة', `
    <label>المبلغ بالدولار *<input type="number" step="0.01" min="0.01" name="amount" required value="${esc(suggest)}"></label>
    <label>طريقة الدفع<select name="method">${opts(L.method, 'bank')}</select></label>
    <label>تاريخ الدفع<input type="date" name="paid_at" value="${esc(today())}"></label>
    <label>رقم الحوالة / المرجع<input name="reference"></label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>
    ${canVerify() ? '<label class="chk full"><input type="checkbox" name="verified" checked> تم التأكد من وصول المبلغ</label>' : '<p class="muted full">سيتم تأكيد الدفعة من براءة أو الإدارة بعد التحقق من وصولها.</p>'}
    ${canVerify() ? '<p class="muted full">بعد الحفظ يُفتح <b>سند القبض</b> جاهزًا للتنزيل والإرسال للطالب.</p>' : ''}`,
  async f => {
    f.enrollment_id = enrollmentId; f.amount = Number(f.amount);
    if (!canVerify()) delete f.verified;
    const { data, error } = await sb.from('payments').insert(f).select('id').single();
    if (fail(error)) return false;
    toast('تم تسجيل الدفعة');
    if (canVerify() && data) location.hash = '#/receipt/' + data.id; else route();
  }, 'حفظ وإصدار سند القبض');
}

/* سند القبض بشعار أوسيا */
async function viewReceipt(main, payId) {
  if (!canVerify()) { main.innerHTML = '<div class="warn">سند القبض متاح للإدارة وبراءة فقط.</div>'; return; }
  const { data: p, error } = await sb.from('payments').select('*').eq('id', payId).single();
  if (fail(error)) return;
  const [{ data: e }, { data: pays }, { data: inst }] = await Promise.all([
    sb.from('enrollments').select('*, leads(full_name,phone,country,city)').eq('id', p.enrollment_id).single(),
    sb.from('payments').select('id,amount,paid_at,created_at,receipt_no').eq('enrollment_id', p.enrollment_id).order('paid_at').order('created_at'),
    sb.from('installments').select('*').eq('enrollment_id', p.enrollment_id).order('due_date')
  ]);
  const l = e.leads || {}, st = S.settings;
  const prog = S.programs.find(x => x.id === e.program_id) || {};
  const total = Number(e.agreed_price || 0);
  // المدفوع حتى هذا السند (وليس حتى اليوم) حتى يبقى السند صحيحًا عند إعادة طباعته لاحقًا
  const idx = (pays || []).findIndex(x => x.id === p.id);
  const upto = (pays || []).slice(0, idx + 1);
  const before = upto.slice(0, -1).reduce((s, x) => s + Number(x.amount), 0);
  const paidNow = before + Number(p.amount);
  const remain = Math.max(total - paidNow, 0);
  const full = remain <= 0.004;
  // القسط القادم: أول قسط لم يغطّه المدفوع
  let acc = 0, nextDue = null;
  for (const i of inst || []) { acc += Number(i.amount); if (acc > paidNow + 0.004) { nextDue = i.due_date; break; } }
  const contact = String(st.academy_contact || '').split('\n').filter(Boolean);
  const hd = (en, ar) => `<div class="h"><span>${en}</span><span class="har" dir="rtl">${ar}</span></div>`;
  const goodEn = n => n && /^[A-Za-z]/.test(n) && !/[()]/.test(n) && n.trim().split(/\s+/).length >= 2;
  const waText = `مرحبًا ${l.full_name} 🌷\nسند قبض من أكاديمية أوسيا رقم ${p.receipt_no}\nاستلمنا منكم: ${usd2(p.amount)}\nعن: ${prog.name_ar || ''}\n` +
    (full ? 'تم سداد كامل المبلغ، شكرًا لكم ✅' : `المدفوع حتى الآن: ${usd2(paidNow)}\nالمتبقي: ${usd2(remain)}${nextDue ? `\nموعد الدفعة القادمة: ${dmy2(nextDue)}` : ''}`) +
    '\n\nمرفق ملف السند PDF.';

  main.innerHTML = `<div class="actions no-print" style="margin-bottom:12px">
      <button class="btn primary" id="pdf">⬇ تنزيل PDF</button>
      <button class="btn" id="print">🖨 طباعة</button>
      ${l.phone ? `<button class="btn wa" id="wa">إرسال السند PDF واتساب</button>` : ''}
      ${isAdmin() ? `<a class="btn" href="#/invoice/${e.id}">الفاتورة</a>` : ''}
      <a class="btn" href="#/enrollment/${e.id}">رجوع</a></div>
    ${p.verified ? '' : '<div class="warn no-print">هذه الدفعة لم تُؤكَّد بعد. تأكد من وصول المبلغ قبل إرسال السند للطالب.</div>'}
  <div class="iv rc" dir="ltr">
    <header class="iv-head">
      <div class="iv-shape"></div>
      <div class="iv-brand">
        <img class="iv-logo" src="img/logo.png?v=1" alt="OSIA">
        <div><div class="iv-org">Open Skies International Academy</div>
          <div class="iv-org-ar" dir="rtl">${esc(st.academy_name_ar || 'أكاديمية أوسيا')}</div>
          <div class="iv-contact">${contact.map(c => `<span>${esc(c)}</span>`).join('')}<span>osia-edu.com</span></div></div>
      </div>
      <div class="iv-title"><div class="t">RECEIPT</div><div class="ar" dir="rtl">سند قبض</div><div class="no">${esc(p.receipt_no)}</div></div>
    </header>

    <section class="iv-info">
      <div class="iv-card">
        ${hd('RECEIVED FROM', 'استلمنا من')}
        <div class="name" dir="auto">${esc(l.full_name)}</div>
        ${l.country || l.city ? `<div class="line" dir="auto">${esc([l.country, l.city].filter(Boolean).join(' - '))}</div>` : ''}
        <div class="line"><bdi dir="ltr">${esc(l.phone)}</bdi></div>
      </div>
      <div class="iv-card">
        ${hd('RECEIPT DETAILS', 'تفاصيل السند')}
        <div class="kv"><span>Receipt No.</span><b>${esc(p.receipt_no)}</b></div>
        <div class="kv"><span>Payment Date</span><b>${dmy2(p.paid_at)}</b></div>
        <div class="kv"><span>Invoice No.</span><b>${esc(e.invoice_no)}</b></div>
        <div class="kv"><span>Method</span><b>${esc({ bank: 'Bank Transfer', western_union: 'Western Union', moneygram: 'MoneyGram', paypal: 'PayPal', exchange: 'Money Transfer', cash: 'Cash', other: 'Other' }[p.method] || p.method)}</b></div>
        ${p.reference ? `<div class="kv"><span>Reference</span><b dir="ltr">${esc(p.reference)}</b></div>` : ''}
      </div>
    </section>

    <section class="rc-amount">
      <div class="rc-amt-l">
        <div class="lbl"><span>AMOUNT RECEIVED</span><span class="har" dir="rtl">المبلغ المستلم</span></div>
        <div class="big">${usd2(p.amount)}</div>
        <div class="words">${esc(amountWords(p.amount))}</div>
      </div>
      <div class="rc-for">
        <div class="lbl"><span>FOR</span><span class="har" dir="rtl">وذلك عن</span></div>
        <div class="pn" dir="rtl">${esc(prog.name_ar || '—').replace(/\(([A-Za-z0-9 &;\/\-\.]+)\)/g, '<bdi dir="ltr" class="nw">($1)</bdi>')}</div>
        ${goodEn(prog.name_en) ? `<div class="pa">${esc(prog.name_en)}</div>` : ''}
      </div>
    </section>

    <section class="iv-sum-row">
      <div class="iv-left">
        <div class="rc-status ${full ? 'full' : 'part'}">
          ${full ? `<div class="s-en">PAID IN FULL</div><div class="s-ar" dir="rtl">تم سداد كامل المبلغ</div>`
                 : `<div class="s-en">PARTIAL PAYMENT</div><div class="s-ar" dir="rtl">دفعة جزئية — المتبقي على الطالب <b dir="ltr">${usd2(remain)}</b></div>
                    ${nextDue ? `<div class="s-next" dir="rtl">موعد الدفعة القادمة: <b dir="ltr">${dmy2(nextDue)}</b></div>` : ''}`}
        </div>
        ${upto.length > 1 ? `<div class="iv-mini">${hd('PAYMENT HISTORY', 'سجل الدفعات')}
          ${upto.map(x => `<div class="kv ${x.id === p.id ? 'cur' : ''}"><span>${esc(x.receipt_no)} · ${dmy2(x.paid_at)}</span><b>${usd2(x.amount)}</b></div>`).join('')}</div>` : ''}
      </div>
      <div class="iv-sum">
        <div class="kv"><span>Program Fee</span><b>${usd2(total)}</b></div>
        ${before > 0 ? `<div class="kv"><span>Previously Paid</span><b>${usd2(before)}</b></div>` : ''}
        <div class="kv total"><span>This Payment</span><b>${usd2(p.amount)}</b></div>
        <div class="kv"><span>Total Paid</span><b>${usd2(paidNow)}</b></div>
        <div class="kv due ${full ? 'zero' : ''}"><span>Remaining Balance</span><b>${usd2(remain)}</b></div>
      </div>
    </section>

    <section class="rc-sign">
      <div><div class="ln"></div><div class="cap">Received by / المستلم: ${esc(staffName(p.created_by))}</div></div>
      <div class="stamp">OSIA<small>RECEIVED</small></div>
    </section>

    <footer class="iv-foot">
      <div class="thanks">Thank you for choosing OSIA</div><div class="thanks-ar" dir="rtl">شكرًا لاختياركم أكاديمية أوسيا</div>
      <div class="small">This receipt was generated electronically and is valid without a signature.</div>
    </footer>
  </div>`;
  bindDocActions({ node: $('.iv'), fileName: `OSIA-${p.receipt_no}.pdf`, printTitle: `${p.receipt_no} - ${l.full_name}`, phone: l.phone, waText });
}

/* ---------------------------------------------------------------------
   تقرير الشهادات (لبراءة والإدارة): من يستحق الشهادة حسب جهة الشهادة
   الشروط: سداد كامل + حضور + اجتياز الامتحان
   --------------------------------------------------------------------- */
async function viewCertificates(main) {
  if (!canVerify()) { main.innerHTML = '<div class="warn">هذه الصفحة لبراءة والإدارة فقط.</div>'; return; }
  const F = S.certF || (S.certF = { body: '', tab: 'ready', q: '' });
  const [{ data: ens, error }, { data: bals }, { data: cs }] = await Promise.all([
    sb.from('enrollments').select('id,invoice_no,program_id,cohort_id,status,cert_body,attendance_ok,exam_passed,certificate_no,certificate_issued_at,agreed_price,leads(full_name,phone,country)')
      .in('status', ['reserved', 'active', 'completed']).order('created_at', { ascending: false }).limit(3000),
    sb.from('enrollment_balances').select('enrollment_id,paid,balance'),
    sb.from('cohorts').select('id,title,start_date')
  ]);
  if (fail(error)) return;
  const bal = Object.fromEntries((bals || []).map(x => [x.enrollment_id, x]));
  const cname = id => { const c = (cs || []).find(x => x.id === id); return c ? (c.title || '') + (c.start_date ? ' ' + c.start_date : '') : '—'; };
  const rows = ens.map(e => {
    const prog = S.programs.find(p => p.id === e.program_id) || {};
    const body = e.cert_body || prog.cert_body || 'osia';
    const b = bal[e.id] || { paid: 0, balance: e.agreed_price };
    const paid = Number(b.balance) <= 0.004;
    const missing = [!paid && `دفع (متبقي ${money(b.balance)})`, !e.attendance_ok && 'الحضور', !e.exam_passed && 'الامتحان'].filter(Boolean);
    const state = e.certificate_no ? 'issued' : missing.length ? 'pending' : 'ready';
    return { ...e, body, paid, missing, state, balance: b.balance };
  });
  const inBody = rows.filter(r => !F.body || r.body === F.body);
  const qn = F.q.trim().toLowerCase();
  const shown = inBody.filter(r => r.state === F.tab && (!qn || ((r.leads?.full_name || '') + ' ' + (r.leads?.phone || '') + ' ' + r.invoice_no + ' ' + progName(r.program_id)).toLowerCase().includes(qn)));
  const cnt = s => inBody.filter(r => r.state === s).length;
  const byBody = Object.keys(L.cert).map(k => {
    const x = rows.filter(r => r.body === k);
    return { k, ready: x.filter(r => r.state === 'ready').length, pending: x.filter(r => r.state === 'pending').length, issued: x.filter(r => r.state === 'issued').length };
  });
  main.innerHTML = `<div class="head"><h1>الشهادات</h1><div class="actions"><button class="btn primary" id="addCert">+ إضافة طالب</button><button class="btn" id="csv">تصدير القائمة (Excel)</button></div></div>
    <p class="muted">شروط الشهادة: <b>سداد كامل المبلغ + الحضور + اجتياز الامتحان</b>. كل طالب له فاتورة في النظام يظهر هنا تلقائيًا. الطلاب القدامى (قبل النظام) أضفهم من زر «+ إضافة طالب».</p>
    ${table([
      { t: 'جهة الشهادة', f: x => `<a href="javascript:void 0" data-body="${x.k}"><b>${esc(L.cert[x.k])}</b></a>` },
      { t: 'جاهزون للإصدار', num: true, f: x => x.ready ? `<span class="badge b-ok">${x.ready}</span>` : '0' },
      { t: 'ينقصهم شرط', num: true, f: x => x.pending },
      { t: 'صدرت شهاداتهم', num: true, f: x => x.issued }
    ], byBody)}
    <div class="filters" style="margin-top:14px">
      <select id="cb">${opts(L.cert, F.body, 'كل جهات الشهادات')}</select>
      <input id="cq" type="search" placeholder="🔍 بحث بالاسم أو الهاتف أو الفاتورة" value="${esc(F.q)}">
    </div>
    <div class="tabs">
      <button class="btn ${F.tab === 'ready' ? 'primary' : ''}" data-tab="ready">✅ جاهزون للإصدار (${cnt('ready')})</button>
      <button class="btn ${F.tab === 'pending' ? 'primary' : ''}" data-tab="pending">⏳ ينقصهم شرط (${cnt('pending')})</button>
      <button class="btn ${F.tab === 'issued' ? 'primary' : ''}" data-tab="issued">🎓 صدرت (${cnt('issued')})</button>
    </div>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/enrollment/${r.id}"><b>${esc(r.leads?.full_name || '—')}</b></a><br><span class="muted" dir="ltr">${esc(r.leads?.phone || '')}</span>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) + `<br><span class="muted">${esc(cname(r.cohort_id))}</span>` },
      { t: 'الشهادة المطلوبة', f: r => esc(L.cert[r.body] || r.body) },
      { t: 'الدفع', f: r => r.paid ? '<span class="badge b-ok">كامل</span>' : `<span class="badge b-bad">متبقي ${money(r.balance)}</span>` },
      { t: 'الحضور', f: r => `<label class="chk"><input type="checkbox" data-att="${r.id}" ${r.attendance_ok ? 'checked' : ''}> حضر</label>` },
      { t: 'الامتحان', f: r => `<label class="chk"><input type="checkbox" data-exam="${r.id}" ${r.exam_passed ? 'checked' : ''}> نجح</label>` },
      { t: F.tab === 'issued' ? 'الشهادة' : 'الإجراء', f: r => r.state === 'issued' ? `${esc(r.certificate_no)}<br><span class="muted">${esc(r.certificate_issued_at || '')}</span>`
          : r.state === 'ready' ? `<button class="btn sm green" data-issue="${r.id}">تسجيل إصدار الشهادة</button>`
          : `<span class="muted">ينقصه: ${esc(r.missing.join('، '))}</span>` }
    ], shown)}`;
  $('#cb').onchange = ev => { F.body = ev.target.value; route(); };
  let t; $('#cq').oninput = ev => { clearTimeout(t); t = setTimeout(() => { F.q = ev.target.value; route(); }, 400); };
  $$('[data-body]', main).forEach(a => a.onclick = () => { F.body = a.dataset.body; route(); });
  $$('[data-tab]', main).forEach(b => b.onclick = () => { F.tab = b.dataset.tab; route(); });
  const upd = async (id, patch) => { const { error } = await sb.from('enrollments').update(patch).eq('id', id); if (!fail(error)) { toast('تم الحفظ'); route(); } };
  $$('[data-att]', main).forEach(c => c.onchange = () => upd(c.dataset.att, { attendance_ok: c.checked }));
  $$('[data-exam]', main).forEach(c => c.onchange = () => upd(c.dataset.exam, { exam_passed: c.checked }));
  $$('[data-issue]', main).forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.issue);
    modal('إصدار شهادة: ' + (r.leads?.full_name || ''), `
      <p class="full muted">${esc(L.cert[r.body])} — ${esc(progName(r.program_id))}</p>
      <label>رقم الشهادة *<input name="certificate_no" required></label>
      <label>تاريخ الإصدار<input type="date" name="certificate_issued_at" value="${esc(today())}"></label>`,
    async f => {
      const { error } = await sb.from('enrollments').update({ ...f, status: 'completed' }).eq('id', r.id);
      if (fail(error)) return false;
      toast('تم تسجيل إصدار الشهادة'); route();
    });
  });
  $('#addCert').onclick = () => certStudentForm(F.body);
  $('#csv').onclick = () => csvDownload(`OSIA-certificates-${F.tab}.csv`,
    ['الطالب', 'الهاتف', 'الدولة', 'البرنامج', 'الدفعة', 'جهة الشهادة', 'الدفع', 'الحضور', 'الامتحان', 'رقم الشهادة', 'تاريخ الإصدار', 'الفاتورة'],
    shown.map(r => [r.leads?.full_name, r.leads?.phone, r.leads?.country, progName(r.program_id), cname(r.cohort_id), L.cert[r.body], r.paid ? 'كامل' : 'متبقي ' + r.balance, r.attendance_ok ? 'نعم' : 'لا', r.exam_passed ? 'نعم' : 'لا', r.certificate_no, r.certificate_issued_at, r.invoice_no]));
}

/* إضافة طالب إلى قائمة الشهادات مباشرة (للطلاب القدامى أو من سُجّل خارج النظام).
   لا يأخذ رقم فاتورة من التسلسل: يُعطى رقمًا خاصًا يبدأ بـ OLD- */
function certStudentForm(body) {
  const form = modal('إضافة طالب إلى الشهادات', `
    <label>اسم الطالب (كما سيُكتب على الشهادة) *<input name="full_name" required></label>
    <label>الهاتف / واتساب *<input name="phone" required dir="ltr" placeholder="+962 7..."></label>
    <label>الدولة<input name="country"></label>
    <label>الاسم بالإنجليزية (للشهادة)<input name="name_en" dir="ltr"></label>
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(null)}</select></label>
    <label class="full">الشهادة المطلوبة<select name="cert_body"><option value="">حسب البرنامج</option>${opts(L.cert, body || null)}</select></label>
    <label class="chk"><input type="checkbox" name="paid_full" checked> دفع كامل المبلغ</label>
    <label id="remWrap">المبلغ المتبقي عليه ($)<input type="number" step="0.01" min="0" name="remaining"></label>
    <label class="chk"><input type="checkbox" name="attendance_ok"> أكمل الحضور</label>
    <label class="chk"><input type="checkbox" name="exam_passed"> اجتاز الامتحان</label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    const digits = String(f.phone).replace(/\D/g, '');
    const { data: found } = await sb.from('leads').select('id').ilike('phone', `%${digits.slice(-9)}%`).limit(1);
    let leadId = found && found[0] && found[0].id;
    if (!leadId) {
      const { data, error } = await sb.from('leads').insert({ full_name: f.full_name, phone: f.phone, country: f.country, program_id: f.program_id, status: 'enrolled', source: 'other', owner_id: S.me.id, notes: f.name_en ? 'الاسم بالإنجليزية: ' + f.name_en : null }).select('id').single();
      if (fail(error)) return false;
      leadId = data.id;
    }
    const remaining = f.paid_full ? 0 : Number(f.remaining || 0);
    const stamp = today().replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const { error } = await sb.from('enrollments').insert({
      invoice_no: 'OLD-' + stamp, lead_id: leadId, program_id: f.program_id, seller_id: null,
      list_price: remaining, agreed_price: remaining, status: 'active', cert_body: f.cert_body,
      attendance_ok: f.attendance_ok, exam_passed: f.exam_passed,
      notes: ['أُضيف من صفحة الشهادات', f.name_en ? 'الاسم بالإنجليزية: ' + f.name_en : '', f.notes || ''].filter(Boolean).join(' — ')
    });
    if (fail(error)) return false;
    toast('تمت إضافة الطالب'); route();
  }, 'إضافة');
  const pf = $('input[name=paid_full]', form), rw = $('#remWrap', form);
  const sync = () => { rw.style.display = pf.checked ? 'none' : ''; };
  pf.addEventListener('change', sync); sync();
}

/* رحلة العميل: مراحل البيع + خط زمني واحد لكل ما حدث معه */
function leadJourney(lead, fus, ens, pays, chats, bals) {
  const act = ens.filter(e => !['withdrawn', 'refunded'].includes(e.status));
  const paidAny = pays.length > 0;
  const balOf = id => (bals.find(b => b.enrollment_id === id) || {});
  const paidFull = act.some(e => Number(balOf(e.id).balance) <= 0.004 && pays.some(p => p.enrollment_id === e.id));
  const att = act.some(e => e.attendance_ok), cert = act.some(e => e.certificate_no);
  const touched = fus.length > 0 || chats.length > 0 || lead.status !== 'new';
  const interested = ['interested', 'waiting', 'reserved', 'enrolled'].includes(lead.status) || act.length > 0;
  const lost = ['not_interested', 'lost'].includes(lead.status);
  const steps = [
    ['وصل العميل', true], ['تم التواصل', touched], ['مهتم', interested], ['فاتورة / حجز', act.length > 0],
    ['دفع أول دفعة', paidAny], ['سدّد كامل المبلغ', paidFull], ['أكمل الحضور', att], ['استلم الشهادة', cert]
  ];
  const cur = steps.reduce((k, st, i) => st[1] ? i : k, 0);
  const days = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 864e5));
  const firstEn = act.length ? act.map(e => e.created_at).sort()[0] : null;
  const firstPay = paidAny ? pays.map(p => p.paid_at).sort()[0] : null;
  const ev = [];
  ev.push({ t: lead.created_at, i: '🟢', h: `وصل العميل من ${L.source[lead.source] || lead.source}${lead.ad_account_id ? ' — حساب ' + adName(lead.ad_account_id) : ''}${lead.campaign ? ' — ' + lead.campaign : ''}`, d: `${lead.created_by ? 'أضافه ' + staffName(lead.created_by) : 'سجّل بنفسه من رابط الإعلان'}${lead.program_id ? ' — سأل عن ' + progName(lead.program_id) : ''}` });
  chats.forEach(c => ev.push({ t: c.created_at, i: '💬', h: `محادثة (${L.channel[c.channel] || c.channel}): ${CHAT_RESULT[c.result] || c.result}`, d: [staffName(c.staff_id), c.notes].filter(Boolean).join(' — ') }));
  fus.forEach(x => ev.push({ t: x.created_at, i: '📞', h: `متابعة (${L.channel[x.channel] || ''})${x.result ? ': ' + x.result : ''}`, d: [staffName(x.by_id), x.notes, x.next_follow_up ? 'المتابعة التالية: ' + x.next_follow_up : ''].filter(Boolean).join(' — ') }));
  ens.forEach(e => {
    ev.push({ t: e.created_at, i: '🧾', h: `فاتورة ${e.invoice_no}: ${progName(e.program_id)} بمبلغ ${money(e.agreed_price)}`, d: `البائع: ${staffName(e.seller_id)} — الحالة: ${L.enroll[e.status] || e.status}`, href: '#/enrollment/' + e.id });
    if (e.certificate_issued_at || e.certificate_no) ev.push({ t: (e.certificate_issued_at || e.created_at) + 'T23:00:00', i: '🎓', h: `صدرت الشهادة ${e.certificate_no || ''}`, d: L.cert[e.cert_body] || '' });
  });
  pays.forEach(p => ev.push({ t: p.paid_at + 'T' + (p.created_at ? String(p.created_at).slice(11, 19) : '12:00:00'), i: '💵', h: `دفعة ${money(p.amount)} — سند ${p.receipt_no}`, d: (p.verified ? 'مؤكدة' : 'بانتظار التأكيد') + ' — سجّلها ' + staffName(p.created_by), href: canVerify() ? '#/receipt/' + p.id : null }));
  ev.sort((a, b) => String(b.t).localeCompare(String(a.t)));
  const stat = [
    ['عمر العميل في النظام', days(lead.created_at, new Date()) + ' يوم'],
    ['عدد مرات التواصل', fus.length + chats.length],
    ['من الوصول إلى الفاتورة', firstEn ? days(lead.created_at, firstEn) + ' يوم' : '—'],
    ['من الفاتورة إلى أول دفعة', firstEn && firstPay ? days(firstEn, firstPay) + ' يوم' : '—']
  ];
  return `<h2>رحلة العميل</h2>
    <div class="card"><div class="jr ${lost ? 'lost' : ''}">${steps.map((st, i) => `<div class="jr-s ${st[1] ? 'done' : ''} ${i === cur ? 'cur' : ''}"><span class="dot">${st[1] ? '✓' : i + 1}</span><span class="lb">${esc(st[0])}</span></div>`).join('')}</div>
      ${lost ? `<div class="warn" style="margin-top:10px">توقفت الرحلة: ${esc(L.status[lead.status])}${lead.objection ? ' — الاعتراض: ' + esc(L.objection[lead.objection]) : ''}</div>` : ''}
      <div class="table-wrap" style="margin-top:12px"><table><tbody><tr>${stat.map(x => `<td><span class="muted">${esc(x[0])}</span><br><b>${esc(String(x[1]))}</b></td>`).join('')}</tr></tbody></table></div></div>
    <h2>كل ما حدث مع العميل (${ev.length})</h2>
    <ul class="timeline">${ev.map(x => `<li><div class="meta">${x.i} ${esc(fdt(x.t))}</div><b>${x.href ? `<a href="${x.href}">${esc(x.h)}</a>` : esc(x.h)}</b>${x.d ? `<br>${esc(x.d)}` : ''}</li>`).join('')}</ul>`;
}


/* ---------------------------------------------------------------------
   لوحة مراحل البيع: كل عميل بطاقة في عمود حالته. اسحب البطاقة لتغيير المرحلة
   --------------------------------------------------------------------- */
const PIPE = ['new', 'contacted', 'interested', 'waiting', 'reserved', 'enrolled'];
async function viewPipeline(main) {
  const F = S.pipeF || (S.pipeF = { owner: S.me.role === 'sales' ? S.me.id : '', program: '', q: '' });
  let q = sb.from('leads').select('id,full_name,phone,program_id,status,owner_id,next_follow_up,last_contact_at,created_at,source,campaign,objection')
    .in('status', PIPE).order('updated_at', { ascending: false }).limit(1500);
  if (F.owner) q = q.eq('owner_id', F.owner);
  if (F.program) q = q.eq('program_id', F.program);
  const { data, error } = await q;
  if (fail(error)) return;
  const t = today(), monthAgo = addDays(t, -30);
  const qn = F.q.trim().toLowerCase();
  const rows = data.filter(r => (r.status !== 'enrolled' || String(r.created_at) >= monthAgo) &&
    (!qn || ((r.full_name || '') + ' ' + r.phone).toLowerCase().includes(qn)));
  const idle = r => Math.floor((Date.now() - new Date(r.last_contact_at || r.created_at)) / 864e5);
  const card = r => {
    const late = r.next_follow_up && r.next_follow_up < t, due = r.next_follow_up === t, d = idle(r);
    return `<div class="pc ${late ? 'late' : ''}" draggable="true" data-id="${r.id}">
      <a href="#/lead/${r.id}" class="nm">${esc(r.full_name || r.phone)}</a>
      <div class="sm">${esc(r.program_id ? progName(r.program_id) : '—')}</div>
      <div class="ft"><span>${esc(staffName(r.owner_id))}</span>
        <span class="${late ? 'red' : due ? 'orange' : ''}">${r.next_follow_up ? (late ? '⚠ متأخر ' : due ? '📌 اليوم ' : '📅 ') + esc(r.next_follow_up.slice(5)) : (r.status === 'enrolled' ? '' : '⚠ بلا موعد')}</span></div>
      ${d >= 3 && r.status !== 'enrolled' ? `<div class="idle">لم يُتواصل معه منذ ${d} يوم</div>` : ''}
      ${r.objection ? `<div class="sm">اعتراض: ${esc(L.objection[r.objection])}</div>` : ''}
      <select class="mv" data-mv="${r.id}">${PIPE.map(s => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${esc(L.status[s])}</option>`).join('')}<option value="not_interested">غير مهتم</option><option value="lost">فُقد</option></select>
    </div>`;
  };
  const late = rows.filter(r => r.status !== 'enrolled' && r.next_follow_up && r.next_follow_up < t).length;
  const noDate = rows.filter(r => r.status !== 'enrolled' && !r.next_follow_up).length;
  main.innerHTML = `<div class="head"><h1>لوحة مراحل البيع</h1><a class="btn primary" href="#/leads?new=1">+ عميل جديد</a></div>
    <div class="filters">
      <input id="pq" type="search" placeholder="🔍 بحث بالاسم أو الرقم" value="${esc(F.q)}">
      <select id="po">${staffOpts(F.owner, 'كل البائعين')}</select>
      <select id="pp">${programOpts(F.program, 'كل البرامج')}</select>
    </div>
    <p class="muted">اسحب البطاقة إلى عمود آخر لتغيير مرحلة العميل (أو غيّرها من القائمة أسفل البطاقة). ${late ? `<b class="red">${late} عميل متابعته متأخرة.</b>` : ''} ${noDate ? `<b class="orange">${noDate} عميل بلا موعد متابعة.</b>` : ''} عمود «مسجّل» يعرض آخر 30 يومًا.</p>
    <div class="board">${PIPE.map(s => {
      const col = rows.filter(r => r.status === s);
      return `<div class="col" data-col="${s}"><div class="ch">${esc(L.status[s])} <span class="badge">${col.length}</span></div>${col.map(card).join('') || '<div class="empty sm">—</div>'}</div>`;
    }).join('')}</div>`;
  const move = async (id, status) => {
    const r = rows.find(x => x.id === id); if (!r || r.status === status) return;
    const upd = { status, updated_at: new Date().toISOString() };
    if (CLOSED.includes(status)) upd.next_follow_up = null;
    const { error } = await sb.from('leads').update(upd).eq('id', id);
    if (fail(error)) return;
    await sb.from('follow_ups').insert({ lead_id: id, channel: 'other', result: `نُقل من «${L.status[r.status]}» إلى «${L.status[status]}»`, next_follow_up: CLOSED.includes(status) ? null : r.next_follow_up });
    toast('تم نقل العميل إلى ' + L.status[status]); route();
  };
  $$('.pc', main).forEach(c => c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag'); }));
  $$('.pc', main).forEach(c => c.addEventListener('dragend', () => c.classList.remove('drag')));
  $$('.col', main).forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('over'); move(e.dataTransfer.getData('text/plain'), col.dataset.col); });
  });
  $$('[data-mv]', main).forEach(s => s.onchange = () => move(s.dataset.mv, s.value));
  let tm; $('#pq').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { F.q = e.target.value; route(); }, 400); };
  $('#po').onchange = e => { F.owner = e.target.value; route(); };
  $('#pp').onchange = e => { F.program = e.target.value; route(); };
}

/* ---------------------------------------------------------------------
   4) الدفعات (الشُّعب) وقوائم الانتظار
   --------------------------------------------------------------------- */
function cohortForm(c = {}) {
  modal(c.id ? 'تعديل الدفعة' : 'دفعة جديدة', `
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(c.program_id)}</select></label>
    <label>اسم الدفعة<input name="title" placeholder="مثال: دفعة فبراير 2027" value="${esc(c.title)}"></label>
    <label>تاريخ البدء<input type="date" name="start_date" value="${esc(c.start_date)}"></label>
    <label>المواعيد<input name="schedule_text" placeholder="السبت والثلاثاء 6-9 مساءً" value="${esc(c.schedule_text)}"></label>
    <label>المدرب<input name="trainer_name" value="${esc(c.trainer_name)}"></label>
    <label>أجر اليوم التدريبي ($)<input type="number" step="0.01" name="trainer_day_rate" value="${esc(c.trainer_day_rate)}"></label>
    <label>عدد الأيام التدريبية<input type="number" name="training_days" value="${esc(c.training_days)}"></label>
    <label>الحد الأدنى للطلاب<input type="number" name="min_students" value="${esc(c.min_students || 5)}"></label>
    <label>العدد المستهدف<input type="number" name="target_students" value="${esc(c.target_students || 10)}"></label>
    <label>الحالة<select name="status">${opts(L.cohort, c.status || 'collecting')}</select></label>
    <label>رابط جروب الواتساب<input name="whatsapp_group" dir="ltr" value="${esc(c.whatsapp_group)}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(c.notes)}</textarea></label>`,
  async f => {
    ['trainer_day_rate', 'training_days', 'min_students', 'target_students'].forEach(k => { if (f[k] !== null) f[k] = Number(f[k]); });
    const q = c.id ? sb.from('cohorts').update(f).eq('id', c.id) : sb.from('cohorts').insert(f).select('id').single();
    const { data, error } = await q;
    if (fail(error)) return false;
    toast('تم الحفظ');
    c.id ? route() : (location.hash = '#/cohort/' + data.id);
  });
}

async function viewCohorts(main) {
  const show = sessionStorage.getItem('cohortShow') || 'open';
  let q = sb.from('cohorts').select('*').order('start_date', { ascending: true, nullsFirst: false });
  if (show === 'open') q = q.in('status', ['collecting', 'scheduled', 'running']);
  const [{ data: cs, error }, { data: stats }, { data: waitLeads }] = await Promise.all([
    q, sb.from('cohort_stats').select('*'),
    sb.from('leads').select('program_id').is('cohort_id', null).in('status', ['interested', 'waiting'])
  ]);
  if (fail(error)) return;
  const sm = Object.fromEntries((stats || []).map(s => [s.cohort_id, s]));
  const demand = {};
  (waitLeads || []).forEach(l => { if (l.program_id) demand[l.program_id] = (demand[l.program_id] || 0) + 1; });
  const demandRows = Object.entries(demand).map(([pid, n]) => ({ pid, n })).sort((a, b) => b.n - a.n);
  main.innerHTML = `<div class="head"><h1>الدفعات وقوائم الانتظار</h1>
    <div class="actions"><select id="show"><option value="open">الدفعات المفتوحة</option><option value="all">كل الدفعات</option></select>
    <button class="btn primary" id="add">+ دفعة جديدة</button></div></div>
    <div class="ok-box">الفكرة: اجمع المهتمين في قائمة انتظار لكل برنامج، ولا تحدد موعد البدء وتطلق الإعلان إلا عند اقتراب العدد من الحد الأدنى.</div>
    ${table([
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'الدفعة', f: r => `<a href="#/cohort/${r.id}">${esc(r.title || 'بدون اسم')}</a>` },
      { t: 'البدء', f: r => esc(r.start_date || 'غير محدد') },
      { t: 'الحالة', f: r => badge(L.cohort, r.status) },
      { t: 'بالانتظار', num: true, f: r => (sm[r.id] || {}).waiting || 0 },
      { t: 'مسجّل', num: true, f: r => (sm[r.id] || {}).enrolled || 0 },
      { t: 'دفع', num: true, f: r => (sm[r.id] || {}).paying || 0 },
      { t: 'الحد الأدنى', num: true, f: r => r.min_students },
      { t: 'الجاهزية', f: r => { const p = Math.min(100, Math.round(((sm[r.id] || {}).paying || 0) / (r.min_students || 5) * 100)); return `<div class="progress" title="${p}%"><span style="width:${p}%"></span></div>`; } },
      { t: 'المحصّل', num: true, f: r => money((sm[r.id] || {}).collected) }
    ], cs, r => '#/cohort/' + r.id)}
    <h2>مهتمون بانتظار فتح دفعة (بدون دفعة محددة)</h2>
    ${table([
      { t: 'البرنامج', f: r => esc(progName(r.pid)) },
      { t: 'عدد المهتمين', num: true, f: r => r.n },
      { t: '', f: r => `<a class="btn sm" href="#/leads" data-prog="${r.pid}">عرض القائمة</a>` }
    ], demandRows)}`;
  $('#show').value = show;
  $('#show').onchange = e => { sessionStorage.setItem('cohortShow', e.target.value); route(); };
  $('#add').onclick = () => cohortForm();
  $$('[data-prog]', main).forEach(a => a.onclick = () => sessionStorage.setItem('leadFilters', JSON.stringify({ program: a.dataset.prog, status: 'open' })));
}

async function viewCohort(main, id) {
  const [{ data: c, error }, { data: st }] = await Promise.all([
    sb.from('cohorts').select('*').eq('id', id).single(),
    sb.from('cohort_stats').select('*').eq('cohort_id', id).maybeSingle()
  ]);
  if (fail(error)) return;
  const [{ data: waiting }, { data: pool }, { data: ens }] = await Promise.all([
    sb.from('leads').select('*').eq('cohort_id', id).not('status', 'in', '(enrolled,not_interested,lost)').order('created_at'),
    sb.from('leads').select('*').eq('program_id', c.program_id).is('cohort_id', null).in('status', ['new', 'contacted', 'interested', 'waiting']).order('created_at'),
    sb.from('enrollment_balances').select('*').eq('cohort_id', id)
  ]);
  const lids = [...new Set((ens || []).map(r => r.lead_id))];
  const lm = {};
  if (lids.length) { const { data } = await sb.from('leads').select('id,full_name,phone').in('id', lids); (data || []).forEach(l => { lm[l.id] = l; }); }
  const pn = progName(c.program_id);
  const s = st || {};
  const trainerCost = (Number(c.trainer_day_rate) || 0) * (Number(c.training_days) || 0);
  const startMsg = r => fillTpl('wa_cohort_start', { name: r.full_name, program: pn, date: c.start_date || '' });
  main.innerHTML = `<div class="head"><h1>${esc(pn)} — ${esc(c.title || '')} ${badge(L.cohort, c.status)}</h1>
    <div class="actions"><button class="btn" id="edit">تعديل</button>${c.whatsapp_group ? `<a class="btn wa" target="_blank" rel="noopener" href="${esc(c.whatsapp_group)}">جروب الواتساب</a>` : ''}</div></div>
    <div class="grid k4">
      <div class="kpi"><div class="n">${esc(c.start_date || 'غير محدد')}</div><div class="l">تاريخ البدء — ${esc(c.schedule_text || '')}</div></div>
      <div class="kpi orange"><div class="n">${s.waiting || 0}</div><div class="l">بالانتظار</div></div>
      <div class="kpi green"><div class="n">${s.paying || 0} / ${c.min_students}</div><div class="l">دفعوا / الحد الأدنى</div></div>
      <div class="kpi"><div class="n">${money(s.collected)}</div><div class="l">المحصّل</div></div>
      ${isAdmin() ? `<div class="kpi red"><div class="n">${money(trainerCost)}</div><div class="l">تكلفة المدرب المتوقعة (${esc(c.trainer_name || '—')})</div></div>` : ''}
    </div>
    <h2>الطلاب المسجّلون</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc((lm[r.lead_id] || {}).full_name)}</a>` },
      { t: 'الحالة', f: r => badge(L.enroll, r.status) },
      { t: 'المدفوع', num: true, f: r => money(r.paid) },
      { t: 'المتبقي', num: true, f: r => money(r.balance) },
      { t: 'المتأخر', num: true, f: r => Number(r.overdue) > 0 ? `<span class="badge b-bad">${money(r.overdue)}</span>` : '—' },
      { t: '', f: r => waBtn((lm[r.lead_id] || {}).phone, startMsg(lm[r.lead_id] || {}), 'إبلاغ بالموعد') }
    ], ens || [], r => '#/enrollment/' + r.enrollment_id)}
    <h2>قائمة الانتظار لهذه الدفعة</h2>
    ${table([
      { t: 'العميل', f: r => `<a href="#/lead/${r.id}">${esc(r.full_name)}</a>` },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: 'المتابعة القادمة', f: r => esc(r.next_follow_up || '—') },
      { t: '', f: r => waBtn(r.phone, startMsg(r), 'إبلاغ بالموعد') + ` <button class="btn sm" data-out="${r.id}">إزالة</button>` }
    ], waiting || [], r => '#/lead/' + r.id)}
    <h2>مهتمون بنفس البرنامج غير مرتبطين بدفعة</h2>
    ${table([
      { t: 'العميل', f: r => `<a href="#/lead/${r.id}">${esc(r.full_name)}</a>` },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: 'أُضيف', f: r => esc(fdate(r.created_at)) },
      { t: '', f: r => `<button class="btn sm primary" data-in="${r.id}">ضمّ لهذه الدفعة</button>` }
    ], pool || [], r => '#/lead/' + r.id)}
    ${c.notes ? `<div class="card" style="margin-top:12px;white-space:pre-wrap">${esc(c.notes)}</div>` : ''}`;
  $('#edit').onclick = () => cohortForm(c);
  $$('[data-in]', main).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('leads').update({ cohort_id: id, status: 'waiting', updated_at: new Date().toISOString() }).eq('id', b.dataset.in);
    if (!fail(error)) route();
  });
  $$('[data-out]', main).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('leads').update({ cohort_id: null, updated_at: new Date().toISOString() }).eq('id', b.dataset.out);
    if (!fail(error)) route();
  });
}

/* ---------------------------------------------------------------------
   5) البرامج
   --------------------------------------------------------------------- */
function programForm(p = {}) {
  modal(p.id ? 'تعديل البرنامج' : 'برنامج جديد', `
    <label class="full">الاسم بالعربية (الاسم الرسمي) *<input name="name_ar" required value="${esc(p.name_ar)}"></label>
    <label class="full">الاسم بالإنجليزية<input name="name_en" dir="ltr" value="${esc(p.name_en)}"></label>
    <label>النوع<select name="kind">${opts(L.kind, p.kind || 'course')}</select></label>
    <label>القسم<input name="department" required value="${esc(p.department)}" list="depts"></label>
    <datalist id="depts">${[...new Set(S.programs.map(x => x.department))].map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    <label>الساعات / المدة<input name="hours" value="${esc(p.hours)}"></label>
    <label>السعر الأصلي ($)<input type="number" step="0.01" name="list_price_usd" value="${esc(p.list_price_usd)}"></label>
    <label class="full">جهة الشهادة<select name="cert_body">${opts(L.cert, p.cert_body || 'osia')}</select></label>
    <label class="full">أسماء أخرى للبرنامج (افصل بينها بـ ؛)<input name="aliases" value="${esc(p.aliases)}"></label>
    <label class="chk"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}> نشط ويظهر في القوائم</label>
    <label class="full">ملاحظات<textarea name="notes">${esc(p.notes)}</textarea></label>`,
  async f => {
    if (f.list_price_usd !== null) f.list_price_usd = Number(f.list_price_usd);
    const { error } = p.id ? await sb.from('programs').update(f).eq('id', p.id) : await sb.from('programs').insert(f);
    if (fail(error)) return false;
    await loadShared(); toast('تم الحفظ'); route();
  });
}

async function viewPrograms(main) {
  const F = JSON.parse(sessionStorage.getItem('progFilters') || '{"active":"1"}');
  main.innerHTML = `<div class="head"><h1>البرامج (${S.programs.length})</h1>${isAdmin() ? '<button class="btn primary" id="add">+ برنامج</button>' : ''}</div>
    <div class="filters"><input id="q" placeholder="بحث بالاسم" value="${esc(F.q)}">
      <select id="fk">${opts(L.kind, F.kind, 'كل الأنواع')}</select>
      <select id="fd"><option value="">كل الأقسام</option>${[...new Set(S.programs.map(p => p.department))].map(d => `<option ${d === F.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      <select id="fa"><option value="1">النشطة فقط</option><option value="">الكل (مع السابقة)</option></select></div>
    <div id="list"></div>`;
  $('#fa').value = F.active || '';
  const draw = () => {
    const f = { q: $('#q').value.trim(), kind: $('#fk').value, dept: $('#fd').value, active: $('#fa').value };
    sessionStorage.setItem('progFilters', JSON.stringify(f));
    const rows = S.programs.filter(p => (!f.kind || p.kind === f.kind) && (!f.dept || p.department === f.dept) && (!f.active || p.active) &&
      (!f.q || (p.name_ar + ' ' + (p.name_en || '') + ' ' + (p.aliases || '')).toLowerCase().includes(f.q.toLowerCase())));
    $('#list').innerHTML = `<p class="muted">عدد النتائج: ${rows.length}</p>` + table([
      { t: 'البرنامج', f: r => esc(r.name_ar) + (r.aliases ? `<br><span class="muted">${esc(r.aliases)}</span>` : '') },
      { t: 'النوع', f: r => esc(L.kind[r.kind]) },
      { t: 'القسم', f: r => esc(r.department) },
      { t: 'الشهادة', f: r => `<span class="muted">${esc((L.cert[r.cert_body] || '—').replace('البورد البريطاني', 'البريطاني'))}</span>` },
      { t: 'الساعات', f: r => esc(r.hours || '—') },
      { t: 'السعر الأصلي', num: true, f: r => money(r.list_price_usd) },
      { t: 'الحالة', f: r => r.active ? '<span class="badge b-ok">نشط</span>' : '<span class="badge">سابق</span>' },
      { t: '', f: r => isAdmin() ? `<button class="btn sm" data-edit="${r.id}">تعديل</button>` : '' }
    ], rows);
    $$('[data-edit]', main).forEach(b => b.onclick = () => programForm(S.programs.find(p => p.id === b.dataset.edit)));
  };
  $('#q').addEventListener('input', draw);
  $$('.filters select', main).forEach(s => s.addEventListener('change', draw));
  if ($('#add')) $('#add').onclick = () => programForm();
  draw();
}

/* ---------------------------------------------------------------------
   6) صفحات الإدارة (معتصم وسالي فقط) — محمية أيضًا في قاعدة البيانات
   --------------------------------------------------------------------- */
async function viewReports(main) {
  const from = sessionStorage.getItem('repFrom') || today().slice(0, 8) + '01';
  const to = sessionStorage.getItem('repTo') || today();
  main.innerHTML = `<div class="head"><h1>التقارير والأرباح</h1></div>
    <div class="filters"><label>من<input type="date" id="from" value="${esc(from)}"></label><label>إلى<input type="date" id="to" value="${esc(to)}"></label>
    <button class="btn primary" id="go" style="align-self:flex-end">عرض</button></div><div id="rep"></div>`;
  const run = async () => {
    const f = $('#from').value, t = $('#to').value;
    sessionStorage.setItem('repFrom', f); sessionStorage.setItem('repTo', t);
    const { data: r, error } = await sb.rpc('admin_report', { p_from: f, p_to: t });
    if (fail(error)) return;
    const profit = Number(r.revenue) - Number(r.expenses);
    const conv = r.leads ? Math.round(r.enrollments / r.leads * 1000) / 10 : 0;
    $('#rep').innerHTML = `<div class="grid k4">
      <div class="kpi"><div class="n">${r.leads}</div><div class="l">عملاء جدد</div></div>
      <div class="kpi"><div class="n">${r.enrollments}</div><div class="l">تسجيلات جديدة (${conv}% تحويل)</div></div>
      <div class="kpi green"><div class="n">${money(r.revenue)}</div><div class="l">الإيرادات (المؤكد منها ${money(r.revenue_verified)})</div></div>
      <div class="kpi red"><div class="n">${money(r.expenses)}</div><div class="l">المصاريف</div></div>
      <div class="kpi ${profit >= 0 ? 'green' : 'red'}"><div class="n">${money(profit)}</div><div class="l">صافي الربح</div></div></div>
      <h2>أداء فريق المبيعات</h2>${table([
        { t: 'البائع', f: x => esc(x.name) }, { t: 'عملاء جدد', num: true, f: x => x.leads },
        { t: 'تسجيلات', num: true, f: x => x.enrollments }, { t: 'التحصيل', num: true, f: x => money(x.revenue) }
      ], (r.by_seller || []).filter(x => x.leads || x.enrollments || Number(x.revenue)))}
      <h2>الربح حسب البرنامج</h2>${table([
        { t: 'البرنامج', f: x => esc(x.name) }, { t: 'عملاء', num: true, f: x => x.leads }, { t: 'تسجيلات', num: true, f: x => x.enrollments },
        { t: 'الإيراد', num: true, f: x => money(x.revenue) }, { t: 'المصاريف', num: true, f: x => money(x.expenses) },
        { t: 'الربح', num: true, f: x => money(Number(x.revenue) - Number(x.expenses)) }
      ], r.by_program || [])}
      <div class="grid c2"><div><h2>الاعتراضات</h2>${table([{ t: 'الاعتراض', f: x => esc(L.objection[x.objection] || x.objection) }, { t: 'العدد', num: true, f: x => x.n }], r.objections || [])}</div>
      <div><h2>مصادر العملاء</h2>${table([{ t: 'المصدر', f: x => esc(L.source[x.source] || x.source) }, { t: 'عملاء', num: true, f: x => x.n }, { t: 'سجّلوا', num: true, f: x => x.enrolled }], r.sources || [])}</div></div>`;
  };
  $('#go').onclick = run;
  await run();
}

async function viewExpenses(main) {
  const { data: rows, error } = await sb.from('expenses').select('*').order('spent_at', { ascending: false }).limit(500);
  if (fail(error)) return;
  const { data: cs } = await sb.from('cohorts').select('id,title,program_id,start_date').order('start_date', { ascending: false });
  const cname = id => { const c = (cs || []).find(x => x.id === id); return c ? `${progName(c.program_id)} — ${c.title || ''}` : '—'; };
  const total = rows.reduce((a, r) => a + Number(r.amount), 0);
  main.innerHTML = `<div class="head"><h1>المصاريف</h1><button class="btn primary" id="add">+ مصروف</button></div>
    <div class="grid k4" style="margin-bottom:12px"><div class="kpi red"><div class="n">${money(total)}</div><div class="l">مجموع آخر ${rows.length} مصروف</div></div></div>
    ${table([
      { t: 'التاريخ', f: r => esc(r.spent_at) }, { t: 'النوع', f: r => esc(L.category[r.category]) },
      { t: 'البرنامج', f: r => esc(r.program_id ? progName(r.program_id) : '—') }, { t: 'الدفعة', f: r => esc(r.cohort_id ? cname(r.cohort_id) : '—') },
      { t: 'المبلغ', num: true, f: r => money(r.amount) }, { t: 'ملاحظات', f: r => esc(r.notes) },
      { t: '', f: r => `<button class="btn sm danger" data-del="${r.id}">حذف</button>` }
    ], rows)}`;
  $('#add').onclick = () => modal('مصروف جديد', `
    <label>النوع<select name="category">${opts(L.category, 'ads')}</select></label>
    <label>المبلغ ($) *<input type="number" step="0.01" name="amount" required></label>
    <label>التاريخ<input type="date" name="spent_at" value="${esc(today())}"></label>
    <label class="full">البرنامج<select name="program_id">${programOpts(null, '— عام —')}</select></label>
    <label class="full">الدفعة<select name="cohort_id"><option value="">— عام —</option>${(cs || []).map(c => `<option value="${c.id}">${esc(progName(c.program_id))} — ${esc(c.title || '')} ${esc(c.start_date || '')}</option>`).join('')}</select></label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    f.amount = Number(f.amount);
    if (f.cohort_id && !f.program_id) f.program_id = ((cs || []).find(c => c.id === f.cohort_id) || {}).program_id;
    const { error } = await sb.from('expenses').insert(f);
    if (fail(error)) return false;
    route();
  });
  $$('[data-del]', main).forEach(b => b.onclick = async () => {
    if (!confirm('حذف المصروف؟')) return;
    const { error } = await sb.from('expenses').delete().eq('id', b.dataset.del);
    if (!fail(error)) route();
  });
}

async function viewUsers(main) {
  await loadShared();
  main.innerHTML = `<div class="head"><h1>الموظفون والصلاحيات</h1><button class="btn primary" id="add">+ حساب موظف</button></div>
    <div class="ok-box">أي حساب جديد يكون <b>موقوفًا</b> حتى تفعّله من هنا. صفحات الإدارة والمصاريف والتقارير لا تظهر إلا لدور "إدارة".</div>
    ${table([
      { t: 'الاسم', f: r => esc(r.full_name) }, { t: 'البريد', f: r => `<span dir="ltr">${esc(r.email)}</span>` },
      { t: 'الدور', f: r => esc(L.role[r.role]) },
      { t: 'الحالة', f: r => r.active ? '<span class="badge b-ok">مفعّل</span>' : '<span class="badge b-bad">موقوف</span>' },
      { t: '', f: r => `<button class="btn sm" data-edit="${r.id}">تعديل</button>` }
    ], S.staff)}`;
  $$('[data-edit]', main).forEach(b => b.onclick = () => {
    const u = S.staff.find(x => x.id === b.dataset.edit);
    modal('تعديل ' + u.full_name, `
      <label>الاسم<input name="full_name" required value="${esc(u.full_name)}"></label>
      <label>الهاتف<input name="phone" dir="ltr" value="${esc(u.phone)}"></label>
      <label>الدور<select name="role">${opts(L.role, u.role)}</select></label>
      <label class="chk"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> الحساب مفعّل</label>`,
    async f => {
      if (u.id === S.me.id && (f.role !== 'admin' || !f.active)) { toast('لا يمكنك إزالة صلاحية الإدارة عن نفسك', true); return false; }
      const { error } = await sb.from('profiles').update(f).eq('id', u.id);
      if (fail(error)) return false;
      toast('تم الحفظ'); route();
    });
  });
  $('#add').onclick = () => modal('إنشاء حساب موظف', `
    <label>الاسم الكامل *<input name="full_name" required></label>
    <label>البريد الإلكتروني *<input type="email" name="email" required dir="ltr"></label>
    <label>كلمة مرور مؤقتة * (8 أحرف على الأقل)<input name="password" required minlength="8" dir="ltr"></label>
    <label>الدور<select name="role">${opts(L.role, 'sales')}</select></label>
    <p class="muted full">بعد الإنشاء أعطِ الموظف بريده وكلمة المرور المؤقتة، ويمكنه تغييرها لاحقًا.</p>`,
  async f => {
    // عميل منفصل حتى لا يتم تسجيل خروج المدير
    const tmp = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'osia-tmp' } });
    const { data, error } = await tmp.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.full_name } } });
    if (fail(error)) return false;
    if (!data.user) { toast('لم يتم إنشاء الحساب', true); return false; }
    await new Promise(r => setTimeout(r, 800));
    const { error: e2 } = await sb.from('profiles').update({ full_name: f.full_name, role: f.role, active: true }).eq('id', data.user.id);
    if (fail(e2)) return false;
    toast('تم إنشاء الحساب وتفعيله'); route();
  }, 'إنشاء');
}

async function viewSettings(main) {
  const { data, error } = await sb.from('settings').select('*').order('key');
  if (fail(error)) return;
  const names = {
    academy_name: 'اسم الأكاديمية على الفاتورة', academy_name_ar: 'اسم الأكاديمية بالعربية (رأس الفاتورة)', academy_contact: 'الهاتف والبريد في رأس الفاتورة (سطر لكل معلومة)', invoice_pay_bank: 'الفاتورة: بيانات الحوالة البنكية', invoice_pay_transfer: 'الفاتورة: بيانات الحوالات المالية (ويسترن يونيون وغيرها)', invoice_payment_info: 'طرق الدفع (قديم، غير مستخدم)', invoice_footer: 'سطر أسفل الفاتورة',
    wa_first_contact: 'رسالة واتساب: الترحيب', wa_follow_up: 'رسالة واتساب: المتابعة', wa_payment_reminder: 'رسالة واتساب: تذكير بالدفع', wa_cohort_start: 'رسالة واتساب: موعد بدء الدفعة'
  };
  main.innerHTML = `<div class="head"><h1>الإعدادات</h1></div>
    <p class="muted">في الرسائل يمكن استخدام: {name} اسم العميل، {program} البرنامج، {seller} البائع، {amount} المبلغ، {due} تاريخ الاستحقاق، {date} تاريخ البدء.</p>
    <form class="f card" id="sf">${data.map(r => `<label class="full">${esc(names[r.key] || r.key)}<textarea name="${esc(r.key)}" rows="${/pay|contact/.test(r.key) ? 7 : 3}">${esc(r.value)}</textarea></label>`).join('')}
    <div class="full"><button class="btn primary">حفظ الإعدادات</button></div></form>`;
  $('#sf').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rows = [...fd.entries()].map(([key, value]) => ({ key, value: String(value) }));
    const { error } = await sb.from('settings').upsert(rows);
    if (fail(error)) return;
    await loadShared(); toast('تم الحفظ');
  });
}

sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { S.me = null; } });
boot();
})();
