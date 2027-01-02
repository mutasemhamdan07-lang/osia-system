/* =====================================================================
   نظام أوسيا — المرحلة الأولى
   الطلاب المحتملون، المتابعات، الدفعات (الشُّعب)، التسجيلات، الأقساط، الدفعات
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

// هل فُتح النظام من رابط «نسيت كلمة المرور» في البريد؟ (نقرأه قبل أن تمسحه مكتبة Supabase من الرابط)
let PW_RECOVERY = /type=recovery/.test(location.hash + location.search);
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
// الوقت بنظام 12 ساعة (ص / م)
const t12 = t => { if (!t) return ''; let [h, m] = String(t).split(':').map(Number); const ap = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return `${h}:${String(m || 0).padStart(2, '0')} ${ap}`; };
const ammanHM = d => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CFG.TIMEZONE || 'Asia/Amman' });
const fdt = d => d ? new Date(d).toLocaleDateString('en-GB', { timeZone: CFG.TIMEZONE || 'Asia/Amman' }) + '، ' + t12(ammanHM(d)) : '—';
// حقل وقت بنظام 12 ساعة: ساعة + دقيقة + ص/م، والقيمة المخزنة HH:MM
const timeSel = (name, v) => { const [H, M] = (v || '').split(':').map(Number); const has = !!v && !isNaN(H); const h12 = has ? (H % 12 || 12) : ''; const ap = has && H >= 12 ? 'pm' : 'am';
  return `<span class="tsel" data-tsel="${name}" style="display:flex;gap:4px;direction:ltr"><input type="hidden" name="${name}" value="${has ? esc(v.slice(0, 5)) : ''}">
    <select data-p="h"><option value="">--</option>${[...Array(12)].map((_, i) => `<option ${h12 === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
    <select data-p="m">${['00', '15', '30', '45', ...(has && ![0, 15, 30, 45].includes(M) ? [String(M).padStart(2, '0')] : [])].map(x => `<option ${has && Number(x) === M ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <select data-p="a"><option value="am" ${ap === 'am' ? 'selected' : ''}>ص</option><option value="pm" ${ap === 'pm' ? 'selected' : ''}>م</option></select></span>`; };
const bindTimeSel = root => $$('[data-tsel]', root).forEach(w => {
  const hid = $('input', w), g = p => $(`[data-p=${p}]`, w).value;
  $$('select', w).forEach(sel => sel.addEventListener('change', () => {
    if (!g('h')) { hid.value = ''; } else { let h = Number(g('h')) % 12; if (g('a') === 'pm') h += 12; hid.value = String(h).padStart(2, '0') + ':' + g('m'); }
    hid.dispatchEvent(new Event('change'));
  }));
});
const isAdmin = () => S.me && S.me.role === 'admin';
const canVerify = () => S.me && ['admin', 'operations'].includes(S.me.role);
const isDesigner = () => S.me && S.me.role === 'designer';
const canBrochure = () => S.me && ['admin', 'operations', 'designer'].includes(S.me.role);

const L = {
  status: { new: 'جديد', contacted: 'تم التواصل', interested: 'مهتم', waiting: 'قائمة انتظار', reserved: 'حجز مقعد', enrolled: 'مسجّل', not_interested: 'غير مهتم', lost: 'فُقد' },
  source: { facebook: 'فيسبوك', instagram: 'إنستغرام', whatsapp: 'واتساب', messenger: 'ماسنجر', referral: 'توصية', website: 'الموقع', other: 'أخرى' },
  objection: { price: 'التكلفة', time: 'الوقت', content: 'المحتوى', trust: 'الثقة/الاعتماد', payment_method: 'طريقة الدفع', later: 'يفكّر / لاحقًا', other: 'أخرى' },
  temperature: { hot: 'ساخن', warm: 'دافئ', cold: 'بارد' },
  channel: { whatsapp: 'واتساب', call: 'اتصال', messenger: 'ماسنجر', instagram: 'إنستغرام', other: 'أخرى' },
  method: { bank: 'حوالة بنكية', western_union: 'ويسترن يونيون', moneygram: 'موني غرام', paypal: 'PayPal', exchange: 'شركة صرافة', cash: 'نقدًا', other: 'أخرى' },
  cohort: { collecting: 'جمع تسجيلات', scheduled: 'موعد محدد', running: 'قيد التدريب', finished: 'انتهت', cancelled: 'أُلغيت' },
  enroll: { reserved: 'محجوز (لم يدفع)', active: 'فعّال', completed: 'أنهى البرنامج', withdrawn: 'انسحب', refunded: 'مسترد' },
  role: { admin: 'إدارة', sales: 'مبيعات', operations: 'متابعة وشهادات (+ كل صفحات المبيعات)', designer: 'تصميم (رفع الكتيبات فقط)' },
  kind: { diploma: 'دبلوم', course: 'دورة', workshop: 'ورشة' },
  cert: { british_special: 'البورد البريطاني للتربية الخاصة والنطق واللغة وعلومها المساندة', british_medical: 'البورد البريطاني الطبي والعلوم المساندة', west_bridge: 'West Bridge College', aqaba: 'شهادة التربية والتعليم وتنمية الموارد البشرية (جامعة العقبة)', osia: 'شهادة أكاديمية أوسيا' },
  category: { trainer: 'أجور مدربين', ads: 'إعلانات', salary: 'رواتب', commission: 'عمولات', tools: 'أدوات واشتراكات', other: 'أخرى' }
};
const CLOSED = ['enrolled', 'not_interested', 'lost'];
const badge = (map, v, cls) => v ? `<span class="badge b-${esc(cls || v)}">${esc(map[v] || v)}</span>` : '—';
const opts = (map, sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : '') +
  Object.entries(map).map(([k, v]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const progName = id => (S.programs.find(p => p.id === id) || {}).name_ar || '—';
// الإدخال السريع يحفظ الرقم بلا اسم، فنعرض آخر أربعة أرقام بدل الاسم
const leadName = r => (r && r.full_name) || (r && r.phone ? 'بلا اسم …' + String(r.phone).replace(/\D/g, '').slice(-4) : 'بلا اسم');
const staffName = id => (S.staff.find(p => p.id === id) || {}).full_name || '—';
const programOpts = (sel, empty = 'اختر البرنامج') => `<option value="">${esc(empty)}</option>` +
  ['diploma', 'course', 'workshop'].map(k => `<optgroup label="${L.kind[k]}">` +
    S.programs.filter(p => p.kind === k && (p.active || p.id === sel))
      .map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name_ar)}</option>`).join('') + '</optgroup>').join('');
const staffOpts = (sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : '') +
  S.staff.filter(p => p.active || p.id === sel).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('');

// الموظف الذي تُحوَّل إليه أرقام المسنجر: يُختار من صفحة الموظفين (إعداد handoff_user)
const handoffTarget = () => { const id = (S.settings || {}).handoff_user; return (S.staff.find(p => p.active && p.id === id) || {}).id || ''; };
const handoffName = () => { const id = handoffTarget(); return id ? staffName(id) : 'البائع'; };
const handoffPending = r => r.handed_at && (!r.last_contact_at || r.last_contact_at < r.handed_at) && !CLOSED.includes(r.status);
const ago = ts => { const m = Math.max(0, Math.round((Date.now() - new Date(ts)) / 60000)); return m < 60 ? m + ' دقيقة' : m < 1440 ? Math.floor(m / 60) + ' ساعة' : Math.floor(m / 1440) + ' يوم'; };
function handoffForm(lead, after) {
  modal('تحويل الطالب إلى بائع', `
    <p class="full muted">سيظهر الطالب فورًا في «مهامي اليوم» عند البائع، ويبقى مسجّلًا أنك أنت من جاب الطالب.</p>
    <label>حوّله إلى<select name="to" required>${staffOpts(handoffTarget() !== lead.owner_id ? handoffTarget() : '', 'اختر البائع')}</select></label>
    <label class="full">ماذا قال الطالب في المسنجر؟<textarea name="note" placeholder="مثال: يسأل عن السعر والتقسيط، يفضّل الاتصال بعد 5 مساءً">${esc(lead.handoff_note || '')}</textarea></label>`,
  async f => {
    if (!f.to) { toast('اختر البائع', true); return false; }
    const upd = { owner_id: f.to, handed_at: new Date().toISOString(), handoff_note: f.note || null, updated_at: new Date().toISOString() };
    if (!lead.referred_by) upd.referred_by = lead.owner_id || S.me.id;
    const { error } = await sb.from('leads').update(upd).eq('id', lead.id);
    if (fail(error)) return false;
    toast('تم تحويل الطالب إلى ' + staffName(f.to));
    after ? after() : route();
  }, 'تحويل');
}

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

// أدوات البحث بالعربية: توحيد الحروف، وتقسيم النص إلى كلمات بلا «ال» التعريف
const norm = t => String(t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const stopWords = new Set(['دبلوم', 'دوره', 'ورشه', 'مصغر', 'ميني', 'mini', 'في', 'من', 'و', 'ال', 'عن']);
const words = t => norm(t).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(' ').map(w => w.replace(/^(وال|بال|لل|ال|و)(?=..)/, '')).filter(Boolean);

/* قائمة برامج قابلة للبحث + زر «إضافة دورة/دبلوم» يحفظ في جدول البرامج نفسه
   (فيظهر البرنامج الجديد في صفحة البرامج وفي كل القوائم) */
function progPicker(form) {
  const sel = $('select[name=program_id]', form);
  if (!sel) return;
  const emptyTxt = sel.options[0] ? sel.options[0].textContent : '';
  const box = document.createElement('div');
  box.innerHTML = `<input type="search" class="ppq" placeholder="🔍 ابحث عن دورة أو دبلوم" style="margin-bottom:6px">`;
  sel.parentNode.insertBefore(box, sel);
  const q = $('.ppq', box);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  const hint = document.createElement('div');
  hint.className = 'muted'; hint.style.margin = '4px 0'; hint.hidden = true;
  sel.parentNode.insertBefore(hint, sel.nextSibling);
  const canAdd = isAdmin() || canBrochure() || canVerify();
  let pane = null;
  q.oninput = () => {
    const v = norm(q.value); const ws = words(q.value).filter(w => w.length > 1 && !stopWords.has(w));
    // كل كلمة مهمة يجب أن تظهر في الاسم (بأي ترتيب)، فإن لم يطابق شيء نعرض الأقرب (نصف الكلمات على الأقل)
    const score = o => { const nw = norm(o.textContent); return ws.filter(w => nw.includes(w)).length; };
    const opts2 = $$('option', sel).filter(o => o.value);
    let need = ws.length, near = false;
    if (v && ws.length && !opts2.some(o => norm(o.textContent).includes(v) || score(o) >= need)) { need = Math.max(1, Math.ceil(ws.length / 2)); near = true; }
    let first = null, n = 0;
    const exact = v && opts2.some(o => norm(o.textContent).includes(v));
    if (v && !exact && ws.length) near = true;
    opts2.forEach(o => { const hit = !v || norm(o.textContent).includes(v) || (ws.length > 0 && score(o) >= need); o.hidden = !hit; if (hit) { n++; if (!first) first = o; } });
    $$('optgroup', sel).forEach(g => { g.hidden = ![...g.children].some(o => !o.hidden); });
    const cur = sel.selectedOptions[0];
    if (v && first && !near && (!cur || !cur.value || cur.hidden)) sel.value = first.value;
    if (v && (near || !first) && cur && cur.hidden) sel.value = '';
    hint.hidden = !v;
    const addTxt = !canAdd ? ' اطلب من الإدارة إضافته.' : first ? ' وإن لم يكن بينها، احفظه جديدًا من المربع تحت (كتبت لك الاسم).' : ' احفظه جديدًا من المربع تحت (كتبت لك الاسم).';
    hint.innerHTML = !v ? '' : !first ? `<b style="color:#dc2626">لا يوجد برنامج بهذا الاسم.</b>${addTxt}` : near ? `<b style="color:#d97706">لا يوجد اسم مطابق تمامًا.</b> في القائمة ${n} أسماء قريبة، افتحها واختر منها.${addTxt}` : `وجدت ${n} برنامج. تأكد من الاختيار في القائمة.`;
    if (v && (near || !first) && canAdd && pane) { pane.hidden = false; $('.ppn', pane).value = q.value.trim(); $('.ppk', pane).value = /دبلوم/.test(v) ? 'diploma' : /ورشه/.test(v) ? 'workshop' : 'course'; }
    else if (pane && (!v || exact)) pane.hidden = true;
  };
  if (!canAdd) return;
  const add = document.createElement('div');
  add.innerHTML = `<button type="button" class="btn sm ppbtn" style="margin-top:6px">➕ إضافة دورة أو دبلوم جديد</button>
    <div class="ppnew" hidden style="margin-top:8px;padding:10px;border:1px dashed #cbd5e1;border-radius:8px">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select class="ppk">${opts(L.kind, 'course')}</select>
        <input class="ppn" placeholder="الاسم الرسمي بالعربية" style="flex:1;min-width:220px">
        <input class="ppd" placeholder="القسم (اختياري)" list="ppdepts" style="width:160px">
        <datalist id="ppdepts">${[...new Set(S.programs.map(x => x.department))].map(d => `<option value="${esc(d)}">`).join('')}</datalist>
        <button type="button" class="btn sm primary ppsave">حفظ البرنامج</button>
      </div>
      <div class="muted" style="margin-top:4px">يُضاف إلى صفحة «البرامج» أيضًا، ويمكنك إكمال بياناته (السعر، الساعات، الشهادة) من هناك.</div>
    </div>`;
  hint.after(add);
  pane = $('.ppnew', add);
  $('.ppbtn', add).onclick = () => { pane.hidden = !pane.hidden; if (!pane.hidden) { $('.ppn', pane).value = q.value; $('.ppn', pane).focus(); } };
  $$('input', pane).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('.ppsave', pane).click(); } }));
  $('.ppsave', pane).onclick = async () => {
    const name_ar = $('.ppn', pane).value.trim(), department = $('.ppd', pane).value.trim(), kind = $('.ppk', pane).value;
    if (!name_ar) return toast('اكتب اسم البرنامج');
    const dup = S.programs.find(x => x.active && norm(x.name_ar) === norm(name_ar));
    let id = dup && dup.id;
    if (!dup) {
      const { data, error } = await sb.rpc('add_program', { p_name: name_ar, p_department: department || 'عام', p_kind: kind });
      if (fail(error)) return;
      id = data;
      await loadShared();
      toast('تمت إضافة «' + name_ar + '» إلى البرامج');
    } else toast('البرنامج موجود مسبقًا، تم اختياره');
    sel.innerHTML = programOpts(id, emptyTxt);
    sel.value = id;
    q.value = ''; pane.hidden = true; hint.hidden = false; hint.innerHTML = `✅ تم اختيار «${esc(name_ar)}»`;
  };
}

/* واتساب: رابط wa.me مجاني مع رسالة جاهزة */
function waPhone(phone) {
  let d = String(phone || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = (CFG.DEFAULT_COUNTRY_CODE || '962') + d.slice(1);
  return d.replace(/\D/g, '');
}
// قاعدة الجروب: لا يدخل الطالب جروب الواتساب قبل دفع العربون (الحد الأدنى من الإعدادات، 0 = أي دفعة)
const groupMin = () => Math.max(Number((S.settings || {}).group_min_deposit) || 0, 0.01);
const groupOK = b => Number((b || {}).paid || 0) >= groupMin();
function fillTpl(key, vars) {
  let t = S.settings[key] || '';
  if (vars.program === '—') vars = { ...vars, program: 'برامجنا' };   // لم تُحدَّد الدورة
  Object.entries(vars).forEach(([k, v]) => { t = t.split('{' + k + '}').join(v ?? ''); });
  if ('name' in vars && !vars.name) t = t.replace(/ +([،,.!؟])/g, '$1').replace(/ {2,}/g, ' ');
  return t;
}
function waLink(phone, text) {
  const p = waPhone(phone);
  if (!p) return '#';
  const web = `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  const q = `send?phone=${p}${text ? '&text=' + encodeURIComponent(text) : ''}`;
  const pref = waPref();
  if (pref === 'web') return 'https://web.whatsapp.com/' + q;
  if (pref === 'business' || pref === 'personal') {
    if (DEVICE === 'android') return `intent://${q}#Intent;scheme=whatsapp;package=${pref === 'business' ? 'com.whatsapp.w4b' : 'com.whatsapp'};S.browser_fallback_url=${encodeURIComponent(web)};end`;
    if (DEVICE === 'iphone') return (pref === 'business' ? 'whatsapp-smb://' : 'whatsapp-consumer://') + q;
  }
  return web;
}
/* أي تطبيق واتساب يفتحه هذا الجهاز؟ يُحفظ على الجهاز نفسه لكل موظف، لأن الهاتف والكمبيوتر مختلفان.
   الموقع يختار التطبيق فقط، ولا يستطيع اختيار الرقم داخل التطبيق الواحد. */
const DEVICE = /Android/i.test(navigator.userAgent) ? 'android'
  : /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iphone' : 'pc';
const WA_APPS = DEVICE === 'pc'
  ? { auto: ['تلقائي', 'كما هو الآن: يسألك المتصفح أو يفتح برنامج واتساب المثبّت'], web: ['واتساب ويب', 'يفتح في المتصفح على الرقم المربوط بواتساب ويب في هذا الكمبيوتر'] }
  : { auto: ['تلقائي', 'كما هو الآن: الهاتف يختار التطبيق'], business: ['واتساب للأعمال', 'التطبيق الذي شعاره حرف B'], personal: ['واتساب العادي', 'تطبيق واتساب الأخضر المعروف'] };
const waKey = () => 'osiaWa:' + ((S.me || {}).id || '');
function waPref() { try { const v = localStorage.getItem(waKey()); return WA_APPS[v] ? v : 'auto'; } catch (e) { return 'auto'; } }
function waSettings() {
  modal('أي واتساب تفتح أزرار النظام؟', `
    ${waWork() ? `<div class="full ok-box" style="margin:0">رقم عملك: <b dir="ltr">${esc(waWork())}</b><br>اختر التطبيق الذي عليه هذا الرقم.</div>` : ''}
    <p class="full muted">الاختيار لهذا الجهاز فقط (${DEVICE === 'pc' ? 'كمبيوتر' : DEVICE === 'android' ? 'هاتف أندرويد' : 'آيفون'}). إذا كنت تستخدم النظام من جهاز آخر فاختر عليه أيضًا.</p>
    <div class="full pick">${Object.entries(WA_APPS).map(([k, [t, d]]) => `<label class="pick-o"><input type="radio" name="wa" value="${k}" ${waPref() === k ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
    <p class="full muted">${DEVICE === 'pc' ? 'ليفتح على رقم العمل: اربط رقم العمل بواتساب ويب على هذا المتصفح، ثم اختر «واتساب ويب».' : 'إذا كان الرقمان داخل تطبيق واتساب واحد، فبدّل إلى رقم العمل من داخل واتساب قبل الضغط على الزر.'}</p>`,
  async f => {
    try { localStorage.setItem(waKey(), f.wa || 'auto'); } catch (e) { toast('المتصفح يمنع حفظ الاختيار', true); return false; }
    toast('تم الحفظ. أزرار واتساب ستفتح: ' + WA_APPS[f.wa || 'auto'][0]);
    route();
  });
}
// روابط التطبيقات (غير https) لا تُفتح في تبويب جديد
const waTarget = () => ['business', 'personal'].includes(waPref()) ? '' : 'target="_blank" rel="noopener"';
// رقم واتساب العمل لكل موظف: تكتبه الإدارة في صفحة الموظفين (إعداد wa_work:رقم الموظف)، ويظهر آخره على الزر تذكيرًا
const waWork = id => (S.settings || {})['wa_work:' + (id || (S.me || {}).id)] || '';
const waFrom = () => { const d = waWork().replace(/\D/g, ''); return d ? ` <small>(من <bdi dir="ltr">…${esc(d.slice(-4))}</bdi>)</small>` : ''; };
const waBtn = (phone, text, label = 'واتساب') => phone ?
  `<a class="btn wa sm" ${waTarget()} href="${esc(waLink(phone, text))}" ${waWork() ? `title="أرسل من رقم العمل ${esc(waWork())}"` : ''}>${esc(label)}${waFrom()}</a>` : '';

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
    sb.from('profiles').select('id,full_name,role,active,email,phone,can_consult').order('full_name'),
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
    <button class="btn primary" type="submit">دخول</button></form>
    <p style="margin-top:14px;text-align:center"><a href="#" id="forgot">نسيت كلمة المرور؟</a></p></div>`;
  $('#showpw').onchange = e => { $('#lpw').type = e.target.checked ? 'text' : 'password'; };
  $('#forgot').onclick = e => {
    e.preventDefault();
    const typed = $('#lf [name=email]').value.trim();
    modal('نسيت كلمة المرور', `
      <p class="muted full">اكتب بريدك الذي تدخل به النظام، وسيصلك رابط لاختيار كلمة مرور جديدة. إن لم تجده خلال دقائق فافتح مجلد الرسائل غير المرغوبة (Spam).</p>
      <label class="full">البريد الإلكتروني<input type="email" name="email" required dir="ltr" value="${esc(typed)}"></label>`,
    async f => {
      const { error } = await sb.auth.resetPasswordForEmail(String(f.email).trim().toLowerCase(), { redirectTo: location.origin + location.pathname });
      if (error) { toast(/rate|seconds|limit/i.test(error.message) ? 'طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.' : 'تعذر الإرسال: ' + error.message, true); return false; }
      toast('أرسلنا الرابط إلى بريدك. افتحه من نفس الجهاز.');
    }, 'أرسل الرابط');
  };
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
  { h: '#/tasks', t: 'المهام المطلوبة', i: '📌' },
  { h: '#/payers', t: 'متابعة دفعات الطلاب', i: '🧾' },
  { h: '#/leads', t: 'الطلاب والمتابعات', i: '👥' },
  { h: '#/daily', t: 'تقريري اليومي', i: '💬' },
  { h: '#/enrollments', t: 'التسجيلات والدفعات', i: '💳' },
  { h: '#/certificates', t: 'الشهادات', i: '🎓', ops: true },
  { h: '#/schedule', t: 'جدول الدورات الشهري', i: '🗓️' },
  { h: '#/cohorts', t: 'الدفعات وقوائم الانتظار', i: '📅' },
  { h: '#/programs', t: 'البرامج', i: '📚' },
  { h: '#/brochures', t: 'كتيبات الدورات', i: '📘' },
  { sec: 'الاستشارات للشركات', consult: true },
  { h: '#/consult', t: 'المؤسسات', i: '🏢', consult: true },
  { h: '#/consult/sources', t: 'مصادر الداتا', i: '📚', consult: true },
  { sec: 'الإدارة', admin: true },
  { h: '#/admin/weekly', t: 'تقرير الأسبوع', i: '🗞️', admin: true },
  { h: '#/admin/objections', t: 'تحليل الاعتراضات', i: '🗣️', admin: true },
  { h: '#/admin/handed', t: 'الطلاب المحوّلون', i: '↪️', admin: true },
  { h: '#/admin/suppliers', t: 'الموردون', i: '🏭', admin: true },
  { h: '#/invoices', t: 'الفواتير', i: '🧾', admin: true },
  { h: '#/admin/transfers', t: 'الحوالات الواردة', i: '🏦', admin: true },
  { h: '#/admin/funds', t: 'الصناديق', i: '💰', admin: true },
  { h: '#/admin/payroll', t: 'الرواتب والسلف', i: '👛', admin: true },
  { h: '#/admin/commissions', t: 'عمولات المبيعات', i: '💰', admin: true },
  { h: '#/admin/trainers', t: 'مستحقات المدربين', i: '🧑‍🏫', admin: true },
  { h: '#/admin/daily', t: 'تقارير المبيعات اليومية', i: '🗂️', admin: true },
  { h: '#/admin/handoffs', t: 'تحويلات المسنجر للمبيعات', i: '↪️', admin: true },
  { h: '#/admin/designs', t: 'تصاميم الدورات', i: '🎨', admin: true },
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
      <nav>${NAV.filter(n => isDesigner() ? ['#/brochures', '#/tasks'].includes(n.h) : true).filter(n => (!n.admin || isAdmin()) && (!n.ops || canVerify()) && (!n.consult || (typeof canConsult === 'function' && canConsult()))).map(n => n.sec
        ? `<div class="sec">${esc(n.sec)}</div>`
        : `<a href="${n.h}">${n.i} ${esc(n.t)}</a>`).join('')}</nav>
      <div class="me">${esc(S.me.full_name)}<br><span class="muted" style="color:#b9c6d6">${esc(L.role[S.me.role])}</span><br>
        ${isDesigner() ? '' : '<button class="btn sm" id="waSet">📱 إعداد واتساب</button> '}<button class="btn sm" id="chpass">تغيير كلمة المرور</button> <button class="btn sm" id="logout">تسجيل الخروج</button></div>
    </aside>
    <main class="main" id="main"></main></div>`;
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; renderLogin(); };
  if ($('#waSet')) $('#waSet').onclick = waSettings;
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
  if (PW_RECOVERY) {
    PW_RECOVERY = false;
    $('#chpass').click();
    toast('اختر كلمة مرور جديدة ثم اضغط «حفظ»');
  }
}

/* ---------------------------------------------------------------------
   الموجّه (Router)
   --------------------------------------------------------------------- */
const ROUTES = [
  [/^#\/today$/, async m => { await viewToday(m); await myTasksBanner(m); weeklyNudge(m); payersBanner(m); }],
  [/^#\/tasks$/, m => viewTasks(m)],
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
  [/^#\/schedule$/, (m) => viewSchedule(m)],
  [/^#\/programs$/, viewPrograms],
  [/^#\/brochures$/, async m => { await viewBrochures(m); if (isDesigner()) await myTasksBanner(m); }],
  [/^#\/admin\/reports$/, viewReports, true],
  [/^#\/admin\/expenses$/, viewExpenses, true],
  [/^#\/admin\/ads$/, viewAdAccounts, true],
  [/^#\/admin\/designs$/, m => viewDesigns(m), true],
  [/^#\/admin\/handed$/, m => viewHanded(m), true],
  [/^#\/admin\/weekly$/, m => viewWeekly(m), true],
  [/^#\/admin\/objections$/, m => viewObjections(m), true],
  [/^#\/admin\/suppliers$/, m => viewSuppliers(m), true],
  [/^#\/(?:admin\/)?payers$/, m => viewPayers(m)],
  [/^#\/(?:admin\/)?payer\/([\w-]+)$/, (m, id) => viewPayer(m, id)],
  [/^#\/admin\/supplier\/([\w-]+)$/, (m, id) => viewSupplier(m, id), true],
  [/^#\/admin\/transfers$/, viewTransfers, true],
  [/^#\/admin\/funds$/, viewFunds, true],
  [/^#\/admin\/payroll$/, viewPayroll, true],
  [/^#\/admin\/commissions$/, viewCommissions, true],
  [/^#\/admin\/commissions\/([\w-]+)$/, viewCommissionFile, true],
  [/^#\/admin\/trainers$/, viewTrainerDues, true],
  [/^#\/admin\/daily$/, viewAdminDaily, true],
  [/^#\/admin\/handoffs$/, viewHandoffs, true],
  [/^#\/daily$/, viewMyDaily],
  [/^#\/pipeline$/, () => { location.hash = '#/leads'; }],
  [/^#\/consult$/, m => viewConsult(m)],
  [/^#\/consult\/sources$/, m => viewConsultSources(m)],
  [/^#\/consult\/([\w-]+)$/, (m, id) => viewConsultAccount(m, id)],
  [/^#\/admin\/users$/, viewUsers, true],
  [/^#\/admin\/settings$/, viewSettings, true]
];
async function route() {
  if (!S.me) return;
  let h = location.hash || (isDesigner() ? '#/brochures' : '#/today');
  if (isDesigner() && !['#/brochures', '#/tasks'].includes(h)) { location.hash = '#/brochures'; return; }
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
  handedBadge();
}

/* ---------------------------------------------------------------------
   1) مهامي اليوم
   --------------------------------------------------------------------- */
async function viewToday(main) {
  const t = today();
  const scope = sessionStorage.getItem('todayScope') || (S.me.role === 'sales' ? 'mine' : 'all');
  let fq = sb.from('leads').select('*')
    .lte('next_follow_up', t).not('status', 'in', `(${CLOSED.join(',')})`).order('next_follow_up').limit(300);
  let nq = sb.from('leads').select('id,full_name,phone,program_id,source,created_at,owner_id').eq('status', 'new').order('created_at').limit(300);
  let uq = sb.from('leads').select('id,full_name,phone,program_id,status,next_follow_up,follow_up_count,owner_id')
    .gt('next_follow_up', t).lte('next_follow_up', addDays(t, 7)).not('status', 'in', `(${CLOSED.join(',')})`).order('next_follow_up').limit(300);
  let hq = sb.from('leads').select('id,full_name,phone,program_id,status,owner_id,referred_by,handed_at,last_contact_at,handoff_note')
    .not('handed_at', 'is', null).gte('handed_at', new Date(Date.now() - 30 * 864e5).toISOString()).order('handed_at').limit(300);
  const who = scope === 'mine' ? S.me.id : scope.startsWith('u:') ? scope.slice(2) : null;
  if (who) { fq = fq.eq('owner_id', who); nq = nq.eq('owner_id', who); uq = uq.eq('owner_id', who); hq = hq.eq('owner_id', who); }
  const csOn = typeof canConsult === 'function' && canConsult();
  let cq = csOn ? sb.from('consult_accounts').select('id,name,sector,status,next_follow_up,owner_id').lte('next_follow_up', t).not('status', 'in', '(not_fit,do_not_contact)').order('next_follow_up').limit(200) : null;
  if (cq && who) cq = cq.eq('owner_id', who);
  const [fu, nl, bal, unv, up, hd, cs] = await Promise.all([
    fq, nq,
    sb.from('enrollment_balances').select('*').gt('overdue', 0).not('status', 'in', '(withdrawn,refunded)').order('next_due_date').limit(300),
    canVerify() ? sb.from('payments').select('id,amount,method,paid_at,reference,enrollment_id,enrollments(invoice_no,lead_id,leads(full_name))').eq('verified', false).order('paid_at').limit(100) : Promise.resolve({ data: [] }),
    uq, hq, cq || Promise.resolve({ data: [] })
  ]);
  const csDue = cs.data || [];
  const upcoming = up.data || [];
  const handed = (hd.data || []).filter(handoffPending);
  const handedIds = new Set(handed.map(r => r.id));
  let overdue = bal.data || [];
  if (who) overdue = overdue.filter(r => r.seller_id === who);
  // أقساط تستحق خلال 3 أيام (تذكير قبل الموعد)
  let soonQ = sb.from('enrollment_balances').select('*').eq('overdue', 0).gt('balance', 0).gt('next_due_date', t).lte('next_due_date', addDays(t, 3)).not('status', 'in', '(withdrawn,refunded)').order('next_due_date').limit(300);
  if (who) soonQ = soonQ.eq('seller_id', who);
  const soon = (await soonQ).data || [];
  if (soon.length) {
    const [{ data: ins }] = await Promise.all([sb.from('installments').select('enrollment_id,due_date,amount').in('enrollment_id', soon.map(r => r.enrollment_id))]);
    soon.forEach(r => { r._due = Math.round(((ins || []).filter(i => i.enrollment_id === r.enrollment_id && i.due_date <= r.next_due_date).reduce((a, i) => a + Number(i.amount), 0) - Number(r.paid || 0)) * 100) / 100; });
  }
  const leadIds = [...new Set([...overdue, ...soon].map(r => r.lead_id))];
  const lm = {};
  if (leadIds.length) {
    const { data } = await sb.from('leads').select('id,full_name,phone').in('id', leadIds);
    (data || []).forEach(l => { lm[l.id] = l; });
  }
  const follow = fu.data || [], news = (nl.data || []).filter(r => !handedIds.has(r.id));
  const late = follow.filter(r => r.next_follow_up < t);

  main.innerHTML = `<div class="head"><h1>مهامي اليوم — ${esc(t)}</h1>
    <div class="actions"><select id="scope"><option value="mine">مهامي أنا</option><option value="all">كل الفريق</option>${S.staff.filter(p => p.active && p.id !== S.me.id && ['sales', 'operations'].includes(p.role)).map(p => `<option value="u:${p.id}">مهام ${esc(p.full_name)}</option>`).join('')}</select>
    ${isAdmin() ? '<button class="btn" id="newInv2">+ فاتورة جديدة</button>' : ''}
    <button class="btn" id="qeOpen">⚡ إدخال سريع</button>
    <a class="btn primary" href="#/leads?new=1" id="addLead">+ طالب جديد</a></div></div>
    <div class="grid k4">
      <div class="kpi orange"><div class="n">${follow.length - late.length}</div><div class="l">متابعات مستحقة اليوم</div></div>
      <div class="kpi red"><div class="n">${late.length}</div><div class="l">متابعات متأخرة</div></div>
      <div class="kpi"><div class="n">${news.length}</div><div class="l">طلاب جدد لم يُتواصل معهم</div></div>
      <div class="kpi red"><div class="n">${overdue.length}</div><div class="l">طلاب عليهم دفعات متأخرة</div></div>
    </div>
    ${handed.length ? `<div class="warn"><b>🔔 طلاب محوّلون ولم يُتصل بهم بعد — ${handed.length}</b> (اتصل خلال ساعة من التحويل، ثم سجّل متابعة ليختفي التنبيه)</div>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'جابه', f: r => esc(staffName(r.referred_by)) },
      { t: 'حُوّل إلى', f: r => esc(staffName(r.owner_id)) },
      { t: 'منذ', f: r => `<span class="badge ${Date.now() - new Date(r.handed_at) > 3600e3 ? 'b-bad' : 'b-orange'}">${ago(r.handed_at)}</span>` },
      { t: 'من المسنجر', f: r => esc((r.handoff_note || '').slice(0, 80)) },
      { t: '', f: r => waBtn(r.phone, fillTpl('wa_first_contact', { name: r.full_name, program: progName(r.program_id), seller: staffName(r.owner_id) })) + quickBtns(r) }
    ], handed, r => '#/lead/' + r.id)}` : ''}
    <h2>المتابعات المستحقة</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'موعد المتابعة', f: r => `<span class="${r.next_follow_up < t ? 'badge b-bad' : ''}">${esc(r.next_follow_up)}</span>` },
      { t: 'المتابعات', f: r => r.follow_up_count + (r.no_reply_count ? `<br><span class="badge b-orange">${r.no_reply_count} بلا رد</span>` : '') },
      { t: 'لماذا لم يسجّل؟', f: r => esc(L.objection[r.objection] || '—') },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: '', f: r => waBtn(r.phone, fillTpl('wa_follow_up', { name: r.full_name, program: progName(r.program_id), seller: S.me.full_name })) + quickBtns(r) }
    ], follow, r => '#/lead/' + r.id)}
    ${csDue.length ? `<h2>🏢 متابعات الاستشارات المستحقة — ${csDue.length}</h2>
    ${table([
      { t: 'المؤسسة', f: r => `<a href="#/consult/${r.id}">${esc(r.name)}</a>` },
      { t: 'القطاع', f: r => esc(csSector(r.sector)) },
      { t: 'الحالة', f: r => badge(CS.status, r.status) },
      { t: 'موعد المتابعة', f: r => `<span class="${r.next_follow_up < t ? 'badge b-bad' : ''}">${esc(r.next_follow_up)}</span>` },
      { t: 'المسؤول', f: r => esc(staffName(r.owner_id)) }
    ], csDue, r => '#/consult/' + r.id)}` : ''}
    <h2>المتابعات القادمة (خلال 7 أيام) — ${upcoming.length}</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'موعد المتابعة', f: r => esc(r.next_follow_up) + (r.next_follow_up === addDays(t, 1) ? ' <span class="badge b-orange">غدًا</span>' : '') },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) }
    ], upcoming, r => '#/lead/' + r.id)}
    <h2>طلاب جدد بانتظار أول تواصل</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'المصدر', f: r => esc(L.source[r.source] || r.source) },
      { t: 'تاريخ الإضافة', f: r => esc(fdt(r.created_at)) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: '', f: r => waBtn(r.phone, fillTpl('wa_first_contact', { name: r.full_name, program: progName(r.program_id), seller: S.me.full_name })) }
    ], news, r => '#/lead/' + r.id)}
    ${soon.length ? `<h2>⏰ أقساط تستحق خلال 3 أيام — ذكّرهم قبل الموعد (${soon.length})</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc((lm[r.lead_id] || {}).full_name || '')}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'المبلغ', num: true, f: r => money(r._due) },
      { t: 'الموعد', f: r => esc(r.next_due_date) + (r.next_due_date === addDays(t, 1) ? ' <span class="badge b-orange">غدًا</span>' : '') },
      { t: 'البائع', f: r => esc(staffName(r.seller_id)) },
      { t: '', f: r => waBtn((lm[r.lead_id] || {}).phone, fillTpl('wa_installment_soon', { name: (lm[r.lead_id] || {}).full_name, amount: r._due, program: progName(r.program_id), due: r.next_due_date }), 'تذكير قبل الموعد') }
    ], soon, r => '#/enrollment/' + r.enrollment_id)}` : ''}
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
  $('#qeOpen').onclick = () => quickModal();
  bindQuick(main, [...follow, ...handed]);
  $('#addLead').onclick = e => { e.preventDefault(); leadForm(); };
  if ($('#newInv2')) $('#newInv2').onclick = newInvoiceForm;
  $$('[data-verify]', main).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('payments').update({ verified: true }).eq('id', b.dataset.verify);
    if (!fail(error)) { toast('تم تأكيد الدفعة'); route(); }
  });
}

/* ---------------------------------------------------------------------
   2) الطلاب والمتابعات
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
  modal(isNew ? 'طالب جديد' : 'تعديل بيانات الطالب', `
    <label>الاسم الكامل *<input name="full_name" required value="${esc(lead.full_name)}"></label>
    <label>رقم الهاتف / واتساب *<input name="phone" required dir="ltr" placeholder="+962 7..." value="${esc(lead.phone)}"></label>
    <label>الدولة<input name="country" value="${esc(lead.country)}"></label>
    <label>المدينة<input name="city" value="${esc(lead.city)}"></label>
    <label>التخصص / المهنة<input name="specialty" value="${esc(lead.specialty)}"></label>
    <label>البرنامج المهتم به<select name="program_id">${programOpts(lead.program_id)}</select></label>
    <label>المصدر<select name="source">${opts(L.source, lead.source || 'facebook')}</select></label>
    <label>الحساب الإعلاني<select name="ad_account_id">${adOpts(lead.ad_account_id)}</select></label>
    <label>الحملة / الإعلان<input name="campaign" value="${esc(lead.campaign)}"></label>
    <label>البائع المسؤول<select name="owner_id" ${!isNew && !canVerify() ? 'disabled' : ''}>${staffOpts(lead.owner_id || S.me.id)}</select></label>
    ${isNew ? `<label>حوّله مباشرة إلى بائع؟<select name="handoff_to"><option value="">لا، سأتابعه بنفسي</option>${S.staff.filter(p => p.active && (p.role === 'sales' || p.id === handoffTarget()) && p.id !== S.me.id).map(p => `<option value="${p.id}">نعم، إلى ${esc(p.full_name)}</option>`).join('')}</select></label>
    <label class="full">ماذا قال الطالب في المسنجر؟ (للتحويل)<input name="handoff_note" placeholder="يسأل عن السعر، يفضّل الاتصال مساءً…"></label>` : ''}
    <label>الحالة<select name="status">${opts(L.status, lead.status || 'new')}</select></label>
    <label>درجة الاهتمام<select name="temperature">${opts(L.temperature, lead.temperature, '—')}</select></label>
    <label>الاعتراض الرئيسي<select name="objection">${opts(L.objection, lead.objection, 'لا يوجد')}</select></label>
    <label>موعد المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(lead.next_follow_up || (isNew ? today() : ''))}"></label>
    <label class="full">تفاصيل الاعتراض<input name="objection_details" value="${esc(lead.objection_details)}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(lead.notes)}</textarea></label>`,
  async f => {
    if (!isNew && !canVerify()) delete f.owner_id;
    if (isNew) {
      const hto = f.handoff_to; delete f.handoff_to;
      if (hto) { f.referred_by = S.me.id; f.owner_id = hto; f.handed_at = new Date().toISOString(); }
      if (!f.handoff_note) delete f.handoff_note;
      const { data: dup } = await sb.from('leads').select('id,full_name,owner_id').eq('phone', f.phone).limit(1);
      if (dup && dup.length && !confirm(`هذا الرقم مسجّل مسبقًا باسم "${dup[0].full_name || 'بلا اسم'}" مع ${staffName(dup[0].owner_id)}. هل تريد إضافته مرة أخرى؟`)) return false;
      const { data, error } = await sb.from('leads').insert(f).select('id').single();
      if (fail(error)) return false;
      toast(hto ? 'تمت إضافة الطالب وتحويله إلى ' + staffName(hto) : 'تمت إضافة الطالب');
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
  main.innerHTML = `<div class="head"><h1>الطلاب والمتابعات</h1>
    <div class="actions"><button class="btn" id="csv">تصدير Excel (CSV)</button><button class="btn primary" id="add">+ طالب جديد</button></div></div>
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
      { t: 'الاسم', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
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
  main.innerHTML = `<div class="head"><h1>${esc(leadName(lead))} ${badge(L.status, lead.status)}</h1>
    <div class="actions">
      ${waBtn(lead.phone, fillTpl('wa_first_contact', vars), 'رسالة ترحيب')}
      ${waBtn(lead.phone, fillTpl('wa_follow_up', vars), 'رسالة متابعة')}
      <button class="btn" id="edit">تعديل</button>
      ${CLOSED.includes(lead.status) || !handoffTarget() ? '' : `<button class="btn orange" id="handoff">↪️ تحويل لـ${esc(handoffName())}</button>`}
      <button class="btn green" id="enroll">تسجيل في برنامج</button>
      ${canVerify() ? '<button class="btn danger" id="del">حذف</button>' : ''}</div></div>
  <div class="grid c2">
    <div class="card"><dl class="dl">
      <dt>الهاتف</dt><dd dir="ltr" style="text-align:right">${esc(lead.phone)}</dd>
      <dt>الدولة / المدينة</dt><dd>${esc([lead.country, lead.city].filter(Boolean).join(' — ') || '—')}</dd>
      <dt>التخصص</dt><dd>${esc(lead.specialty || '—')}</dd>
      <dt>البرنامج</dt><dd>${esc(pn)}</dd>
      <dt>الدفعة المنتظرة</dt><dd><select id="cohortSel"><option value="">— غير محددة —</option>${(cohorts || []).filter(c => c.program_id === lead.program_id || c.id === lead.cohort_id).map(c => `<option value="${c.id}" ${c.id === lead.cohort_id ? 'selected' : ''}>${esc(c.title || '')} ${esc(c.start_date || '')}</option>`).join('')}</select></dd>
      <dt>المصدر</dt><dd>${esc(L.source[lead.source])} ${lead.ad_account_id ? '— <b dir="ltr">' + esc(adName(lead.ad_account_id)) + '</b>' : ''} ${lead.campaign ? '— ' + esc(lead.campaign) : ''}</dd>
      <dt>البائع</dt><dd>${esc(staffName(lead.owner_id))}</dd>
      ${lead.referred_by ? `<dt>جابه</dt><dd>${esc(staffName(lead.referred_by))} — حُوّل ${esc(fdt(lead.handed_at))} ${handoffPending(lead) ? `<span class="badge b-bad">لم يُتصل به بعد (${ago(lead.handed_at)})</span>` : '<span class="badge b-ok">تم التواصل</span>'}</dd>` : ''}
      ${lead.handoff_note ? `<dt>من المسنجر</dt><dd style="white-space:pre-wrap">${esc(lead.handoff_note)}</dd>` : ''}
      <dt>درجة الاهتمام</dt><dd>${badge(L.temperature, lead.temperature)}</dd>
      <dt>الاعتراض</dt><dd>${esc(L.objection[lead.objection] || '—')} ${lead.objection_details ? '— ' + esc(lead.objection_details) : ''}</dd>
      <dt>المتابعة القادمة</dt><dd>${esc(lead.next_follow_up || '—')}</dd>
      <dt>عدد المتابعات</dt><dd>${lead.follow_up_count}</dd>
      <dt>أُضيف في</dt><dd>${esc(fdt(lead.created_at))}</dd>
      <dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(lead.notes || '—')}</dd></dl>
      ${cohort ? '' : ''}
    </div>
    <div class="card"><h3>تسجيل متابعة جديدة</h3>
      ${lead.status === 'enrolled' ? '' : `<div class="actions" style="margin-bottom:10px">${quickBtns(lead)}</div>
      ${lead.no_reply_count ? `<p class="muted">${lead.status === 'lost' && lead.no_reply_count >= 2 ? 'خرج من قائمة المتابعة تلقائيًا بعد متابعتين بلا رد. إن عاد وتواصل، سجّل متابعة وغيّر حالته.' : `متابعات متتالية بلا رد: ${lead.no_reply_count} من 2`}</p>` : ''}`}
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
  bindQuick(main, [lead]);
  if ($('#handoff')) $('#handoff').onclick = () => handoffForm(lead);
  $('#enroll').onclick = () => {
    if (!lead.full_name) { toast('اكتب اسم الطالب أولًا ليظهر على الفاتورة، ثم اضغط «تسجيل في برنامج»', true); return leadForm(lead); }
    enrollForm(lead, cohorts || []);
  };
  $('#cohortSel').onchange = async e => {
    const v = e.target.value || null;
    const upd = { cohort_id: v, updated_at: new Date().toISOString() };
    if (v && ['new', 'contacted', 'interested'].includes(lead.status)) upd.status = 'waiting';
    const { error } = await sb.from('leads').update(upd).eq('id', id);
    if (!fail(error)) { toast('تم الحفظ'); route(); }
  };
  if ($('#del')) $('#del').onclick = async () => {
    if (!confirm('حذف الطالب وكل متابعاته نهائيًا؟')) return;
    const { error, count } = await sb.from('leads').delete({ count: 'exact' }).eq('id', id);
    if (fail(error)) return;
    if (!count) return toast('لم يُحذف: الحذف للإدارة وبراءة فقط', true);
    toast('تم الحذف'); location.hash = '#/leads';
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
    <label>السعر الأصلي ($)<input type="number" step="any" min="0" name="list_price" value="${esc(p.list_price_usd || '')}"></label>
    <label>السعر المتفق عليه ($) *<input type="number" step="any" min="0" name="agreed_price" required></label>
    <label>نوع الخصم / المنحة<input name="scholarship" placeholder="مثال: خصم مبكر 60%"></label>
    <label>عدد الدفعات<select name="parts"><option value="1">دفعة واحدة</option><option value="2">دفعتان</option></select></label>
    <label>تاريخ الدفعة الأولى<input type="date" name="due1" value="${esc(today())}"></label>
    <label>تاريخ الدفعة الثانية<input type="date" name="due2" value="${esc(addDays(today(), 30))}"></label>
    <label>مبلغ الدفعة الأولى ($)<input type="number" step="any" min="0" name="amount1" placeholder="تلقائي: النصف"></label>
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
        { t: '', f: r => (Number(r.overdue) > 0 ? waBtn(r.lead.phone, fillTpl('wa_payment_reminder', { name: r.lead.full_name, amount: r.overdue, program: progName(r.program_id), due: fdate(r.next_due_date) }), 'تذكير') : '') +
            (isAdmin() ? ` <button class="btn sm danger" data-delen="${r.enrollment_id}" title="حذف التسجيل">🗑️ حذف</button>` : '') }
      ], rows, r => '#/enrollment/' + r.enrollment_id);
    bindRowLinks($('#list'));
    $$('[data-delen]', $('#list')).forEach(b => b.onclick = async e => {
      e.preventDefault(); e.stopPropagation();
      const r = rows.find(x => x.enrollment_id === b.dataset.delen);
      if (!confirm(`حذف تسجيل «${r.lead.full_name}» (${r.invoice_no}) مع أقساطه ودفعاته نهائيًا؟ لا يمكن التراجع.`)) return;
      const { error, count } = await sb.from('enrollments').delete({ count: 'exact' }).eq('id', r.enrollment_id);
      if (fail(error)) return;
      if (!count) return toast('لم يُحذف: الحذف للإدارة وبراءة فقط', true);
      toast('تم حذف التسجيل'); load();
    });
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
    <div class="actions"><a class="btn" href="#/lead/${lead.id}">ملف الطالب</a>${isAdmin() ? `<a class="btn" href="#/invoice/${e.id}">الفاتورة</a>` : ''}
    ${Number(b.overdue) > 0 ? waBtn(lead.phone, fillTpl('wa_payment_reminder', { name: lead.full_name, amount: b.overdue, program: progName(e.program_id), due: fdate(b.next_due_date) }), 'تذكير بالدفع') : ''}
    <button class="btn green" id="pay">+ تسجيل دفعة</button>
    ${isAdmin() ? '<button class="btn danger" id="del">حذف</button>' : ''}</div></div>
    ${!paidFull && e.in_group ? '<div class="warn">تنبيه: الطالب داخل جروب الواتساب ولم يُكمل الدفع.</div>' : ''}
    ${!groupOK(b) ? `<div class="warn">⛔ لا يُضاف الطالب لجروب الواتساب بعد: دفع ${money(b.paid)} والعربون المطلوب ${groupMin() > 0.01 ? money(groupMin()) : 'أي دفعة'}.</div>` : !e.in_group ? '<div class="ok-box">✅ دفع الطالب العربون، ويمكن إضافته لجروب الواتساب الآن.</div>' : ''}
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
          <label>السعر الأصلي<input type="number" step="any" name="list_price" value="${esc(e.list_price)}"></label>
          <label>السعر المتفق عليه<input type="number" step="any" name="agreed_price" value="${esc(e.agreed_price)}"></label>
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
    if (f.in_group && !e.in_group && !groupOK(b)) {
      if (!isAdmin()) { toast('لا يمكن إضافة الطالب للجروب قبل دفع العربون. سجّل دفعته أولًا.', true); return; }
      if (!confirm('الطالب لم يدفع العربون بعد. هل تريد تسجيله داخل الجروب استثناءً؟')) return;
    }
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
    <label>المبلغ ($)<input type="number" step="any" min="0.01" name="amount" required></label>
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
    const { error, count } = await sb.from('enrollments').delete({ count: 'exact' }).eq('id', id);
    if (fail(error)) return;
    if (!count) return toast('لم يُحذف: الحذف للإدارة وبراءة فقط', true);
    toast('تم الحذف'); location.hash = '#/enrollments';
  };
}

// اسم البائع: يختاره المدير فقط، ولا يُطبع على الفاتورة
const sellerField = sel => isAdmin() ? `<label>البائع (لا يظهر على الفاتورة)<select name="seller_id">${staffOpts(sel)}</select></label>` : '';

/* حساب السعر: آخر ما كتبه المستخدم (المبلغ المطلوب أو نسبة الخصم) يبقى ثابتًا،
   وتغيير السعر الأصلي أو البرنامج يعدّل الآخر فقط */
function bindInvoicePrice(form, onChange = () => {}) {
  const ps = $('select[name=program_id]', form), lp = $('input[name=list_price]', form), dc = $('input[name=disc]', form), ap = $('input[name=agreed_price]', form), box = $('.usdHint', form);
  let keepPrice = ap.value !== '';
  const setDisc = () => { dc.value = Number(lp.value) > 0 && ap.value !== '' ? Math.max(0, Math.round((1 - ap.value / lp.value) * 10000) / 100) : ''; };
  const setPrice = () => { if (Number(lp.value) > 0 && dc.value !== '') ap.value = Math.round(lp.value * (1 - dc.value / 100) * 100) / 100; };
  const done = () => { box.innerHTML = Number(ap.value) > 0 ? `المبلغ على الفاتورة: <b>${money(ap.value)}</b> دولار أمريكي (يعادل ${jodTxt(ap.value)} تقريبًا، للعلم فقط)` : 'كل المبالغ هنا بالدولار الأمريكي'; onChange(); };
  const listChanged = () => { if (keepPrice) setDisc(); else setPrice(); done(); };
  ps.onchange = () => { const pp = S.programs.find(x => x.id === ps.value); if (pp && pp.list_price_usd) { lp.value = pp.list_price_usd; listChanged(); } };
  lp.oninput = listChanged;
  dc.oninput = () => { keepPrice = dc.value === '' && ap.value !== ''; setPrice(); done(); };
  ap.oninput = () => { keepPrice = ap.value !== ''; setDisc(); done(); };
  if (keepPrice) setDisc();
  done();
}

/* تعديل فاتورة صدرت: الطالب والبرنامج والمبلغ والدفعات والبائع. رقم الفاتورة وتاريخ إصدارها لا يتغيران */
function editInvoiceForm(e, inst, paid) {
  const l = e.leads || {}, r2 = n => Math.round(n * 100) / 100;
  const rows = inst.length ? inst : [{ id: '', due_date: addDays(String(e.created_at).slice(0, 10), 30), amount: e.agreed_price }];
  const many = rows.length > 1;
  const form = modal('تعديل الفاتورة ' + e.invoice_no, `
    <label>اسم الطالب *<input name="full_name" required value="${esc(l.full_name)}"></label>
    <label>الهاتف / واتساب *<input name="phone" required dir="ltr" value="${esc(l.phone)}"></label>
    <label>الدولة<input name="country" value="${esc(l.country)}"></label>
    ${sellerField(e.seller_id)}
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(e.program_id)}</select></label>
    <label>السعر الأصلي (دولار أمريكي $)<input type="number" step="any" min="0" name="list_price" value="${esc(e.list_price)}"></label>
    <label>نسبة الخصم %<input type="number" step="any" min="0" max="100" name="disc"></label>
    <label>المبلغ المطلوب (دولار أمريكي $) *<input type="number" step="any" min="0" name="agreed_price" required value="${esc(e.agreed_price)}"></label>
    <label>نوع الخصم / المنحة<input name="scholarship" placeholder="اختياري" value="${esc(e.scholarship)}"></label>
    <p class="usdHint muted full"></p>
    ${rows.map((r, i) => `<label>${many ? `تاريخ الدفعة ${i + 1}` : 'تاريخ الاستحقاق'} *<input type="date" name="due_${i}" required value="${esc(r.due_date)}"></label>
      ${many ? `<label>مبلغ الدفعة ${i + 1} ($) *<input type="number" step="any" min="0.01" name="amt_${i}" required value="${esc(r.amount)}"></label>` : ''}`).join('')}
    ${paid > 0 ? `<p class="muted full">دفع الطالب ${money(paid)} من هذه الفاتورة، ولا تتغير دفعاته المسجلة بهذا التعديل.</p>` : ''}
    <p class="muted full">رقم الفاتورة وتاريخ إصدارها لا يتغيران. بعد الحفظ نزّل ملف PDF من جديد، لأن الملف القديم لا يتحدث وحده.</p>`,
  async f => {
    const price = r2(Number(f.agreed_price)), list = r2(Number(f.list_price || price));
    if (!(price > 0)) { toast('أدخل المبلغ المطلوب', true); return false; }
    if (price < paid) { toast(`المبلغ المطلوب أقل مما دفعه الطالب (${money(paid)})`, true); return false; }
    const amts = rows.map((r, i) => many ? r2(Number(f['amt_' + i])) : price);
    const total = r2(amts.reduce((a, x) => a + x, 0));
    if (total !== price) { toast(`مجموع الدفعات ${money(total)} ولا يساوي المبلغ المطلوب ${money(price)}`, true); return false; }
    if (f.full_name !== l.full_name || f.phone !== l.phone || f.country !== (l.country || null)) {
      const { error } = await sb.from('leads').update({ full_name: f.full_name, phone: f.phone, country: f.country }).eq('id', e.lead_id);
      if (fail(error)) return false;
    }
    const up = { program_id: f.program_id, list_price: list, agreed_price: price, scholarship: f.scholarship };
    if (isAdmin() && f.seller_id) up.seller_id = f.seller_id;
    const { error } = await sb.from('enrollments').update(up).eq('id', e.id);
    if (fail(error)) return false;
    for (const [i, r] of rows.entries()) {
      const v = { due_date: f['due_' + i], amount: amts[i] };
      const res = r.id ? await sb.from('installments').update(v).eq('id', r.id) : await sb.from('installments').insert({ ...v, enrollment_id: e.id });
      if (fail(res.error)) return false;
    }
    toast('تم تعديل الفاتورة ' + e.invoice_no);
    route();
  }, 'حفظ التعديل');
  // عند تغيير المبلغ تتوزع الدفعات بنفس نسبها، ويمكن تعديلها يدويًا بعد ذلك
  const ap = $('input[name=agreed_price]', form), base = rows.reduce((a, r) => a + Number(r.amount), 0);
  let last = ap.value;
  bindInvoicePrice(form, () => {
    if (!many || ap.value === last || !(Number(ap.value) > 0)) return;
    last = ap.value;
    let left = Number(ap.value);
    rows.forEach((r, i) => { const v = i === rows.length - 1 ? r2(left) : r2(ap.value * r.amount / base); left -= v; $(`input[name=amt_${i}]`, form).value = v; });
  });
}

/* فاتورة جديدة مباشرة من بيانات الطالب (تنشئ الطالب والتسجيل والأقساط معًا) */
function newInvoiceForm() {
  const form = modal('فاتورة جديدة', `
    <label>اسم الطالب *<input name="full_name" required></label>
    <label>الهاتف / واتساب *<input name="phone" required dir="ltr" placeholder="+962 7..."></label>
    <label>الدولة<input name="country"></label>
    <label>المصدر<select name="source">${opts(L.source, 'facebook')}</select></label>
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(null)}</select></label>
    <label>السعر الأصلي (دولار أمريكي $)<input type="number" step="any" min="0" name="list_price"></label>
    <label>نسبة الخصم %<input type="number" step="any" min="0" max="100" name="disc"></label>
    <label>المبلغ المطلوب (دولار أمريكي $) *<input type="number" step="any" min="0" name="agreed_price" required></label>
    <label>نوع الخصم / المنحة<input name="scholarship" placeholder="اختياري"></label>
    <p class="usdHint muted full"></p>
    ${sellerField(S.me.id)}
    <label>عدد الدفعات<select name="parts"><option value="1">دفعة واحدة</option><option value="2">دفعتان</option></select></label>
    <label>تاريخ الاستحقاق (الدفعة الأولى)<input type="date" name="due1" value="${esc(addDays(today(), 30))}"></label>
    <label class="p2">مبلغ الدفعة الأولى ($)<input type="number" step="any" min="0" name="amount1" placeholder="تلقائي: النصف"></label>
    <label class="p2">تاريخ الدفعة الثانية<input type="date" name="due2" value="${esc(addDays(today(), 60))}"></label>
    <p class="muted full">رقم الفاتورة يصدر تلقائيًا بالتسلسل بعد آخر فاتورة، ولا يمكن تكراره أو تغييره.</p>`,
  async f => {
    const price = Number(f.agreed_price);
    if (!(price > 0)) { toast('أدخل المبلغ المطلوب', true); return false; }
    let leadId;
    const { data: found } = await sb.from('leads').select('id,full_name,country').eq('phone', f.phone).limit(1);
    if (found && found.length) {
      if (!confirm(`هذا الرقم مسجّل باسم "${found[0].full_name || 'بلا اسم'}". هل تريد إصدار الفاتورة على نفس الطالب؟`)) return false;
      leadId = found[0].id;
      await sb.from('leads').update({ status: 'reserved', program_id: f.program_id, full_name: found[0].full_name || f.full_name, country: found[0].country || f.country, updated_at: new Date().toISOString() }).eq('id', leadId);
    } else {
      const { data: nl, error: le } = await sb.from('leads').insert({ full_name: f.full_name, phone: f.phone, country: f.country, source: f.source, program_id: f.program_id, status: 'reserved' }).select('id').single();
      if (fail(le)) return false;
      leadId = nl.id;
    }
    const { data: en, error } = await sb.from('enrollments').insert({
      lead_id: leadId, program_id: f.program_id, seller_id: (isAdmin() && f.seller_id) || S.me.id,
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
  bindInvoicePrice(form);
  const parts = $('select[name=parts]', form);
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
      <button class="btn" id="editInv">✏️ تعديل الفاتورة</button>
      <button class="btn" id="print">🖨 طباعة</button>
      ${l.phone ? `<button class="btn wa" id="wa">إرسال الفاتورة PDF واتساب</button>` : ''}
      ${balance > 0 ? '<button class="btn green" id="payInv">✔ الطالب دفع — إصدار سند قبض</button>' : ''}
      <a class="btn" href="#/enrollment/${e.id}">رجوع</a></div>
    <p class="no-print" id="invSeller">البائع: <b>${esc(staffName(e.seller_id) || '—')}</b><span class="muted">(داخل النظام فقط، لا يظهر على فاتورة الطالب)</span></p>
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
  $('#editInv').onclick = () => editInvoiceForm(e, inst || [], paid);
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

// الملف يُرسم دائمًا من نسخة بعرض A4 كامل (794px) خارج الشاشة، فيخرج نفسه من الموبايل والكمبيوتر
async function makeInvoicePdf(source) {
  const W = 794;
  const box = document.createElement('div');
  box.className = 'no-print';
  box.style.cssText = `position:fixed;top:0;left:-10000px;width:${W}px;pointer-events:none`;
  const node = source.cloneNode(true);
  node.style.zoom = '1';
  box.appendChild(node); document.body.appendChild(box);
  try { return await renderPdf(node, W); } finally { box.remove(); }
}
async function renderPdf(node, W) {
  await Promise.all([
    loadScript('https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js'),
    loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'),
  ]);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const H = node.scrollHeight;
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


// رابط الحساب الإعلاني: يقبل اللصق بدون https:// ، ويرفض ما ليس رابطًا. يعيد null للفارغ و false للخطأ
function adLink(v) {
  v = String(v || '').trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { if (!/\s/.test(v) && new URL(v).hostname.includes('.')) return v; } catch { /* ليس رابطًا */ }
  toast('الرابط غير صحيح. انسخه من شريط العنوان والصقه كما هو', true);
  return false;
}
const adLinkInput = v => `<label class="full">رابط الحساب الإعلاني<input name="link" dir="ltr" inputmode="url" placeholder="https://adsmanager.facebook.com/..." value="${esc(v || '')}"></label>`;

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
    <div class="filters"><input id="adq" type="search" placeholder="🔍 اكتب اسم الحساب الإعلاني أو اسم الدورة" style="min-width:360px;font-size:16px"> <span class="muted" id="adn"></span></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi ${sum(rows, 'debt') > 0 ? 'red' : 'green'}"><div class="n">${money(sum(rows, 'debt'))}</div><div class="l">مجموع ما يطلبه فيسبوك من كل الحسابات</div></div>
      <div class="kpi"><div class="n">${rows.filter(r => Number(r.debt) > 0).length}</div><div class="l">حسابات عليها مبلغ مطلوب</div></div>
      <div class="kpi"><div class="n">${act.length}</div><div class="l">حسابات فعّالة</div></div>
    </div>
    <p class="muted">اضغط «تحديث» لتسجيل المبلغ الذي يطلبه فيسبوك والبطاقة والملاحظات. كل تحديث يُحفظ في «السجل».</p>
    ${table([
      { t: 'الحساب', f: r => `<b dir="ltr">${esc(r.name)}</b>${r.active ? '' : ' <span class="badge b-bad">متوقف</span>'}` },
      { t: 'الرابط', f: r => r.link ? `<a class="btn sm" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">🔗 فتح الحساب</a>` : `<button class="btn sm" data-edit="${r.id}">+ إضافة رابط</button>` },
      { t: 'الدورة / الدبلوم الحالي', f: r => esc(r.program_id ? progName(r.program_id) : '—') },
      { t: 'رقم البطاقة', f: r => r.card_last4 ? `<span dir="ltr">•••• ${esc(r.card_last4)}</span>` : '<span class="muted">—</span>' },
      { t: 'المبلغ الذي يطلبه فيسبوك', num: true, f: r => Number(r.debt) > 0 ? `<b style="color:#dc2626">${money(r.debt)}</b>` : '<span class="muted">$0</span>' },
      { t: 'ملاحظات', f: r => esc(r.notes || '') },
      { t: '', f: r => `<button class="btn sm primary" data-up="${r.id}">تحديث</button> <button class="btn sm" data-log="${r.id}">السجل</button> <button class="btn sm" data-edit="${r.id}">تعديل</button>` }
    ], rows)}`;

  // ===== تكلفة التسجيل: صرف الإعلانات مقابل الطلاب والتسجيلات لكل برنامج =====
  const AF = S.adCostF || (S.adCostF = { from: today().slice(0, 8) + '01', to: today() });
  const costBox = document.createElement('div');
  costBox.innerHTML = `<h2 style="margin-top:22px">تكلفة التسجيل لكل برنامج</h2>
    <div class="filters"><label>من <input type="date" id="acFrom" value="${esc(AF.from)}"></label><label>إلى <input type="date" id="acTo" value="${esc(AF.to)}"></label>
      <button class="btn sm" id="acMonth">هذا الشهر</button><button class="btn sm" id="acLast">الشهر الماضي</button>
      <button class="btn sm primary" id="acPaste">📥 لصق صرف فيسبوك</button></div>
    <div id="acBody"><div class="empty">جارٍ الحساب…</div></div>`;
  main.appendChild(costBox);
  const setAF = (a, b2) => { AF.from = a; AF.to = b2; route(); };
  $('#acFrom').onchange = ev => setAF(ev.target.value || AF.from, AF.to);
  $('#acTo').onchange = ev => setAF(AF.from, ev.target.value || AF.to);
  $('#acMonth').onclick = () => setAF(today().slice(0, 8) + '01', today());
  $('#acPaste').onclick = () => modal('لصق صرف فيسبوك', `
    <p class="full muted">كل أحد تصلك رسالة «صرف فيسبوك الأسبوعي» من Claude. انسخ الأسطر التي تبدأ بـ META| كما هي والصقها هنا، فيُحسب الصرف وتكلفة التسجيل لكل برنامج تلقائيًا. لصق نفس الأيام مرتين لا يكرر الأرقام.</p>
    <label class="full">الأسطر<textarea name="txt" rows="10" dir="ltr" placeholder="META|1365901695313869|OSIA 25|2026-12-20|12.40|3" required></textarea></label>`,
  async f => {
    const rowsIn = String(f.txt || '').split(/\r?\n/).map(l => l.trim()).filter(l => l.startsWith('META|')).map(l => { const [, id, name, day, spend, leads] = l.split('|'); return { meta_account_id: (id || '').trim(), account_name: (name || '').trim(), day: (day || '').trim(), spend_usd: Number(spend) || 0, meta_leads: leads ? Number(leads) || null : null }; });
    if (!rowsIn.length) { toast('لم أجد أسطرًا تبدأ بـ META|', true); return false; }
    const { data, error } = await sb.rpc('ingest_meta_spend', { p_rows: rowsIn });
    if (fail(error)) return false;
    toast(`تم حفظ ${data} يوم صرف من فيسبوك`); route();
  }, 'حفظ');
  $('#acLast').onclick = () => { const f1 = addDays(today().slice(0, 8) + '01', -1); setAF(f1.slice(0, 8) + '01', f1); };
  (async () => {
    const toTs = addDays(AF.to, 1);
    const [{ data: lg0 }, { data: ens }, { data: lds }, { data: ms, error: msErr }] = await Promise.all([
      sb.from('ad_account_log').select('account_id,program_id,daily_spend').gte('log_date', AF.from).lte('log_date', AF.to),
      sb.from('enrollments').select('program_id,agreed_price,status').not('invoice_no', 'like', 'OLD-%').gte('created_at', AF.from).lt('created_at', toTs),
      sb.from('leads').select('program_id').gte('created_at', AF.from).lt('created_at', toTs),
      sb.from('meta_spend_daily').select('meta_account_id,account_name,day,spend_usd,meta_leads,synced_at').gte('day', AF.from).lte('day', AF.to)
    ]);
    // الصرف من فيسبوك تلقائيًا (إن وُجد)، والإدخال اليدوي فقط للحسابات غير المربوطة بفيسبوك
    const byMeta = {}; rows.forEach(r => { if (r.meta_account_id) byMeta[r.meta_account_id] = r; });
    const metaRows = msErr ? [] : (ms || []);
    const unmapped = {};
    const lgMeta = [];
    metaRows.forEach(x => { const a = byMeta[x.meta_account_id];
      if (a) lgMeta.push({ account_id: a.id, program_id: a.program_id, daily_spend: Number(x.spend_usd || 0) });
      else if (Number(x.spend_usd) > 0) { const u = (unmapped[x.meta_account_id] ||= { id: x.meta_account_id, name: x.account_name, spend: 0 }); u.spend += Number(x.spend_usd); } });
    const metaAcc = new Set(rows.filter(r => r.meta_account_id).map(r => r.id));
    const lg = [...lgMeta, ...(lg0 || []).filter(x => !metaAcc.has(x.account_id))];
    const lastSync = metaRows.reduce((m, x) => x.synced_at > m ? x.synced_at : m, '');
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
      <p class="muted">${lastSync ? `✅ الصرف من فيسبوك (آخر لصق ${esc(fdt(lastSync))}). الحسابات المربوطة بفيسبوك لا تحتاج إدخالًا يدويًا.` : 'لم يُلصق صرف من فيسبوك بعد. اضغط «📥 لصق صرف فيسبوك» وألصق الأسطر من رسالة Claude الأسبوعية.'} التسجيلات = الفواتير الجديدة في الفترة نفسها للبرنامج نفسه. اربط كل حساب ببرنامجه من زر «تعديل» في جدول الحسابات حتى تُحسب تكلفة التسجيل لكل برنامج.</p>
      ${Object.keys(unmapped).length ? `<div class="warn"><b>حسابات في فيسبوك صرفت ولم تُربط بحساب في النظام:</b>
        ${Object.values(unmapped).sort((a, b2) => b2.spend - a.spend).map(u => `<div style="margin:6px 0"><b dir="ltr">${esc(u.name || u.id)}</b> — ${money(u.spend)}
          <select data-mapsel="${esc(u.id)}"><option value="">اربطه بـ…</option>${rows.filter(r => !r.meta_account_id).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}<option value="new">➕ أنشئ حسابًا جديدًا بهذا الاسم</option></select></div>`).join('')}</div>` : ''}
      ${table([
        { t: 'البرنامج', f: o => o.id ? esc(progName(o.id)) : '<span class="muted">حساب بلا برنامج محدد</span>' },
        { t: 'الصرف', num: true, f: o => money(o.spend) },
        { t: 'طلاب جدد', num: true, f: o => o.leads },
        { t: 'تكلفة الطالب', num: true, f: o => o.leads && o.spend > 0 ? money(Math.round(o.spend / o.leads * 100) / 100) : '—' },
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
    $$('[data-mapsel]', costBox).forEach(sel => sel.onchange = async () => {
      const mid = sel.dataset.mapsel, v = sel.value; if (!v) return;
      const u = unmapped[mid];
      const { error: e2 } = v === 'new' ? await sb.from('ad_accounts').insert({ name: u.name || mid, meta_account_id: mid, active: true }) : await sb.from('ad_accounts').update({ meta_account_id: mid }).eq('id', v);
      if (!fail(e2)) { toast('تم الربط. اختر البرنامج للحساب من زر «تعديل»'); route(); }
    });
  })().catch(err => { console.error(err); $('#acBody').innerHTML = `<div class="warn">تعذّر حساب التكلفة: ${esc(err.message)}</div>`; });

  // ===== روابط التتبع + الطلاب القادمون من كل حساب =====
  const trackBox = document.createElement('div');
  const base = location.origin + location.pathname.replace(/[^/]*$/, '') + 'register.html';
  trackBox.innerHTML = `<h2 style="margin-top:22px">روابط التتبع للإعلانات</h2>
    <p class="muted">اصنع رابطًا لكل إعلان وضعه في الإعلان (زر «سجّل الآن» أو في أول رسالة). من يسجّل من الرابط يدخل النظام وحده كطالب جديد، مع اسم الحساب الإعلاني والحملة، ويوزَّع تلقائيًا على موظف مبيعات.</p>
    <div class="card"><form class="f" id="lk">
      <label>الحساب الإعلاني<select name="a"><option value="">—</option>${rows.filter(r => r.active).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></label>
      <label>المنصة<select name="s">${opts({ facebook: 'فيسبوك', instagram: 'إنستغرام', whatsapp: 'واتساب', messenger: 'ماسنجر', other: 'أخرى' }, 'facebook')}</select></label>
      <label class="full">البرنامج (يظهر للطالب مباشرة)<select name="p">${programOpts(null, '— يختار الطالب بنفسه —')}</select></label>
      <label class="full">اسم الحملة أو الإعلان (اختياري)<input name="c" placeholder="مثال: إعلان فيديو ديسمبر"></label>
      <div class="full"><input id="lkOut" readonly dir="ltr" style="width:100%;background:#f6f8fb">
        <div class="actions" style="margin-top:6px"><button type="button" class="btn primary" id="lkCopy">نسخ الرابط</button><a class="btn" id="lkOpen" target="_blank" rel="noopener">فتح النموذج</a></div></div>
    </form></div>
    <h2>الطلاب القادمون من كل حساب (${esc(AF.from)} إلى ${esc(AF.to)})</h2>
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
      { t: 'طلاب جاؤوا منه', num: true, f: x => x.leads },
      { t: 'سجّلوا', num: true, f: x => x.regs },
      { t: 'نسبة التحويل', num: true, f: x => x.leads ? Math.round(x.regs * 100 / x.leads) + '%' : '—' },
      { t: 'الصرف', num: true, f: x => money(x.spend) },
      { t: 'تكلفة الطالب', num: true, f: x => x.leads && x.spend ? money(Math.round(x.spend / x.leads * 100) / 100) : '—' },
      { t: 'تكلفة التسجيل', num: true, f: x => x.regs && x.spend ? money(Math.round(x.spend / x.regs * 100) / 100) : '—' },
      { t: 'المبيعات', num: true, f: x => money(x.rev) }
    ], out) : '<div class="empty">لا يوجد بعد طلاب مربوطون بحساب إعلاني في هذه الفترة. استخدم روابط التتبع، أو اختر الحساب الإعلاني في ملف الطالب وفي التقرير اليومي.</div>';
  })().catch(err => { console.error(err); $('#srcBody').innerHTML = `<div class="warn">${esc(err.message)}</div>`; });

  const adq = $('#adq');
  const progText = r => { const p = S.programs.find(x => x.id === r.program_id); return p ? p.name_ar + ' ' + (p.name_en || '') : ''; };
  // عدد كلمات البحث الموجودة في النص بأي ترتيب. الأرقام والرموز القصيرة تُطابق ككلمة كاملة (2 لا تطابق 25)
  const hits = (text, ws) => { const t = norm(text), tw = words(text); return ws.filter(w => w.length < 3 ? tw.includes(w) : t.includes(w)).length; };
  adq.oninput = () => {
    const q = norm(adq.value), all = words(adq.value), key = all.filter(w => !stopWords.has(w)), ws = key.length ? key : all;
    const match = (text, need) => norm(text).includes(q) || (ws.length > 0 && hits(text, ws) >= need);
    const whole = r => [r.name, progText(r), r.notes, r.card_last4].filter(Boolean).join(' ');
    let show = rows, near = false;
    if (q) {
      show = rows.filter(r => match(whole(r), ws.length));
      // لا تطابق كامل: نعرض أقرب الدورات (نصف الكلمات على الأقل)
      if (!show.length && ws.length > 1) { show = rows.filter(r => match(progText(r), Math.ceil(ws.length / 2))); near = show.length > 0; }
    }
    const set = new Set(show);
    $$('tbody tr', main.querySelector('.table-wrap')).forEach((tr, i) => { tr.style.display = set.has(rows[i]) ? '' : 'none'; });
    const byProg = q && !near ? show.filter(r => match(progText(r), ws.length)) : [];
    const names = a => a.map(r => `<b dir="ltr">${esc(r.name)}</b>${r.active ? '' : ' (متوقف)'}`).join('، ');
    $('#adn').innerHTML = !q ? ''
      : !show.length ? '<b style="color:#dc2626">لا يوجد حساب إعلاني مسجّل عليه هذا الاسم.</b>'
      : near ? `لا يوجد اسم مطابق تمامًا. الأقرب: ${names(show)}`
      : byProg.length ? `📣 الدورة مسجّلة على: ${names(byProg)}`
      : `${show.length} من ${rows.length}`;
  };
  adq.focus();
  $('#add').onclick = () => progPicker(modal('حساب إعلاني جديد', `
    <label class="full">اسم الحساب *<input name="name" dir="ltr" required></label>
    ${adLinkInput()}
    <label class="full">الدورة / الدبلوم<select name="program_id">${programOpts(null, '— لا شيء الآن —')}</select></label>
    <label>رقم البطاقة (آخر 4 أرقام فقط)<input name="card_last4" dir="ltr" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="مثال: 8493" value=""></label>
    <label>المبلغ الذي يطلبه فيسبوك ($)<input type="number" step="any" min="0" name="debt" value="0"></label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    f.debt = Number(f.debt || 0); f.card_last4 = f.card_last4 || null;
    f.link = adLink(f.link); if (f.link === false) return false;
    const { error } = await sb.from('ad_accounts').insert(f);
    if (fail(error)) return false;
    toast('تمت إضافة الحساب'); route();
  }));

  $$('[data-up]', main).forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.up);
    progPicker(modal('تحديث ' + r.name, `
      <label class="full">الدورة / الدبلوم الذي يعلن عنه الآن<select name="program_id">${programOpts(r.program_id, '— لا شيء الآن —')}</select></label>
      <label>رقم البطاقة (آخر 4 أرقام فقط)<input name="card_last4" dir="ltr" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="مثال: 8493" value="${esc(r.card_last4 || '')}"></label>
      <label>المبلغ الذي يطلبه فيسبوك ($)<input type="number" step="any" min="0" name="debt" value="${esc(r.debt || 0)}"></label>
      <label>تاريخ التسجيل<input type="date" name="log_date" value="${esc(today())}"></label>
      <label class="full">ملاحظات<textarea name="notes">${esc(r.notes || '')}</textarea></label>`,
    async f => {
      const debt = Number(f.debt || 0), card_last4 = f.card_last4 || null;
      const { error: e1 } = await sb.from('ad_accounts').update({
        program_id: f.program_id, debt, card_last4, notes: f.notes,
        updated_at: new Date().toISOString(), updated_by: S.me.id
      }).eq('id', r.id);
      if (fail(e1)) return false;
      const { error: e2 } = await sb.from('ad_account_log').upsert({
        account_id: r.id, log_date: f.log_date || today(), program_id: f.program_id, debt, card_last4, notes: f.notes
      }, { onConflict: 'account_id,log_date' });
      if (fail(e2)) return false;
      toast('تم التحديث'); route();
    }));
  });

  $$('[data-edit]', main).forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.edit);
    const form = modal('تعديل ' + r.name, `
      <label class="full">اسم الحساب *<input name="name" dir="ltr" required value="${esc(r.name)}"></label>
      ${adLinkInput(r.link)}
      <label class="chk full"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> الحساب فعّال</label>
      <div class="full"><button type="button" class="btn sm danger" id="delAcc">حذف الحساب وسجله</button></div>`,
    async f => {
      const link = adLink(f.link); if (link === false) return false;
      const { error } = await sb.from('ad_accounts').update({ name: f.name, active: f.active, link }).eq('id', r.id);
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

    const form = modal('سجل ' + r.name, `<div class="full">
      <p class="muted">عدد التحديثات المسجّلة: ${h.length}</p>
      ${table([
        { t: 'التاريخ', f: x => esc(x.log_date) },
        { t: 'البرنامج', f: x => esc(x.program_id ? progName(x.program_id) : '—') },
        { t: 'البطاقة', f: x => x.card_last4 ? `<span dir="ltr">•••• ${esc(x.card_last4)}</span>` : '—' },
        { t: 'المطلوب من فيسبوك', num: true, f: x => Number(x.debt) > 0 ? money(x.debt) : '—' },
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
const hhmm = t => t ? t12(ammanHM(t)) : '';

// النتائج التي تحتاج متابعة: تُنشئ/تحدّث ملف الطالب وتضع موعد متابعة يظهر في «مهامي اليوم»
const CHAT_FOLLOW = ['interested', 'price', 'time', 'reserved', 'info', 'no_reply'];
const CHAT_LEAD_STATUS = { interested: 'interested', price: 'interested', time: 'interested', reserved: 'reserved', info: 'contacted', no_reply: 'contacted', not_interested: 'not_interested' };
const CHAT_SOURCE = { whatsapp: 'whatsapp', messenger: 'messenger', instagram: 'instagram', call: 'other', other: 'other' };

// تُرجع { id, owner_id, existed } أو null. الاعتراض يُمرَّر من الإدخال السريع
async function linkChatToLead(f, reason) {
  const digits = String(f.phone || '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  const tail = digits.slice(-9);
  const { data: found } = await sb.from('leads').select('id,status,program_id,full_name,ad_account_id,owner_id').ilike('phone', `%${tail}%`).order('created_at', { ascending: false }).limit(1);
  let lead = found && found[0];
  const existed = !!lead;
  const status = CHAT_LEAD_STATUS[f.result];
  const objection = reason || (f.result === 'price' ? 'price' : f.result === 'time' ? 'time' : null);
  if (!lead) {
    if (!CHAT_FOLLOW.includes(f.result)) return null;
    const ins = { full_name: f.contact_name, phone: f.phone, program_id: f.program_id, source: CHAT_SOURCE[f.channel] || 'other', status: status || 'contacted', owner_id: S.me.id, ad_account_id: f.ad_account_id };
    if (objection) ins.objection = objection;
    const { data, error } = await sb.from('leads').insert(ins).select('id,owner_id').single();
    if (error) { console.error(error); return null; }
    lead = data;
  } else {
    const patch = {};
    const back = ['lost', 'not_interested'].includes(lead.status);   // عاد بعد أن خرج من المتابعة
    if (status && lead.status !== 'enrolled' && !(['reserved', 'waiting'].includes(lead.status) && !['not_interested', 'reserved'].includes(status))
      && (f.result !== 'no_reply' || back || lead.status === 'new')) patch.status = status;
    if (objection) patch.objection = objection;
    if (!lead.program_id && f.program_id) patch.program_id = f.program_id;
    if (!lead.ad_account_id && f.ad_account_id) patch.ad_account_id = f.ad_account_id;
    if (!lead.full_name && f.contact_name) patch.full_name = f.contact_name;
    if (Object.keys(patch).length) await sb.from('leads').update(patch).eq('id', lead.id);
  }
  const { error: fe } = await sb.from('follow_ups').insert({
    lead_id: lead.id, channel: f.channel, result: reason ? 'ردّ ولم يسجّل: ' + L.objection[reason] : CHAT_RESULT[f.result], notes: f.notes,
    next_follow_up: f.result === 'not_interested' ? null : f.next_follow_up,
    // أول رسالة من طالب جديد ليست متابعة، فلا تُحسب من المتابعتين بلا رد
    no_reply: existed && f.result === 'no_reply'
  });
  if (fe) { fail(fe); return null; }
  return { id: lead.id, owner_id: lead.owner_id, existed, enrolled: lead.status === 'enrolled' };
}

/* ---------------------------------------------------------------------
   ⚡ الإدخال السريع: الرقم والدورة والنتيجة فقط، وعدّاد بضغطة لمن سأل واختفى
   --------------------------------------------------------------------- */
const sumN = rows => (rows || []).reduce((a, r) => a + Number(r.n || 0), 0);
const REMIND = { 7: 'بعد أسبوع', 14: 'بعد أسبوعين', 30: 'بعد شهر' };
const reasonBtns = attr => Object.entries(L.objection).map(([k, v]) => `<button type="button" class="chip" ${attr}="${k}">${esc(v)}</button>`).join('');
const remindSel = `<label>ذكّرني به<select name="remind">${opts(REMIND, '14')}</select></label>`;

// زرّان بجانب كل طالب في قائمة المتابعة
const quickBtns = r => ` <button type="button" class="btn sm" data-qn="${r.id}">📵 لم يرد</button> <button type="button" class="btn sm" data-qr="${r.id}">💬 ردّ ولم يسجّل</button>`;
function bindQuick(root, rows) {
  const find = id => rows.find(r => r.id === id);
  $$('[data-qn]', root).forEach(b => b.onclick = async () => {
    const r = find(b.dataset.qn);
    b.disabled = true;
    const { error } = await sb.from('follow_ups').insert({ lead_id: r.id, channel: 'whatsapp', result: 'لم يرد على المتابعة', next_follow_up: addDays(today(), 2), no_reply: true });
    if (fail(error)) { b.disabled = false; return; }
    const { data: l } = await sb.from('leads').select('status,no_reply_count').eq('id', r.id).single();
    toast(l && l.status === 'lost' ? `${leadName(r)}: متابعتان بلا رد، خرج من قائمة المتابعة` : `${leadName(r)}: لم يرد. سيظهر للمتابعة بعد يومين`);
    route();
  });
  $$('[data-qr]', root).forEach(b => b.onclick = () => reasonForm(find(b.dataset.qr)));
}
function reasonForm(lead) {
  const form = modal('لماذا لم يسجّل؟ — ' + leadName(lead), `
    <div class="full chips">${reasonBtns('data-why')}</div><input type="hidden" name="why">
    ${remindSel}
    <label>ماذا قال؟ (اختياري)<input name="notes"></label>
    <p class="muted full">الضغط على السبب يحفظ مباشرة. لتغيير موعد التذكير أو كتابة ملاحظة، افعل ذلك قبل اختيار السبب.</p>`,
  async f => {
    if (!f.why) { toast('اختر السبب', true); return false; }
    const { error } = await sb.from('follow_ups').insert({ lead_id: lead.id, channel: 'whatsapp', result: 'ردّ ولم يسجّل: ' + L.objection[f.why], notes: f.notes, next_follow_up: addDays(today(), Number(f.remind)) });
    if (fail(error)) return false;
    const upd = { objection: f.why, updated_at: new Date().toISOString() };
    if (f.notes) upd.objection_details = f.notes;
    if (!['waiting', 'reserved', 'enrolled'].includes(lead.status)) upd.status = 'interested';
    const { error: e2 } = await sb.from('leads').update(upd).eq('id', lead.id);
    if (fail(e2)) return false;
    toast(`حُفظ السبب، وسيذكّرك النظام ${REMIND[f.remind]}`);
    route();
  });
  $$('[data-why]', form).forEach(b => b.onclick = () => { form.elements.why.value = b.dataset.why; form.requestSubmit(); });
  $('button[type=submit]', form).style.display = 'none';
}

const QE = {
  interested: { t: '🙂 مهتم', days: 1 }, reserved: { t: '🪑 حجز مقعد', days: 1 }, reason: { t: '💬 ردّ ولم يسجّل', days: 14 },
  no_reply: { t: '📵 لم يرد', days: 2 }, not_interested: { t: '🚫 غير مهتم', days: 0 }
};
const lastProg = v => { try { if (v !== undefined) sessionStorage.setItem('qeProg', v || ''); return sessionStorage.getItem('qeProg') || ''; } catch (e) { return ''; } };

function quickModal() {
  const form = modal('إدخال سريع', '<div class="full" id="qeIn"></div>', async () => {}, 'إغلاق');
  $('.foot [data-close]', form).remove();
  // الصفحة خلف النافذة تُحدَّث عند الإغلاق فقط، حتى لا ينقطع الإدخال
  let dirty = false;
  const bg = form.closest('.modal-bg');
  new MutationObserver((_, o) => { if (!bg.isConnected) { o.disconnect(); if (dirty) route(); } }).observe(document.body, { childList: true });
  // نموذج الإدخال داخل النافذة مستقل، فننقله خارج نموذج النافذة
  const box = $('#qeIn', form);
  form.before(box);
  quickCard(box, () => { dirty = true; });
}

async function quickCard(box, onSaved) {
  const { data: cnt, error } = await sb.from('inquiry_counts').select('program_id,n,log_date').eq('staff_id', S.me.id).gte('log_date', addDays(today(), -14)).limit(2000);
  if (!box.isConnected) return;
  if (error) console.error(error);
  // الدورات الظاهرة في العدّاد: ما عدّه الموظف خلال آخر أسبوعين، الأكثر أولًا
  const tot = {}, now = {};
  (cnt || []).forEach(c => { const k = c.program_id || ''; tot[k] = (tot[k] || 0) + c.n; if (c.log_date === today()) now[k] = c.n; });
  const known = id => S.programs.some(p => p.id === id);
  let ids = Object.keys(tot).filter(k => k && known(k) && (tot[k] > 0)).sort((a, b) => tot[b] - tot[a]).slice(0, 8);
  Object.keys(now).forEach(k => { if (k && known(k) && now[k] > 0 && !ids.includes(k)) ids.push(k); });

  box.innerHTML = `<div class="grid c2 qe">
    <div class="card"><h3>⚡ إدخال سريع: من ردّ علينا</h3>
      <form class="f" id="qeF">
        <label class="full">رقم الهاتف / واتساب *<input name="phone" type="tel" dir="ltr" autocomplete="off" placeholder="+962 7..."></label>
        <label class="full">الدورة / الدبلوم<select name="program_id">${programOpts(lastProg(), '— غير محدد —')}</select></label>
        <div class="full"><div class="muted">النتيجة (الضغط عليها يحفظ)</div>
          <div class="chips" id="qeRes">${Object.entries(QE).map(([k, o]) => `<button type="button" class="chip" data-res="${k}">${o.t}</button>`).join('')}</div></div>
        <div class="full" id="qeWhy" hidden><div class="muted">لماذا لم يسجّل؟ (الضغط على السبب يحفظ)</div>
          <div class="chips">${reasonBtns('data-qwhy')}</div><div style="margin-top:8px">${remindSel}</div></div>
        <details class="full"><summary>بيانات إضافية (اختيارية)</summary><div class="f2">
          <label>الاسم<input name="contact_name"></label>
          <label>القناة<select name="channel">${opts(L.channel, 'whatsapp')}</select></label>
          <label>ملاحظة<input name="notes"></label></div></details>
      </form></div>
    <div class="card"><h3>👻 سألوا عن التفاصيل أو السعر واختفوا</h3>
      <p class="muted">بلا اسم ولا رقم: اضغط + مرة عن كل شخص. مجموع اليوم: <b id="qeT"></b></p>
      <div id="qeC"></div>
      <label style="margin-top:10px">دورة أخرى<select id="qeAdd">${programOpts('', 'اختر دورة لإضافتها إلى العدّاد')}</select></label></div></div>`;

  // --- العدّاد ---
  const draw = () => {
    $('#qeT', box).textContent = Object.values(now).reduce((a, b) => a + b, 0);
    $('#qeC', box).innerHTML = [...ids, ''].map(k => `<div class="cnt"><span class="cnt-t">${esc(k ? progName(k) : 'دورة غير محددة')}</span>
      <button type="button" class="cnt-m" data-cm="${k}" ${now[k] ? '' : 'disabled'} aria-label="إنقاص">−</button><b class="cnt-n">${now[k] || 0}</b>
      <button type="button" class="cnt-p" data-cp="${k}" aria-label="زيادة">+</button></div>`).join('');
    $$('[data-cp]', box).forEach(b => b.onclick = () => bump(b.dataset.cp, 1));
    $$('[data-cm]', box).forEach(b => b.onclick = () => bump(b.dataset.cm, -1));
  };
  // الضغطات السريعة تُرسل بالترتيب، والرقم يتغير فورًا ثم يُصحَّح من القاعدة
  let queue = Promise.resolve(), pending = 0;
  const shift = (k, d) => { now[k] = Math.max(0, (now[k] || 0) + d); const a = $('#askedN'); if (a && S.myDaily && S.myDaily.from <= today() && S.myDaily.to >= today()) a.textContent = Math.max(0, Number(a.textContent) + d); draw(); };
  const bump = (k, d) => {
    shift(k, d); pending++;
    queue = queue.then(async () => {
      const { data, error } = await sb.rpc('bump_inquiry', { p_program: k || null, p_delta: d });
      pending--;
      if (fail(error)) return shift(k, -d);
      if (!pending && data !== now[k]) { now[k] = data; draw(); }
    });
  };
  draw();
  $('#qeAdd', box).onchange = e => { const v = e.target.value; e.target.value = ''; if (!v) return; if (!ids.includes(v)) ids.push(v); bump(v, 1); };

  // --- من ردّ علينا ---
  const form = $('#qeF', box);
  progPicker(form);
  form.addEventListener('submit', e => e.preventDefault());
  const save = async (res, why) => {
    const f = formData(form);
    if (String(f.phone || '').replace(/\D/g, '').length < 7) { toast('اكتب رقم الهاتف أولًا', true); form.elements.phone.focus(); return; }
    const days = res === 'reason' ? Number(f.remind) : QE[res].days;
    const row = { phone: f.phone, program_id: f.program_id, contact_name: f.contact_name, channel: f.channel, notes: f.notes, log_date: today(),
      result: res !== 'reason' ? res : ['price', 'time'].includes(why) ? why : 'interested', next_follow_up: days ? addDays(today(), days) : null };
    const btns = $$('.chip', form); btns.forEach(b => { b.disabled = true; });
    try {
      const l = await linkChatToLead(row, why);
      if (!l && CHAT_FOLLOW.includes(row.result)) return toast('لم يُحفظ. حاول مرة أخرى', true);
      const { error } = await sb.from('chat_logs').insert({ ...row, lead_id: l ? l.id : null });
      if (fail(error)) return;
      lastProg(f.program_id);
      toast(l && l.enrolled ? 'تم الحفظ في ملفه. هذا الطالب مسجّل في برنامج من قبل، فلا يظهر في قائمة المتابعة'
        : l && l.existed && l.owner_id && l.owner_id !== S.me.id ? `تم الحفظ. هذا الرقم مسجّل من قبل مع ${staffName(l.owner_id)}، فأُضيفت المتابعة إلى ملفه` : days ? `تم الحفظ. موعد المتابعة ${row.next_follow_up}` : 'تم الحفظ');
      ['phone', 'contact_name', 'notes'].forEach(n => { form.elements[n].value = ''; });
      $('#qeWhy', box).hidden = true; $$('.chip.on', form).forEach(b => b.classList.remove('on'));
      form.elements.phone.focus();
      onSaved();
    } finally { btns.forEach(b => { b.disabled = false; }); }
  };
  $$('[data-res]', form).forEach(b => b.onclick = () => {
    const isWhy = b.dataset.res === 'reason';
    $('#qeWhy', box).hidden = !isWhy; b.classList.toggle('on', isWhy);
    if (!isWhy) save(b.dataset.res);
  });
  $$('[data-qwhy]', form).forEach(b => b.onclick = () => save('reason', b.dataset.qwhy));
}

async function chatForm(c, onDone) {
  const isNew = !c.id;
  await adList();
  const form = modal(isNew ? 'محادثة جديدة' : 'تعديل المحادثة', `
    <label>نتيجة المحادثة *<select name="result" required>${opts(CHAT_RESULT, c.result, 'اختر النتيجة')}</select></label>
    <label>القناة<select name="channel">${opts(L.channel, c.channel || 'whatsapp')}</select></label>
    <label>اسم الطالب<input name="contact_name" value="${esc(c.contact_name || '')}"></label>
    <label>الهاتف<input name="phone" dir="ltr" value="${esc(c.phone || '')}"></label>
    <label class="full">الدورة / الدبلوم الذي سأل عنه<select name="program_id">${programOpts(c.program_id, '— غير محدد —')}</select></label>
    <label>من أي إعلان جاء؟<select name="ad_account_id">${adOpts(c.ad_account_id)}</select></label>
    <label>التاريخ<input type="date" name="log_date" value="${esc(c.log_date || today())}"></label>
    ${isNew ? `<label id="nfWrap">موعد المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(addDays(today(), 1))}"></label>` : ''}
    <label class="full">ملاحظات<textarea name="notes" placeholder="مثال: سأل عن التقسيط، سيرد بعد الراتب">${esc(c.notes || '')}</textarea></label>
    ${isNew ? `<p class="muted full" id="nfHint">إذا كتبت الهاتف وكانت النتيجة تحتاج متابعة، يُضاف الطالب تلقائيًا إلى «الطلاب والمتابعات» ويظهر في «مهامي اليوم» بموعد المتابعة.</p>
      <label class="chk full"><input type="checkbox" name="again" checked> بعد الحفظ افتح محادثة جديدة مباشرة</label>` : ''}`,
  async f => {
    const again = f.again; delete f.again;
    if (isNew) {
      if (CHAT_FOLLOW.includes(f.result) && !f.phone && !confirm('لم تكتب رقم الهاتف، لذلك لن يُضاف الطالب إلى المتابعات. هل تريد الحفظ هكذا؟')) return false;
      if (f.phone) f.lead_id = ((await linkChatToLead(f)) || {}).id || null;
      f.ad_account_id = f.ad_account_id || null;
      if (!CHAT_FOLLOW.includes(f.result)) f.next_follow_up = null;
    }
    const q = isNew ? sb.from('chat_logs').insert(f) : sb.from('chat_logs').update(f).eq('id', c.id);
    const { error } = await q;
    if (fail(error)) return false;
    toast(f.lead_id ? 'تم الحفظ، وأُضيف الطالب إلى المتابعات' : 'تم الحفظ');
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

function chatSummary(rows, asked = 0) {
  const n = k => rows.filter(r => r.result === k).length;
  const good = n('registered') + n('reserved');
  return `<div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${rows.length}</div><div class="l">محادثات تم الرد عليها</div></div>
      <div class="kpi green"><div class="n">${good}</div><div class="l">سجّل أو حجز</div></div>
      <div class="kpi orange"><div class="n">${n('interested')}</div><div class="l">مهتم يحتاج متابعة</div></div>
      <div class="kpi"><div class="n">${rows.length ? Math.round(good * 100 / rows.length) : 0}%</div><div class="l">نسبة التحويل</div></div>
      <div class="kpi"><div class="n" id="askedN">${asked}</div><div class="l">سألوا واختفوا (من العدّاد، خارج النسبة)</div></div>
    </div>
    <div class="table-wrap" style="margin-bottom:12px"><table><thead><tr>${Object.values(CHAT_RESULT).map(v => `<th class="num">${esc(v)}</th>`).join('')}</tr></thead>
      <tbody><tr>${Object.keys(CHAT_RESULT).map(k => `<td class="num">${n(k)}</td>`).join('')}</tr></tbody></table></div>`;
}

function chatTable(rows, withStaff) {
  return table([
    ...(withStaff ? [{ t: 'الموظف', f: r => esc(staffName(r.staff_id)) }] : []),
    { t: 'التاريخ', f: r => `${esc(r.log_date)} <span class="muted">${hhmm(r.created_at)}</span>` },
    { t: 'الطالب', f: r => (r.lead_id ? `<a href="#/lead/${r.lead_id}">${esc(r.contact_name || 'ملف الطالب')}</a>` : esc(r.contact_name || '—')) + (r.phone ? `<br><span class="muted" dir="ltr">${esc(r.phone)}</span>` : '') },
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
  const load = () => Promise.all([
    sb.from('chat_logs').select('*').eq('staff_id', S.me.id)
      .gte('log_date', F.from).lte('log_date', F.to).order('created_at', { ascending: false }).limit(1000),
    sb.from('inquiry_counts').select('program_id,n').eq('staff_id', S.me.id).gte('log_date', F.from).lte('log_date', F.to).limit(5000)
  ]);
  const [{ data: rows, error }, { data: cnt }] = await load();
  if (error) { main.innerHTML = `<div class="warn">التقرير اليومي غير مفعّل بعد في قاعدة البيانات (ملف supabase/04_chat_reports.sql).<br><small>${esc(error.message)}</small></div>`; return; }
  main.innerHTML = `<div class="head"><h1>تقريري اليومي</h1><button class="btn" id="addChat">+ محادثة بكل البيانات</button></div>
    <div id="qeBox"></div>
    <div class="filters">
      <label>من <input type="date" id="dFrom" value="${esc(F.from)}"></label>
      <label>إلى <input type="date" id="dTo" value="${esc(F.to)}"></label>
      <button class="btn sm" id="dToday">اليوم</button><button class="btn sm" id="dYest">أمس</button>
    </div>
    <p class="muted">سجّل كل محادثة ترد عليها ونتيجتها. هذا التقرير تراه أنت والإدارة فقط، ولا يراه باقي الموظفين.</p>
    <div id="dList"></div>`;
  const draw = (rs, c) => { $('#dList').innerHTML = chatSummary(rs, sumN(c)) + chatTable(rs, false); bindChatRows(main, rs); };
  draw(rows, cnt);
  // بعد كل إدخال سريع يُحدَّث الجدول وحده، فيبقى المؤشر في خانة الرقم
  await quickCard($('#qeBox'), async () => { const [a, b] = await load(); if (!a.error && $('#dList')) draw(a.data, b.data); });
  const set = (a, b) => { F.from = a; F.to = b; route(); };
  $('#dFrom').onchange = e => set(e.target.value || today(), F.to < e.target.value ? e.target.value : F.to);
  $('#dTo').onchange = e => set(F.from, e.target.value || today());
  $('#dToday').onclick = () => set(today(), today());
  $('#dYest').onclick = () => { const y = addDays(today(), -1); set(y, y); };
  $('#addChat').onclick = () => chatForm({}, route);
}

// صفحة الإدارة: تقارير كل الموظفين
async function viewHandoffs(main) {
  const from = sessionStorage.getItem('hoFrom') || addDays(today(), -30), to = sessionStorage.getItem('hoTo') || today();
  main.innerHTML = `<div class="head"><h1>تحويلات المسنجر للمبيعات</h1></div>
    <div class="filters"><label>من <input type="date" id="hf" value="${from}"></label><label>إلى <input type="date" id="ht" value="${to}"></label></div>
    <div id="ho"><div class="empty">جارٍ التحميل…</div></div>`;
  const load = async () => {
    const f = $('#hf').value, t = $('#ht').value;
    sessionStorage.setItem('hoFrom', f); sessionStorage.setItem('hoTo', t);
    const { data, error } = await sb.from('leads').select('id,full_name,program_id,status,owner_id,referred_by,handed_at,last_contact_at')
      .not('referred_by', 'is', null).gte('handed_at', f + 'T00:00:00').lte('handed_at', t + 'T23:59:59').order('handed_at', { ascending: false }).limit(2000);
    if (fail(error)) return;
    const rows = data || [];
    const mins = r => r.last_contact_at && r.last_contact_at >= r.handed_at ? (new Date(r.last_contact_at) - new Date(r.handed_at)) / 60000 : null;
    const fmtM = m => m == null ? '—' : m < 60 ? Math.round(m) + ' دقيقة' : (m / 60).toFixed(1) + ' ساعة';
    const group = key => {
      const g = {};
      rows.forEach(r => {
        const k = r[key]; const x = g[k] = g[k] || { id: k, n: 0, called: 0, waiting: 0, enrolled: 0, lost: 0, tm: [] };
        x.n++; const m = mins(r);
        if (m != null) { x.called++; x.tm.push(m); } else if (handoffPending(r)) x.waiting++;
        if (r.status === 'enrolled') x.enrolled++;
        if (['not_interested', 'lost'].includes(r.status)) x.lost++;
      });
      return Object.values(g).sort((a, b) => b.n - a.n);
    };
    const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
    const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—';
    $('#ho').innerHTML = `<h2>حسب من جاب الطالب</h2>` + table([
      { t: 'الموظفة', f: r => esc(staffName(r.id)) },
      { t: 'طلاب حوّلتهم', num: true, f: r => r.n },
      { t: 'تم الاتصال بهم', num: true, f: r => r.called },
      { t: 'بانتظار اتصال', num: true, f: r => r.waiting ? `<span class="badge b-bad">${r.waiting}</span>` : 0 },
      { t: 'سجّلوا', num: true, f: r => r.enrolled },
      { t: 'نسبة التسجيل', num: true, f: r => pct(r.enrolled, r.n) },
      { t: 'غير مهتم / ضائع', num: true, f: r => r.lost }
    ], group('referred_by')) + `<h2>حسب البائع المستلم</h2>` + table([
      { t: 'البائع', f: r => esc(staffName(r.id)) },
      { t: 'طلاب استلمهم', num: true, f: r => r.n },
      { t: 'اتصل بهم', num: true, f: r => r.called },
      { t: 'لم يتصل بعد', num: true, f: r => r.waiting ? `<span class="badge b-bad">${r.waiting}</span>` : 0 },
      { t: 'متوسط وقت أول اتصال', num: true, f: r => fmtM(avg(r.tm)) },
      { t: 'سجّلوا', num: true, f: r => r.enrolled },
      { t: 'نسبة الإغلاق', num: true, f: r => pct(r.enrolled, r.n) }
    ], group('owner_id')) + `<h2>كل التحويلات — ${rows.length}</h2>` + table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'البرنامج', f: r => esc(progName(r.program_id)) },
      { t: 'جابه', f: r => esc(staffName(r.referred_by)) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: 'وقت التحويل', f: r => esc(fdt(r.handed_at)) },
      { t: 'أول اتصال بعد', f: r => mins(r) != null ? fmtM(mins(r)) : handoffPending(r) ? `<span class="badge b-bad">لم يُتصل (${ago(r.handed_at)})</span>` : '—' },
      { t: 'الحالة', f: r => badge(L.status, r.status) }
    ], rows, r => '#/lead/' + r.id);
    bindRowLinks($('#ho'));
  };
  $('#hf').onchange = load; $('#ht').onchange = load;
  await load();
}

async function viewAdminDaily(main) {
  const F = S.admDaily || (S.admDaily = { from: today(), to: today(), staff: '' });
  let q = sb.from('chat_logs').select('*').gte('log_date', F.from).lte('log_date', F.to);
  if (F.staff) q = q.eq('staff_id', F.staff);
  let iq = sb.from('inquiry_counts').select('staff_id,program_id,n').gte('log_date', F.from).lte('log_date', F.to).gt('n', 0);
  if (F.staff) iq = iq.eq('staff_id', F.staff);
  const [{ data: rows, error }, { data: cntD }] = await Promise.all([q.order('created_at', { ascending: false }).limit(3000), iq.limit(10000)]);
  const cnt = cntD || [], asked = {};
  cnt.forEach(c => { const k = c.program_id || '-'; asked[k] = (asked[k] || 0) + c.n; });
  if (error) { main.innerHTML = `<div class="warn">التقرير اليومي غير مفعّل بعد في قاعدة البيانات (ملف supabase/04_chat_reports.sql).<br><small>${esc(error.message)}</small></div>`; return; }
  const ids = [...new Set([...S.staff.filter(s => s.active && s.role === 'sales').map(s => s.id), ...rows.map(r => r.staff_id), ...cnt.map(c => c.staff_id)])]
    .filter(id => !F.staff || id === F.staff);
  const per = ids.map(id => {
    const mine = rows.filter(r => r.staff_id === id);
    const n = k => mine.filter(r => r.result === k).length;
    return { id, total: mine.length, good: n('registered') + n('reserved'), n, asked: sumN(cnt.filter(c => c.staff_id === id)) };
  }).sort((a, b) => b.total - a.total || b.asked - a.asked);
  main.innerHTML = `<div class="head"><h1>التقارير اليومية للمبيعات</h1></div>
    <div class="filters">
      <label>من <input type="date" id="dFrom" value="${esc(F.from)}"></label>
      <label>إلى <input type="date" id="dTo" value="${esc(F.to)}"></label>
      <button class="btn sm" id="dToday">اليوم</button><button class="btn sm" id="dYest">أمس</button><button class="btn sm" id="dWeek">آخر 7 أيام</button>
      <select id="dStaff">${staffOpts(F.staff, 'كل الموظفين')}</select>
    </div>
    ${chatSummary(rows, sumN(cnt))}
    <h2>حسب الموظف</h2>
    ${table([
      { t: 'الموظف', f: r => `<b>${esc(staffName(r.id))}</b>` },
      { t: 'المحادثات', num: true, f: r => r.total || (r.asked ? 0 : '<span class="badge b-bad">0 لم يسجّل</span>') },
      { t: 'سألوا واختفوا', num: true, f: r => r.asked || '' },
      ...Object.keys(CHAT_RESULT).map(k => ({ t: CHAT_RESULT[k], num: true, f: r => r.n(k) || '' })),
      { t: 'التحويل', num: true, f: r => r.total ? Math.round(r.good * 100 / r.total) + '%' : '—' },
      { t: '', f: r => `<button class="btn sm" data-only="${r.id}">التفاصيل</button>` }
    ], per)}
    ${cnt.length ? `<h2>سألوا عن التفاصيل أو السعر واختفوا، حسب الدورة</h2>
    ${table([
      { t: 'الدورة', f: r => esc(r[0] === '-' ? 'غير محددة' : progName(r[0])) },
      { t: 'العدد', num: true, f: r => r[1] }
    ], Object.entries(asked).sort((a, b) => b[1] - a[1]))}` : ''}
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
// على الشاشات الضيقة تُصغَّر الورقة كاملة بدل أن تُقص أو يتغيّر ترتيبها
function fitDoc(node) {
  const fit = () => {
    if (!node.isConnected) { removeEventListener('resize', fit); return; }
    const cs = getComputedStyle(node.parentElement);
    const room = node.parentElement.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    node.style.zoom = String(Math.min(1, room / 794));
  };
  addEventListener('resize', fit); fit();
}
function bindDocActions({ node, fileName, printTitle, phone, waText }) {
  fitDoc(node);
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
      if (win) win.location.href = url; else if (/^https:/.test(url)) window.open(url, '_blank'); else location.href = url;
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
    <label>المبلغ بالدولار *<input type="number" step="any" min="0.01" name="amount" required value="${esc(suggest)}"></label>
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
    <label id="remWrap">المبلغ المتبقي عليه ($)<input type="number" step="any" min="0" name="remaining"></label>
    <label class="chk"><input type="checkbox" name="attendance_ok"> أكمل الحضور</label>
    <label class="chk"><input type="checkbox" name="exam_passed"> اجتاز الامتحان</label>
    <label class="full">ملاحظات<textarea name="notes"></textarea></label>`,
  async f => {
    const digits = String(f.phone).replace(/\D/g, '');
    const { data: found } = await sb.from('leads').select('id,full_name').ilike('phone', `%${digits.slice(-9)}%`).limit(1);
    let leadId = found && found[0] && found[0].id;
    if (leadId && !found[0].full_name) await sb.from('leads').update({ full_name: f.full_name }).eq('id', leadId);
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

/* رحلة الطالب: مراحل البيع + خط زمني واحد لكل ما حدث معه */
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
    ['وصل الطالب', true], ['تم التواصل', touched], ['مهتم', interested], ['فاتورة / حجز', act.length > 0],
    ['دفع أول دفعة', paidAny], ['سدّد كامل المبلغ', paidFull], ['أكمل الحضور', att], ['استلم الشهادة', cert]
  ];
  const cur = steps.reduce((k, st, i) => st[1] ? i : k, 0);
  const days = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 864e5));
  const firstEn = act.length ? act.map(e => e.created_at).sort()[0] : null;
  const firstPay = paidAny ? pays.map(p => p.paid_at).sort()[0] : null;
  const ev = [];
  ev.push({ t: lead.created_at, i: '🟢', h: `وصل الطالب من ${L.source[lead.source] || lead.source}${lead.ad_account_id ? ' — حساب ' + adName(lead.ad_account_id) : ''}${lead.campaign ? ' — ' + lead.campaign : ''}`, d: `${lead.created_by ? 'أضافه ' + staffName(lead.created_by) : 'سجّل بنفسه من رابط الإعلان'}${lead.program_id ? ' — سأل عن ' + progName(lead.program_id) : ''}` });
  chats.forEach(c => ev.push({ t: c.created_at, i: '💬', h: `محادثة (${L.channel[c.channel] || c.channel}): ${CHAT_RESULT[c.result] || c.result}`, d: [staffName(c.staff_id), c.notes].filter(Boolean).join(' — ') }));
  fus.forEach(x => ev.push({ t: x.created_at, i: '📞', h: `متابعة (${L.channel[x.channel] || ''})${x.result ? ': ' + x.result : ''}`, d: [staffName(x.by_id), x.notes, x.next_follow_up ? 'المتابعة التالية: ' + x.next_follow_up : ''].filter(Boolean).join(' — ') }));
  ens.forEach(e => {
    ev.push({ t: e.created_at, i: '🧾', h: `فاتورة ${e.invoice_no}: ${progName(e.program_id)} بمبلغ ${money(e.agreed_price)}`, d: `البائع: ${staffName(e.seller_id)} — الحالة: ${L.enroll[e.status] || e.status}`, href: '#/enrollment/' + e.id });
    if (e.certificate_issued_at || e.certificate_no) ev.push({ t: (e.certificate_issued_at || e.created_at) + 'T23:00:00', i: '🎓', h: `صدرت الشهادة ${e.certificate_no || ''}`, d: L.cert[e.cert_body] || '' });
  });
  pays.forEach(p => ev.push({ t: p.paid_at + 'T' + (p.created_at ? String(p.created_at).slice(11, 19) : '12:00:00'), i: '💵', h: `دفعة ${money(p.amount)} — سند ${p.receipt_no}`, d: (p.verified ? 'مؤكدة' : 'بانتظار التأكيد') + ' — سجّلها ' + staffName(p.created_by), href: canVerify() ? '#/receipt/' + p.id : null }));
  ev.sort((a, b) => String(b.t).localeCompare(String(a.t)));
  const stat = [
    ['عمر الطالب في النظام', days(lead.created_at, new Date()) + ' يوم'],
    ['عدد مرات التواصل', fus.length + chats.length],
    ['من الوصول إلى الفاتورة', firstEn ? days(lead.created_at, firstEn) + ' يوم' : '—'],
    ['من الفاتورة إلى أول دفعة', firstEn && firstPay ? days(firstEn, firstPay) + ' يوم' : '—']
  ];
  return `<h2>رحلة الطالب</h2>
    <div class="card"><div class="jr ${lost ? 'lost' : ''}">${steps.map((st, i) => `<div class="jr-s ${st[1] ? 'done' : ''} ${i === cur ? 'cur' : ''}"><span class="dot">${st[1] ? '✓' : i + 1}</span><span class="lb">${esc(st[0])}</span></div>`).join('')}</div>
      ${lost ? `<div class="warn" style="margin-top:10px">توقفت الرحلة: ${esc(L.status[lead.status])}${lead.objection ? ' — الاعتراض: ' + esc(L.objection[lead.objection]) : ''}</div>` : ''}
      <div class="table-wrap" style="margin-top:12px"><table><tbody><tr>${stat.map(x => `<td><span class="muted">${esc(x[0])}</span><br><b>${esc(String(x[1]))}</b></td>`).join('')}</tr></tbody></table></div></div>
    <h2>كل ما حدث مع الطالب (${ev.length})</h2>
    <ul class="timeline">${ev.map(x => `<li><div class="meta">${x.i} ${esc(fdt(x.t))}</div><b>${x.href ? `<a href="${x.href}">${esc(x.h)}</a>` : esc(x.h)}</b>${x.d ? `<br>${esc(x.d)}` : ''}</li>`).join('')}</ul>`;
}


/* ---------------------------------------------------------------------
   لوحة مراحل البيع: كل طالب بطاقة في عمود حالته. اسحب البطاقة لتغيير المرحلة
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
  main.innerHTML = `<div class="head"><h1>لوحة مراحل البيع</h1><a class="btn primary" href="#/leads?new=1">+ طالب جديد</a></div>
    <div class="filters">
      <input id="pq" type="search" placeholder="🔍 بحث بالاسم أو الرقم" value="${esc(F.q)}">
      <select id="po">${staffOpts(F.owner, 'كل البائعين')}</select>
      <select id="pp">${programOpts(F.program, 'كل البرامج')}</select>
    </div>
    <p class="muted">اسحب البطاقة إلى عمود آخر لتغيير مرحلة الطالب (أو غيّرها من القائمة أسفل البطاقة). ${late ? `<b class="red">${late} طالب متابعته متأخرة.</b>` : ''} ${noDate ? `<b class="orange">${noDate} طالب بلا موعد متابعة.</b>` : ''} عمود «مسجّل» يعرض آخر 30 يومًا.</p>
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
    toast('تم نقل الطالب إلى ' + L.status[status]); route();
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
   المحاسبة (1): الحوالات الواردة والحسابات المالية — للإدارة فقط
   كل حوالة تُسجَّل مرة واحدة ثم تُربط بدفعات الطلاب (تؤكَّد الدفعة ويصدر السند)
   --------------------------------------------------------------------- */
const ACC_KIND = { bank: 'بنك', transfer: 'شركة حوالات', paypal: 'PayPal', cash: 'نقدي', other: 'أخرى' };
const CURR = { JOD: 'دينار أردني', USD: 'دولار أمريكي', OMR: 'ريال عماني', AED: 'درهم إماراتي', SAR: 'ريال سعودي', KWD: 'دينار كويتي', QAR: 'ريال قطري', BHD: 'دينار بحريني', IQD: 'دينار عراقي', EUR: 'يورو', GBP: 'جنيه إسترليني', EGP: 'جنيه مصري', LYD: 'دينار ليبي', TRY: 'ليرة تركية', OTHER: 'عملة أخرى' };
// كم دينار أردني يساوي 1 من العملة (احتياطي إذا لم يتوفر السعر المباشر من الإنترنت)
const DEF_JOD = { JOD: 1, USD: 0.709, OMR: 1.842, AED: 0.1931, SAR: 0.189, KWD: 2.31, QAR: 0.1948, BHD: 1.886, IQD: 0.000541, EUR: 0.77, GBP: 0.9, EGP: 0.0145, LYD: 0.13, TRY: 0.02, OTHER: 1 };
let LIVE_JOD = null;
async function loadLiveRates() {
  if (LIVE_JOD) return LIVE_JOD;
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/JOD').then(x => x.json());
    if (r && r.rates) { LIVE_JOD = {}; for (const [k, v] of Object.entries(r.rates)) if (v) LIVE_JOD[k] = 1 / v; }
  } catch (e) { LIVE_JOD = null; }
  return LIVE_JOD;
}
const jodPer = c => c === 'JOD' ? 1 : c === 'USD' ? jodRate() : Math.round(((LIVE_JOD && LIVE_JOD[c]) || Number(localStorage.getItem('jodrate_' + c)) || DEF_JOD[c] || 1) * 1e6) / 1e6;
const lastRate = c => jodPer(c) / jodRate();
const cur = (n, c) => c === 'USD' ? jodTxt(n) : c === 'JOD' ? jodN(n) : `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${c}`;
const jodN = n => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' د.أ';
const trState = t => t.kind === 'other' ? 'other' : Number(t.matched_usd) <= 0 ? 'unmatched' : Number(t.matched_usd) + 0.01 < Number(t.amount_usd) ? 'partial' : 'matched';
const TR_STATE = { unmatched: ['b-bad', 'غير مربوطة'], partial: ['b-waiting', 'مربوطة جزئيًا'], matched: ['b-ok', 'مربوطة بالكامل'], other: ['b-contacted', 'دخل آخر'] };

async function loadInvoicesForMatch() {
  const [{ data: ens }, { data: bals }] = await Promise.all([
    sb.from('enrollments').select('id,invoice_no,program_id,agreed_price,status,leads(full_name,phone)').not('status', 'in', '(withdrawn,refunded)').order('created_at', { ascending: false }).limit(2000),
    sb.from('enrollment_balances').select('enrollment_id,paid,balance')
  ]);
  const b = Object.fromEntries((bals || []).map(x => [x.enrollment_id, x]));
  return (ens || []).map(e => ({ ...e, paid: Number((b[e.id] || {}).paid || 0), balance: Number((b[e.id] || { balance: e.agreed_price }).balance) }));
}
const invLabel = e => `${e.leads?.full_name || '—'} — ${e.invoice_no} — ${progName(e.program_id)} (متبقي ${jodTxt(e.balance)})`;

// حقل بحث عن فاتورة طالب (بالاسم أو الهاتف أو رقم الفاتورة)
function invoicePicker(invs, name = 'enrollment_id') {
  return `<input type="search" class="invq" placeholder="🔍 ابحث باسم الطالب أو هاتفه أو رقم الفاتورة">
    <select name="${name}" class="invsel" size="5" style="height:auto"><option value="">— لا شيء —</option>${invs.filter(e => e.balance > 0).slice(0, 60).map(e => `<option value="${e.id}">${esc(invLabel(e))}</option>`).join('')}</select>`;
}
function bindInvoicePicker(root, invs, onPick) {
  const q = $('.invq', root), sel = $('.invsel', root);
  q.oninput = () => {
    const s = q.value.trim().toLowerCase();
    const list = invs.filter(e => s ? ((e.leads?.full_name || '') + ' ' + (e.leads?.phone || '') + ' ' + e.invoice_no).toLowerCase().includes(s) : e.balance > 0).slice(0, 60);
    sel.innerHTML = '<option value="">— لا شيء —</option>' + list.map(e => `<option value="${e.id}">${esc(invLabel(e))}</option>`).join('');
  };
  sel.onchange = () => onPick && onPick(invs.find(e => e.id === sel.value));
}

async function createPaymentFromTransfer(t, enrollmentId, amount) {
  const { data, error } = await sb.from('payments').insert({
    enrollment_id: enrollmentId, amount: Number(amount), method: t.method, paid_at: t.received_at,
    reference: t.reference || t.ref_no, verified: true, transfer_id: t.id, notes: 'من الحوالة ' + t.ref_no
  }).select('id').single();
  if (fail(error)) return null;
  return data.id;
}

/* صورة وصل الحوالة (حاوية خاصة transfer-receipts) + تم السحب */
async function trReceiptUpload(t, file) {
  if (!file) return true;
  if (file.size > 20 * 1024 * 1024) { toast('حجم الصورة أكبر من 20 ميجا', true); return false; }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${t.id}/${Date.now()}.${ext}`;
  const { error } = await sb.storage.from('transfer-receipts').upload(path, file, { contentType: file.type || 'image/jpeg' });
  if (fail(error)) return false;
  const { error: e2 } = await sb.from('transfers').update({ receipt_path: path }).eq('id', t.id);
  if (fail(e2)) return false;
  if (t.receipt_path && t.receipt_path !== path) await sb.storage.from('transfer-receipts').remove([t.receipt_path]);
  t.receipt_path = path;
  return true;
}
async function trReceiptShow(t) {
  const { data, error } = await sb.storage.from('transfer-receipts').createSignedUrl(t.receipt_path, 600);
  if (fail(error)) return;
  const { data: dl } = await sb.storage.from('transfer-receipts').createSignedUrl(t.receipt_path, 600, { download: `وصل-${t.ref_no}.${t.receipt_path.split('.').pop()}` });
  const isPdf = /\.pdf$/i.test(t.receipt_path);
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal"><h2>وصل الحوالة ${esc(t.ref_no)}</h2>
    <p><b>${esc(t.receiver_name || '')}</b> — ${t.currency === 'JOD' ? jodN(t.amount) : cur(t.amount, t.currency)}${t.reference ? ` — المرجع <b dir="ltr">${esc(t.reference)}</b>` : ''}</p>
    ${isPdf ? `<p><a class="btn" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">فتح ملف PDF</a></p>` : `<img src="${esc(data.signedUrl)}" alt="وصل" style="max-width:100%;max-height:70vh;display:block;margin:0 auto;border-radius:8px">`}
    <div class="foot"><a class="btn primary" href="${esc(dl ? dl.signedUrl : data.signedUrl)}">⬇️ تنزيل الصورة</a> <button class="btn" type="button" data-close>إغلاق</button></div></div>`;
  document.body.appendChild(bg);
  bg.addEventListener('click', e => { if (e.target === bg || e.target.hasAttribute('data-close')) bg.remove(); });
}
function trReceiptPick(t) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*,.pdf';
  inp.onchange = async () => { if (await trReceiptUpload(t, inp.files[0])) { toast('تم حفظ صورة الوصل'); route(); } };
  inp.click();
}
function trCollect(t, accs) {
  const cash = accs.filter(a => a.active && a.id !== t.account_id && a.kind === 'cash');
  const others = accs.filter(a => a.active && a.id !== t.account_id && a.kind !== 'cash');
  const net = Math.round(jod(t.net_usd) * 100) / 100;
  modal(`تم سحب الحوالة ${t.ref_no}`, `
    <p class="full">${esc(t.receiver_name || '')} — الصافي <b>${jodN(net)}</b>. سيُسجَّل أنها سُحبت الآن.</p>
    <label class="full">أين وضعت المبلغ؟ (لتحديث رصيد الحسابات)<select name="to">
      <option value="">لا شيء — فقط علّمها «تم السحب»</option>
      ${cash.concat(others).map((a, i) => `<option value="${a.id}" ${i === 0 && cash.length ? 'selected' : ''}>${esc(a.name)} (${esc(ACC_KIND[a.kind] || '')})</option>`).join('')}
    </select></label>
    <label>المبلغ المستلم فعليًا (دينار)<input type="number" step="any" min="0.01" name="amt" value="${net > 0 ? net : ''}"></label>
    <label>عمولة الصرّاف عند السحب (دينار)<input type="number" step="any" min="0" name="fee" value="0"></label>`,
  async f => {
    let moveId = null;
    if (f.to) {
      const amt = Number(f.amt || 0);
      if (!(amt > 0)) { toast('أدخل المبلغ المستلم', true); return false; }
      const { data: mv, error } = await sb.from('money_moves').insert({ from_account: t.account_id, to_account: f.to, amount_jod: amt, fee_jod: Number(f.fee || 0), moved_at: today(), notes: 'سحب الحوالة ' + t.ref_no }).select('id').single();
      if (fail(error)) return false;
      moveId = mv.id;
    }
    const { error: e2 } = await sb.from('transfers').update({ collected_at: new Date().toISOString(), collected_by: S.me.id, collect_move_id: moveId }).eq('id', t.id);
    if (fail(e2)) return false;
    toast('✅ تم تسجيل سحب الحوالة ' + t.ref_no); route();
  }, '✅ تم السحب');
}
async function trUncollect(t) {
  if (!confirm(`التراجع عن «تم السحب» للحوالة ${t.ref_no}؟${t.collect_move_id ? '\nستُحذف حركة النقل المرتبطة بها.' : ''}`)) return;
  const { error } = await sb.from('transfers').update({ collected_at: null, collected_by: null, collect_move_id: null }).eq('id', t.id);
  if (fail(error)) return;
  if (t.collect_move_id) await sb.from('money_moves').delete().eq('id', t.collect_move_id);
  toast('تم التراجع'); route();
}

function transferForm(t, accs, invs) {
  const isNew = !t.id;
  const c0 = t.currency || 'JOD';
  const form = modal(isNew ? 'تسجيل حوالة واردة' : 'تعديل الحوالة ' + t.ref_no, `
    <label>الحساب الذي وصلت إليه *<select name="account_id" required>${accs.filter(a => a.active || a.id === t.account_id).map(a => `<option value="${a.id}" data-cur="${a.currency}" ${a.id === t.account_id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="__new">➕ إضافة مركز تحويل جديد…</option></select></label>
    <label>تاريخ الوصول<input type="date" name="received_at" value="${esc(t.received_at || today())}"></label>
    <label>طريقة التحويل<select name="method">${opts(L.method, t.method || 'bank')}</select></label>
    <label>نوع الدخل<select name="kind"><option value="student" ${t.kind !== 'other' ? 'selected' : ''}>من طالب</option><option value="other" ${t.kind === 'other' ? 'selected' : ''}>دخل آخر (ليس من طالب)</option></select></label>
    <label>الحوالة باسم مين؟ (المستلم) *<input name="receiver_name" required list="rcvList" value="${esc(t.receiver_name || '')}" placeholder="مثال: سالي أبو زيد"><datalist id="rcvList">${(S.rcvNames || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label>اسم المحوِّل<input name="sender_name" value="${esc(t.sender_name || '')}"></label>
    <label>دولة المحوِّل<input name="sender_country" value="${esc(t.sender_country || '')}"></label>
    <label>المبلغ الواصل *<input type="number" step="any" min="0.01" name="amount" required value="${esc(t.amount || '')}"></label>
    <label>العملة<select name="currency">${opts(CURR, c0)}</select></label>
    <label id="rateL">سعر الصرف: 1 من العملة = كم دينار أردني؟<input type="number" step="any" min="0" name="rate_jod" value="${esc(t.rate_to_usd ? Math.round(t.rate_to_usd * jodRate() * 1e6) / 1e6 : jodPer(c0))}"><small class="muted" id="rateSrc"></small></label>
    <label>عمولة الحوالة على الأكاديمية (دينار)<input type="number" step="any" min="0" name="fee_jod" value="${esc(t.fee_usd ? Math.round(t.fee_usd * jodRate() * 100) / 100 : 0)}"></label>
    <div class="full kpi" id="usdBox" style="padding:8px 12px"></div>
    <label class="full">رقم الحوالة / المرجع (MTCN أو رقم العملية)<input name="reference" dir="ltr" value="${esc(t.reference || '')}"></label>
    <label class="full">📷 صورة الوصل ${t.receipt_path ? '<span class="badge b-ok">موجودة — اختر صورة جديدة لاستبدالها</span>' : '(صوّر الوصل أو اختر صورة)'}<input type="file" name="receipt_file" accept="image/*,.pdf"></label>
    ${isNew ? `<div class="full" id="linkBox"><b>ربطها بفاتورة طالب الآن (اختياري)</b>${invoicePicker(invs)}
      <label>المبلغ الذي يُحسب للطالب بالدولار (عملة الفاتورة)<input type="number" step="any" min="0" name="link_amount"></label></div>` : ''}
    <label class="full">ملاحظات<textarea name="notes">${esc(t.notes || '')}</textarea></label>`,
  async f => {
    const link = f.enrollment_id, linkAmt = Number(f.link_amount || 0);
    const rFile = form.elements.receipt_file.files[0];
    delete f.enrollment_id; delete f.link_amount; delete f.receipt_file;
    f.amount = Number(f.amount); f.rate_to_usd = Math.round(Number(f.rate_jod || 1) / jodRate() * 1e6) / 1e6; if (f.currency !== 'JOD' && f.currency !== 'USD') localStorage.setItem('jodrate_' + f.currency, f.rate_jod); delete f.rate_jod; f.fee_usd = Math.round(Number(f.fee_jod || 0) / jodRate() * 100) / 100; delete f.fee_jod;
    if (f.currency === 'JOD') f.rate_to_usd = Math.round(1e6 / jodRate()) / 1e6; if (f.currency === 'USD') f.rate_to_usd = 1;
    if (f.reference && isNew) {
      const { data: dup } = await sb.from('transfers').select('ref_no').eq('reference', f.reference).limit(1);
      if (dup && dup.length && !confirm(`رقم المرجع نفسه مسجّل في الحوالة ${dup[0].ref_no}. هل تريد التسجيل مرة أخرى؟`)) return false;
    }
    const q = isNew ? sb.from('transfers').insert(f).select('*').single() : sb.from('transfers').update(f).eq('id', t.id).select('*').single();
    const { data: saved, error } = await q;
    if (fail(error)) return false;
    if (rFile) { saved.receipt_path = t.receipt_path; if (await trReceiptUpload(saved, rFile)) toast('حُفظت صورة الوصل'); }
    if (isNew && link && f.kind !== 'other') {
      const amt = linkAmt > 0 ? linkAmt : Math.round(f.amount * f.rate_to_usd * 100) / 100;
      const pid = await createPaymentFromTransfer(saved, link, amt);
      if (pid) { toast(`سُجّلت الحوالة ${saved.ref_no} ورُبطت بالطالب`); location.hash = '#/receipt/' + pid; return; }
    }
    toast(isNew ? `سُجّلت الحوالة ${saved.ref_no}` : 'تم الحفظ'); route();
    if (isNew) setTimeout(() => showAllocation(saved).catch(() => {}), 600);
  }, isNew ? 'تسجيل الحوالة' : 'حفظ');
  const calc = () => {
    const c = form.elements.currency.value;
    if (c === 'JOD' || c === 'USD') form.elements.rate_jod.value = jodPer(c);
    $('#rateL', form).style.display = c === 'JOD' ? 'none' : '';
    $('#rateSrc', form).textContent = c === 'USD' ? 'سعر الدولار من الإعدادات (الصناديق ← قواعد التقسيم)' : (LIVE_JOD && LIVE_JOD[c]) ? 'سعر اليوم من الإنترنت — عدّله إذا كان سعر الصرّاف مختلفًا' : 'سعر تقريبي — تأكد منه وعدّله';
    const a = Number(form.elements.amount.value || 0), rj = Number(form.elements.rate_jod.value || 0), fee = Number(form.elements.fee_jod.value || 0);
    const usd = Math.round(a * rj / jodRate() * 100) / 100;
    $('#usdBox', form).innerHTML = `بالدينار: <b>${jodTxt(usd)}</b> — الصافي بعد العمولة: <b>${jodN(jod(usd) - fee)}</b>` + (c !== 'JOD' ? ` <span class="muted">(سعر الدولار ${jodRate()} دينار)</span>` : '');
    if (form.elements.link_amount && !form.elements.link_amount.dataset.touched) form.elements.link_amount.value = usd || '';
  };
  form.elements.currency.onchange = () => { form.elements.rate_jod.value = jodPer(form.elements.currency.value); calc(); };
  loadLiveRates().then(() => { if (isNew) form.elements.rate_jod.value = jodPer(form.elements.currency.value); calc(); });
  let prevAcc = form.elements.account_id.value;
  form.elements.account_id.onchange = async () => {
    const sel = form.elements.account_id;
    if (sel.value !== '__new') { prevAcc = sel.value; return calc(); }
    const name = (prompt('اسم مركز التحويل الجديد (مثال: صرافة الحمدان):') || '').trim();
    if (!name) { sel.value = prevAcc; return; }
    const { data: a, error } = await sb.from('money_accounts').insert({ name, kind: 'transfer', currency: 'JOD', active: true }).select('*').single();
    if (fail(error)) { sel.value = prevAcc; return; }
    accs.push(a);
    const o = document.createElement('option'); o.value = a.id; o.textContent = a.name; o.dataset.cur = 'JOD';
    sel.insertBefore(o, sel.querySelector('option[value="__new"]')); sel.value = prevAcc = a.id;
    toast('أُضيف مركز التحويل: ' + name); calc();
  };
  ['amount', 'rate_jod', 'fee_jod'].forEach(n => form.elements[n].addEventListener('input', calc));
  if (form.elements.link_amount) form.elements.link_amount.addEventListener('input', () => { form.elements.link_amount.dataset.touched = 1; });
  if (isNew) {
    if (!t.account_id) form.elements.account_id.onchange();
    bindInvoicePicker(form, invs, e => { if (e && !form.elements.sender_name.value) form.elements.sender_name.value = e.leads?.full_name || ''; if (e && !form.elements.link_amount.dataset.touched) { const usd = Math.round(Number(form.elements.amount.value || 0) * Number(form.elements.rate_jod.value || 0) / jodRate() * 100) / 100; form.elements.link_amount.value = Math.min(usd || e.balance, e.balance); } });
  }
  calc();
}

async function matchTransfer(t, invs) {
  const remain = Math.round((Number(t.amount_usd) - Number(t.matched_usd)) * 100) / 100;
  const [{ data: linked }, { data: pend }] = await Promise.all([
    sb.from('payments').select('id,amount,receipt_no,enrollment_id').eq('transfer_id', t.id),
    sb.from('payments').select('id,amount,paid_at,method,reference,receipt_no,enrollment_id').is('transfer_id', null).eq('verified', false).order('paid_at', { ascending: false }).limit(200)
  ]);
  const enOf = id => invs.find(e => e.id === id) || {};
  const sugg = (pend || []).sort((a, b) => Math.abs(a.amount - remain) - Math.abs(b.amount - remain)).slice(0, 15);
  const form = modal(`ربط الحوالة ${t.ref_no} (${jodTxt(t.amount_usd)})`, `
    <div class="full">
      <p>مبلغ الحوالة: <b>${jodTxt(t.amount_usd)}</b> — المربوط: <b>${jodTxt(t.matched_usd)}</b> — الباقي للربط: <b class="${remain > 0 ? 'orange' : ''}">${jodTxt(remain)}</b></p>
      ${(linked || []).length ? `<p class="muted">مربوطة بـ: ${(linked || []).map(p => `<a href="#/receipt/${p.id}">${esc(p.receipt_no)}</a> ${esc(enOf(p.enrollment_id).leads?.full_name || '')} (${jodTxt(p.amount)}) <button type="button" class="btn sm" data-unlink="${p.id}">فك الربط</button>`).join(' • ')}</p>` : ''}
      <h3>1) دفعات سجّلها الموظفون وتنتظر التأكيد</h3>
      ${sugg.length ? table([
        { t: 'الطالب', f: p => esc(enOf(p.enrollment_id).leads?.full_name || '—') + `<br><span class="muted">${esc(enOf(p.enrollment_id).invoice_no || '')}</span>` },
        { t: 'المبلغ', num: true, f: p => jodTxt(p.amount) },
        { t: 'التاريخ', f: p => esc(p.paid_at) },
        { t: 'المرجع', f: p => esc(p.reference || '') },
        { t: '', f: p => `<button type="button" class="btn sm green" data-link="${p.id}">ربط وتأكيد</button>` }
      ], sugg) : '<p class="muted">لا توجد دفعات بانتظار التأكيد.</p>'}
      <h3>2) أو سجّل دفعة جديدة لطالب من هذه الحوالة</h3>
      ${invoicePicker(invs)}
      <label>المبلغ الذي يُحسب للطالب بالدولار (عملة الفاتورة)<input type="number" step="any" min="0.01" name="amt" value="${remain > 0 ? remain : ''}"></label>
    </div>`,
  async f => {
    if (!f.enrollment_id) { toast('اختر فاتورة الطالب أو اضغط «ربط وتأكيد» على دفعة موجودة', true); return false; }
    const pid = await createPaymentFromTransfer(t, f.enrollment_id, f.amt);
    if (!pid) return false;
    toast('سُجّلت الدفعة ورُبطت بالحوالة'); location.hash = '#/receipt/' + pid;
  }, 'تسجيل الدفعة وإصدار السند');
  bindInvoicePicker(form, invs, e => { if (e) form.elements.amt.value = Math.min(remain > 0 ? remain : e.balance, e.balance); });
  $$('[data-link]', form).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('payments').update({ transfer_id: t.id, verified: true }).eq('id', b.dataset.link);
    if (fail(error)) return;
    form.closest('.modal-bg').remove(); toast('رُبطت الدفعة بالحوالة وتأكدت'); route();
  });
  $$('[data-unlink]', form).forEach(b => b.onclick = async () => {
    if (!confirm('فك ربط هذه الدفعة عن الحوالة؟ (الدفعة تبقى مسجّلة للطالب)')) return;
    const { error } = await sb.from('payments').update({ transfer_id: null }).eq('id', b.dataset.unlink);
    if (fail(error)) return;
    form.closest('.modal-bg').remove(); toast('تم فك الربط'); route();
  });
}

async function viewTransfers(main) {
  const F = S.trF || (S.trF = { from: today().slice(0, 8) + '01', to: today(), acc: '', st: '', q: '', tab: 'tr' });
  const [{ data: accs, error: e1 }, { data: trs, error: e2 }, { data: allTr }, { data: moves }, { data: accEx }] = await Promise.all([
    sb.from('money_accounts').select('*').order('created_at'),
    sb.from('transfer_status').select('*').gte('received_at', F.from).lte('received_at', F.to).order('received_at', { ascending: false }).order('created_at', { ascending: false }).limit(2000),
    sb.from('transfers').select('account_id,amount,currency,amount_usd,received_at'),
    sb.from('money_moves').select('*').order('moved_at', { ascending: false }),
    sb.from('expenses').select('account_id,amount,amount_original,currency,spent_at').not('account_id', 'is', null)
  ]);
  if (e1 || e2) { main.innerHTML = `<div class="warn">نظام الحوالات غير مفعّل بعد في قاعدة البيانات (ملف supabase/07_accounting_transfers.sql).<br><small>${esc((e1 || e2).message)}</small></div>`; return; }
  if (trs.length) {
    let { data: ext, error: exErr } = await sb.from('transfers').select('id,receipt_path,collected_at,collected_by,collect_move_id,issue_note,issue_at').in('id', trs.map(t => t.id));
    if (exErr) ({ data: ext } = await sb.from('transfers').select('id,receipt_path,collected_at,collected_by,collect_move_id').in('id', trs.map(t => t.id)));
    const em = {}; (ext || []).forEach(x => { em[x.id] = x; });
    trs.forEach(t => Object.assign(t, em[t.id] || {}));
  }
  const { data: pendAll } = await sb.from('transfers').select('id,amount_usd,fee_usd').is('collected_at', null);
  const { data: issAll } = await sb.from('transfers').select('id,ref_no,issue_note').not('issue_note', 'is', null);
  const accName = id => (accs.find(a => a.id === id) || {}).name || '—';
  const qn = F.q.trim().toLowerCase();
  const rows = trs.filter(t => (!F.acc || t.account_id === F.acc) && (!F.st || trState(t) === F.st) &&
    (!qn || [t.ref_no, t.receiver_name, t.sender_name, t.reference, t.notes].join(' ').toLowerCase().includes(qn)) &&
    (F.col !== 'pending' || !t.collected_at) && (F.col !== 'done' || t.collected_at) && (F.col !== 'issue' || t.issue_note));
  const sum = (a, k) => a.reduce((s, x) => s + Number(x[k] || 0), 0);
  const unm = trs.filter(t => ['unmatched', 'partial'].includes(trState(t)));
  main.innerHTML = `<div class="head"><h1>الحوالات الواردة</h1><div class="actions"><button class="btn primary" id="addTr">+ حوالة واردة</button><button class="btn" id="csvTr">تصدير Excel</button></div></div>
    <div class="tabs"><button class="btn ${F.tab === 'tr' ? 'primary' : ''}" data-tab="tr">🏦 الحوالات</button><button class="btn ${F.tab === 'acc' ? 'primary' : ''}" data-tab="acc">💼 الحسابات المالية (${accs.length})</button></div>
    <div class="filters">
      <label>من <input type="date" id="tFrom" value="${esc(F.from)}"></label><label>إلى <input type="date" id="tTo" value="${esc(F.to)}"></label>
      <button class="btn sm" id="tMonth">هذا الشهر</button><button class="btn sm" id="tLast">الشهر الماضي</button>
      ${F.tab === 'tr' ? `<select id="tAcc"><option value="">كل الحسابات</option>${accs.map(a => `<option value="${a.id}" ${a.id === F.acc ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <select id="tSt"><option value="">كل الحالات</option>${Object.entries(TR_STATE).map(([k, v]) => `<option value="${k}" ${k === F.st ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>
      <select id="tCol"><option value="">سُحبت وبانتظار السحب</option><option value="pending" ${F.col === 'pending' ? 'selected' : ''}>⏳ بانتظار السحب فقط</option><option value="done" ${F.col === 'done' ? 'selected' : ''}>✅ سُحبت فقط</option><option value="issue" ${F.col === 'issue' ? 'selected' : ''}>⚠️ فيها مشكلة فقط</option></select>
      <input id="tQ" type="search" placeholder="🔍 رقم الحوالة أو المحوِّل أو المرجع" value="${esc(F.q)}">` : ''}
    </div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi green"><div class="n">${jodTxt(sum(trs, 'amount_usd'))}</div><div class="l">مجموع الوارد في الفترة (${trs.length} حوالة)</div></div>
      <div class="kpi red"><div class="n">${jodTxt(sum(trs, 'fee_usd'))}</div><div class="l">عمولات الحوالات</div></div>
      <div class="kpi"><div class="n">${jodTxt(sum(trs, 'net_usd'))}</div><div class="l">الصافي بعد العمولات</div></div>
      <div class="kpi ${(pendAll || []).length ? 'orange' : 'green'}" id="kPend" style="cursor:pointer"><div class="n">${(pendAll || []).length}</div><div class="l">⏳ بانتظار السحب من الصرّاف (${jodN((pendAll || []).reduce((s, x) => s + jod(Number(x.amount_usd) - Number(x.fee_usd)), 0))}) — كل الفترات</div></div>
      <div class="kpi ${unm.length ? 'orange' : ''}"><div class="n">${unm.length}</div><div class="l">حوالات لم تُربط بطالب (${jodTxt(unm.reduce((s, t) => s + Number(t.amount_usd) - Number(t.matched_usd), 0))})</div></div>
    </div>
    ${(issAll || []).length ? `<div class="warn" id="issBox" style="cursor:pointer"><b>⚠️ حوالات فيها مشكلة (${issAll.length}):</b> ${issAll.map(x => `<div>• <b>${esc(x.ref_no)}</b>: ${esc(x.issue_note)}</div>`).join('')}</div>` : ''}
    <div id="tBody"></div>`;
  if ($('#issBox')) $('#issBox').onclick = () => { F.col = 'issue'; F.from = '2020-01-01'; route(); };
  const body = $('#tBody');
  if (F.tab === 'tr') {
    S.rcvNames = [...new Set([...(S.rcvNames || []), ...trs.map(t => t.receiver_name).filter(Boolean)])];
    const rcvs = [...new Set(trs.map(t => t.receiver_name || '—'))].map(n => { const x = trs.filter(t => (t.receiver_name || '—') === n); return { n, c: x.length, net: sum(x, 'net_usd') }; });
    const perAcc = accs.map(a => { const x = trs.filter(t => t.account_id === a.id); return { a, n: x.length, orig: sum(x, 'amount'), usd: sum(x, 'amount_usd'), fee: sum(x, 'fee_usd'), net: sum(x, 'net_usd') }; }).filter(x => x.n);
    body.innerHTML = (perAcc.length ? `<h2>حسب الحساب</h2>` + table([
      { t: 'الحساب', f: x => `<b>${esc(x.a.name)}</b>` }, { t: 'عدد الحوالات', num: true, f: x => x.n },
      { t: 'المبلغ', num: true, f: x => jodTxt(x.usd) }, { t: 'العمولات', num: true, f: x => jodTxt(x.fee) }, { t: 'الصافي', num: true, f: x => jodTxt(x.net) }
    ], perAcc) : '') + (rcvs.length ? `<h2>حسب المستلم (الحوالة باسم مين)</h2>` + table([
      { t: 'المستلم', f: x => `<b>${esc(x.n)}</b>` }, { t: 'عدد الحوالات', num: true, f: x => x.c }, { t: 'الصافي', num: true, f: x => jodTxt(x.net) }
    ], rcvs) : '') + `<h2>الحوالات (${rows.length})</h2>` + table([
      { t: 'الرقم', f: t => `<b>${esc(t.ref_no)}</b><br><span class="muted">${esc(t.received_at)}</span>` +
          (t.issue_note ? `<div style="margin-top:4px;background:#fee2e2;color:#991b1b;border-radius:6px;padding:4px 6px;font-weight:700;max-width:260px">⚠️ ${esc(t.issue_note)}</div>` : '') +
          (t.notes ? `<div class="muted" style="margin-top:4px;max-width:260px;white-space:pre-wrap">📝 ${esc(t.notes)}</div>` : '') },
      { t: 'الحساب', f: t => esc(accName(t.account_id)) + `<br><span class="muted">${esc(L.method[t.method] || t.method)}</span>` },
      { t: 'باسم', f: t => `<b>${esc(t.receiver_name || '—')}</b>` },
      { t: 'المحوِّل', f: t => esc(t.sender_name || '—') + (t.reference ? `<br><span class="muted" dir="ltr">${esc(t.reference)}</span>` : '') },
      { t: 'المبلغ', num: true, f: t => t.currency === 'JOD' ? `<b>${jodN(t.amount)}</b>` : `<b>${jodTxt(t.amount_usd)}</b><br><span class="muted">${cur(t.amount, t.currency)}</span>` },
      { t: 'العمولة', num: true, f: t => Number(t.fee_usd) ? jodTxt(t.fee_usd) : '—' },
      { t: 'الوصل والسحب', f: t => (t.receipt_path ? `<button class="btn sm" data-rv="${t.id}">📷 الوصل</button>` : `<button class="btn sm" data-ru="${t.id}">➕ صورة الوصل</button>`) + '<br>' +
          (t.collected_at ? `<span class="badge b-ok">✅ سُحبت ${esc(fdt(t.collected_at))}</span> <button class="btn sm" data-uc="${t.id}" title="تراجع">↩︎</button>` : `<button class="btn sm green" data-cl="${t.id}">✅ تم السحب</button>`) },
      { t: 'الحالة', f: t => { const s = TR_STATE[trState(t)]; return `<span class="badge ${s[0]}">${s[1]}</span>` + (t.payments_count ? `<br><span class="muted">${t.payments_count} دفعة — ${jodTxt(t.matched_usd)}</span>` : ''); } },
      { t: '', f: t => `<button class="btn sm primary" data-al="${t.id}">التوزيع</button> ${t.kind !== 'other' ? `<button class="btn sm green" data-m="${t.id}">ربط بطالب</button> ` : ''}<button class="btn sm ${t.issue_note ? 'danger' : ''}" data-iss="${t.id}">${t.issue_note ? '⚠️ المشكلة' : '⚠️ مشكلة'}</button> <button class="btn sm" data-e="${t.id}">تعديل</button> <button class="btn sm danger" data-d="${t.id}">حذف</button>` }
    ], rows);
  } else {
    const B = accountBalances(accs, allTr, moves, accEx);
    const aN = id => (accs.find(a => a.id === id) || {}).name || '—';
    const totalBal = accs.reduce((x, a) => x + B[a.id].bal, 0);
    body.innerHTML = `<p class="muted">الرصيد الحقيقي = الرصيد الافتتاحي + الحوالات الواردة + ما حُوّل إليه − ما سُحب منه − المصاريف المدفوعة منه. كله بالدينار. إذا كان الرصيد الافتتاحي صفرًا تُحسب كل الحركات.</p>
      <div class="grid k4" style="margin-bottom:10px"><div class="kpi green"><div class="n">${jodN(totalBal)}</div><div class="l">مجموع ما عندك في كل الحسابات</div></div></div>
      <div class="actions" style="margin-bottom:8px"><button class="btn primary" id="addMove">⇄ سحب / تحويل بين الحسابات</button> <button class="btn" id="addAcc">+ مركز تحويل أو حساب جديد</button></div>` + table([
      { t: 'الحساب', f: a => `<b>${esc(a.name)}</b>${a.active ? '' : ' <span class="badge b-bad">متوقف</span>'}<br><span class="muted">${esc(ACC_KIND[a.kind])}${a.holder ? ' — باسم ' + esc(a.holder) : ''}</span>` },
      { t: 'افتتاحي', num: true, f: a => B[a.id].open ? jodN(B[a.id].open) + `<br><span class="muted">${esc(a.opening_date)}</span>` : '—' },
      { t: 'حوالات واردة', num: true, f: a => B[a.id].tin ? jodN(B[a.id].tin) : '—' },
      { t: 'وارد من حسابات', num: true, f: a => B[a.id].mIn ? jodN(B[a.id].mIn) : '—' },
      { t: 'مسحوب/محوّل منه', num: true, f: a => B[a.id].mOut ? jodN(B[a.id].mOut) : '—' },
      { t: 'مصاريف دُفعت منه', num: true, f: a => B[a.id].ex ? jodN(B[a.id].ex) : '—' },
      { t: 'الرصيد الآن', num: true, f: a => `<b class="${B[a.id].bal < 0 ? 'red' : ''}">${jodN(B[a.id].bal)}</b>` },
      { t: '', f: a => `<button class="btn sm" data-ea="${a.id}">تعديل</button>` }
    ], accs.filter(a => a.active || B[a.id].bal)) + `<h2>آخر الحركات (سحب / تحويل)</h2>` + table([
      { t: 'التاريخ', f: m => esc(m.moved_at) }, { t: 'من', f: m => esc(aN(m.from_account)) }, { t: 'إلى', f: m => esc(aN(m.to_account)) },
      { t: 'المبلغ', num: true, f: m => `<b>${jodN(m.amount_jod)}</b>` + (Number(m.fee_jod) ? `<br><span class="muted">عمولة ${jodN(m.fee_jod)}</span>` : '') },
      { t: 'ملاحظات', f: m => esc(m.notes || '') },
      { t: '', f: m => `<button class="btn sm" data-em="${m.id}">تعديل</button> <button class="btn sm danger" data-dm="${m.id}">حذف</button>` }
    ], (moves || []).slice(0, 100));
    $('#addMove').onclick = () => moveForm(accs);
    $$('[data-em]', main).forEach(b => b.onclick = () => moveForm(accs, moves.find(m => m.id === b.dataset.em)));
    $$('[data-dm]', main).forEach(b => b.onclick = async () => {
      if (!confirm('حذف هذه الحركة؟')) return;
      const { error } = await sb.from('money_moves').delete().eq('id', b.dataset.dm);
      if (!fail(error)) route();
    });
    const accForm = (a = {}) => modal(a.id ? 'تعديل ' + a.name : 'حساب مالي جديد', `
      <label class="full">اسم الحساب *<input name="name" required value="${esc(a.name || '')}"></label>
      <label>النوع<select name="kind">${opts(ACC_KIND, a.kind || 'bank')}</select></label>
      <label>العملة<select name="currency">${opts(CURR, a.currency || 'JOD')}</select></label>
      <label>باسم<input name="holder" value="${esc(a.holder || '')}"></label>
      <label>الرصيد الافتتاحي (بعملة الحساب)<input type="number" step="any" name="opening_balance" value="${esc(a.opening_balance ?? 0)}"></label>
      <label>تاريخ الرصيد الافتتاحي<input type="date" name="opening_date" value="${esc(a.opening_date || today())}"></label>
      <label class="chk"><input type="checkbox" name="active" ${a.active !== false ? 'checked' : ''}> فعّال</label>
      <label class="full">ملاحظات<textarea name="notes">${esc(a.notes || '')}</textarea></label>`,
    async f => {
      f.opening_balance = Number(f.opening_balance || 0);
      const { error } = a.id ? await sb.from('money_accounts').update(f).eq('id', a.id) : await sb.from('money_accounts').insert(f);
      if (fail(error)) return false;
      toast('تم الحفظ'); route();
    });
    $('#addAcc').onclick = () => accForm();
    $$('[data-ea]', main).forEach(b => b.onclick = () => accForm(accs.find(a => a.id === b.dataset.ea)));
  }
  const set = (a, b2) => { F.from = a; F.to = b2; route(); };
  $('#tFrom').onchange = e => set(e.target.value || F.from, F.to);
  $('#tTo').onchange = e => set(F.from, e.target.value || F.to);
  $('#tMonth').onclick = () => set(today().slice(0, 8) + '01', today());
  $('#tLast').onclick = () => { const l = addDays(today().slice(0, 8) + '01', -1); set(l.slice(0, 8) + '01', l); };
  $$('[data-tab]', main).forEach(b => b.onclick = () => { F.tab = b.dataset.tab; route(); });
  if ($('#tAcc')) $('#tAcc').onchange = e => { F.acc = e.target.value; route(); };
  if ($('#tSt')) $('#tSt').onchange = e => { F.st = e.target.value; route(); };
  if ($('#tCol')) $('#tCol').onchange = e => { F.col = e.target.value; route(); };
  $('#kPend').onclick = () => { F.tab = 'tr'; F.col = 'pending'; F.from = '2020-01-01'; F.to = today(); route(); };
  const trOf = id => trs.find(t => t.id === id);
  $$('[data-rv]', main).forEach(b => b.onclick = () => trReceiptShow(trOf(b.dataset.rv)));
  $$('[data-ru]', main).forEach(b => b.onclick = () => trReceiptPick(trOf(b.dataset.ru)));
  $$('[data-cl]', main).forEach(b => b.onclick = () => { const t = trOf(b.dataset.cl); if (t.issue_note && !confirm('تنبيه: هذه الحوالة فيها مشكلة مسجّلة:\n' + t.issue_note + '\n\nهل تم حلها وسحبتها فعلًا؟')) return; trCollect(t, accs); });
  $$('[data-iss]', main).forEach(b => b.onclick = () => { const t = trOf(b.dataset.iss);
    modal('مشكلة في الحوالة ' + (t.ref_no || ''), `
      <p class="full muted">اكتب المشكلة (مثل: «تحتاج تفعيلًا من فلسطين قبل السحب»). تظهر باللون الأحمر في قائمة الحوالات وفي أعلى الصفحة حتى تُحل.</p>
      <label class="full">المشكلة<textarea name="issue_note" rows="3">${esc(t.issue_note || '')}</textarea></label>
      ${t.issue_note ? '<label class="full"><span><input type="checkbox" name="solved"> ✅ تم حل المشكلة (يُحذف التنبيه)</span></label>' : ''}`,
    async f => {
      const note = f.solved ? null : (f.issue_note || null);
      const { error } = await sb.from('transfers').update({ issue_note: note, issue_at: note ? new Date().toISOString() : null }).eq('id', t.id);
      if (fail(error)) return false;
      toast(note ? 'تم حفظ المشكلة' : 'تم إغلاق المشكلة'); route();
    }); });
  $$('[data-uc]', main).forEach(b => b.onclick = () => trUncollect(trOf(b.dataset.uc)));
  let tm; if ($('#tQ')) $('#tQ').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { F.q = e.target.value; route(); }, 400); };
  let invs = null; const getInvs = async () => (invs ||= await loadInvoicesForMatch());
  $('#addTr').onclick = async () => transferForm({ account_id: F.acc || null }, accs, await getInvs());
  $$('[data-al]', main).forEach(b => b.onclick = () => showAllocation(trs.find(t => t.id === b.dataset.al)));
  $$('[data-m]', main).forEach(b => b.onclick = async () => matchTransfer(trs.find(t => t.id === b.dataset.m), await getInvs()));
  $$('[data-e]', main).forEach(b => b.onclick = async () => transferForm(trs.find(t => t.id === b.dataset.e), accs, await getInvs()));
  $$('[data-d]', main).forEach(b => b.onclick = async () => {
    const t = trs.find(x => x.id === b.dataset.d);
    if (!confirm(`حذف الحوالة ${t.ref_no}؟ الدفعات المربوطة بها تبقى مسجّلة للطلاب لكن يُفك ربطها.`)) return;
    const { error } = await sb.from('transfers').delete().eq('id', t.id);
    if (fail(error)) return;
    if (t.collect_move_id) await sb.from('money_moves').delete().eq('id', t.collect_move_id);
    if (t.receipt_path) await sb.storage.from('transfer-receipts').remove([t.receipt_path]);
    toast('تم الحذف'); route();
  });
  $('#csvTr').onclick = () => csvDownload(`OSIA-transfers-${F.from}-${F.to}.csv`,
    ['الرقم', 'التاريخ', 'الحساب', 'الطريقة', 'باسم', 'المحوّل', 'الدولة', 'المبلغ', 'العملة', 'سعر الصرف', 'بالدولار', 'العمولة', 'الصافي', 'المربوط بطلاب', 'الحالة', 'المرجع', 'ملاحظات'],
    rows.map(t => [t.ref_no, t.received_at, accName(t.account_id), L.method[t.method], t.receiver_name, t.sender_name, t.sender_country, t.amount, t.currency, t.rate_to_usd, t.amount_usd, t.fee_usd, t.net_usd, t.matched_usd, TR_STATE[trState(t)][1], t.reference, t.notes]));
}


/* ---------------------------------------------------------------------
   المحاسبة (2): الصناديق — كل حوالة تُقسم تلقائيًا (في قاعدة البيانات)
   وهنا: كم اكتمل من كل صندوق هذا الشهر، كم يُسحب بالدينار، الصرف، والأرصدة
   --------------------------------------------------------------------- */
const FUND_KIND = { per_student: 'مبلغ ثابت لكل طالب دبلوم', percent: 'نسبة من كل حوالة', monthly: 'مبلغ شهري حتى يكتمل', overflow: 'نسبة من الفائض' };
const FUND_CAT = { cert: 'other', trainers: 'trainer', ads: 'ads', subs: 'tools', reserve: 'other', profit: 'other' };
const jodRate = () => Number(S.settings.usd_to_jod) || 0.709;
const jod = usd => Math.round(Number(usd || 0) * jodRate() * 100) / 100;
const jodTxt = usd => jod(usd).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' د.أ';
const fundRule = f => f.kind === 'percent' ? `${Number(f.value)}% من كل حوالة` : f.kind === 'overflow' ? `${Number(f.value)} جزء من الفائض`
  : `${Number(f.value)} ${f.currency === 'JOD' ? 'دينار' : '$'}${f.kind === 'monthly' ? ' شهريًا' : ' لكل طالب'}`;
const fundTargetUsd = f => f.kind === 'monthly' ? (f.currency === 'JOD' ? Number(f.value) / jodRate() : Number(f.value)) : null;

async function showAllocation(t) {
  const [{ data: al }, { data: funds }] = await Promise.all([
    sb.from('fund_allocations').select('*').eq('transfer_id', t.id),
    sb.from('funds').select('*').order('priority')
  ]);
  const fn = Object.fromEntries((funds || []).map(f => [f.key, f]));
  const rows = (funds || []).map(f => ({ f, amt: (al || []).filter(a => a.fund_key === f.key).reduce((s, a) => s + Number(a.amount_usd), 0) })).filter(x => x.amt > 0);
  const wd = rows.filter(x => x.f.action === 'withdraw').reduce((s, x) => s + x.amt, 0);
  const kp = rows.filter(x => x.f.action !== 'withdraw').reduce((s, x) => s + x.amt, 0);
  const form = modal(`توزيع الحوالة ${t.ref_no} — ${jodTxt(t.net_usd ?? t.amount_usd)}`, `<div class="full">
    <div class="grid c2" style="margin-bottom:10px">
      <div class="kpi green"><div class="n">${jodTxt(wd)}</div><div class="l">💵 تقدر تسحبه</div></div>
      <div class="kpi"><div class="n">${jodTxt(kp)}</div><div class="l">🔒 خلّيه محجوزًا للمصاريف</div></div></div>
    ${rows.length ? table([
      { t: 'الصندوق', f: x => `<b>${esc(x.f.name)}</b>` },
      { t: 'المبلغ', num: true, f: x => jodTxt(x.amt) },
      { t: 'الإجراء', f: x => x.f.action === 'withdraw' ? '<span class="badge b-ok">تسحبه</span>' : '<span class="badge b-contacted">محجوز</span>' }
    ], rows) : '<p class="muted">لم تُقسم هذه الحوالة بعد. اضغط «إعادة الحساب» في صفحة الصناديق.</p>'}
    <p class="muted">التقسيم يتم بالترتيب: رسوم الشهادات لطلاب الدبلوم، ثم نسبة المدربين، ثم الصناديق الشهرية حتى يكتمل كل منها، ثم الفائض للاحتياطي والأرباح.</p></div>`, () => true, 'تم');
  $('[data-close]', form).remove();
}

function fundSpendForm(funds, accs, fundKey) {
  const fm = modal('صرف من صندوق', `
    <label class="full">الصندوق *<select name="fund_key" required>${funds.map(f => `<option value="${f.key}" ${f.key === fundKey ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
    <label>المبلغ *<input type="number" step="any" min="0.01" name="amount_original" required></label>
    <label>العملة<select name="currency"><option value="JOD">دينار</option><option value="USD">دولار</option></select></label>
    <label>التاريخ<input type="date" name="spent_at" value="${esc(today())}"></label>
    <label>من حساب<select name="account_id"><option value="">—</option>${accs.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
    <label class="full">البيان *<input name="notes" required placeholder="مثال: راتب سالي لشهر 12 / أجر المدرب أحمد لدورة ..."></label>
    <p class="muted full" id="spUsd"></p>`,
  async f => {
    f.amount_original = Number(f.amount_original);
    f.amount = f.currency === 'JOD' ? Math.round(f.amount_original / jodRate() * 100) / 100 : f.amount_original;
    f.category = f.fund_key.startsWith('sal_') ? 'salary' : (FUND_CAT[f.fund_key] || 'other');
    const { error } = await sb.from('expenses').insert(f);
    if (fail(error)) return false;
    toast('سُجّل الصرف'); route();
  }, 'تسجيل الصرف');
  const E = fm.elements;
  const upd = () => { const a = Number(E.amount_original.value || 0); $('#spUsd', fm).textContent = E.currency.value === 'JOD' ? '' : `= ${jodTxt(a)} (سعر الدولار ${jodRate()} دينار)`; };
  E.amount_original.addEventListener('input', upd); E.currency.addEventListener('change', upd); upd();
}

async function viewFunds(main) {
  const F = S.fundF || (S.fundF = { month: today().slice(0, 7), tab: 'month' });
  const m0 = F.month + '-01', m1 = addDays(addDays(m0, 32).slice(0, 8) + '01', -1);
  const [{ data: funds, error }, { data: allAl }, { data: exps }, { data: trs }, { data: accs }] = await Promise.all([
    sb.from('funds').select('*').order('priority'),
    sb.from('fund_allocations').select('fund_key,amount_usd,month,transfer_id'),
    sb.from('expenses').select('id,fund_key,amount,amount_original,currency,spent_at,notes,account_id').not('fund_key', 'is', null).order('spent_at', { ascending: false }),
    sb.from('transfer_status').select('*').gte('received_at', m0).lte('received_at', m1).order('received_at', { ascending: false }),
    sb.from('money_accounts').select('id,name').eq('active', true).order('name')
  ]);
  if (error) { main.innerHTML = `<div class="warn">نظام الصناديق غير مفعّل بعد في قاعدة البيانات (ملف supabase/08_funds.sql).<br><small>${esc(error.message)}</small></div>`; return; }
  const al = allAl || [], ex = exps || [];
  const mAl = al.filter(a => String(a.month).slice(0, 7) === F.month);
  const mEx = ex.filter(e => String(e.spent_at).slice(0, 7) === F.month);
  const s = (arr, k) => arr.reduce((x, r) => x + Number(r[k] || 0), 0);
  const stat = funds.map(f => {
    const inM = s(mAl.filter(a => a.fund_key === f.key), 'amount_usd');
    const outM = s(mEx.filter(e => e.fund_key === f.key), 'amount');
    const bal = s(al.filter(a => a.fund_key === f.key), 'amount_usd') - s(ex.filter(e => e.fund_key === f.key), 'amount');
    const target = fundTargetUsd(f);
    return { f, inM, outM, bal, target, pct: target ? Math.min(100, Math.round(inM * 100 / target)) : null };
  });
  const totalIn = s(trs || [], 'net_usd');
  const monthly = stat.filter(x => x.f.active && x.f.kind === 'monthly');
  const short = monthly.reduce((a, x) => a + Math.max(0, x.target - x.inM), 0) + stat.filter(x => x.f.action === 'withdraw').reduce((a, x) => a + Math.max(0, x.outM - x.inM), 0);
  // سحب أكثر من النصيب (مثل مصاريف سالي): الزيادة تُؤخذ من المال المحجوز فتزيد النقص
  const overSum = stat.filter(x => x.f.action === 'withdraw').reduce((a, x) => a + Math.max(0, x.outM - x.inM), 0);
  const salShort = monthly.filter(x => x.f.key.startsWith('sal_')).reduce((a, x) => a + Math.max(0, x.target - x.inM), 0) + overSum;
  const wFunds = stat.filter(x => x.f.action === 'withdraw' && x.f.active);
  const wdM = stat.filter(x => x.f.action === 'withdraw').reduce((a, x) => a + x.inM, 0);
  const wdS = stat.filter(x => x.f.action === 'withdraw' && x.inM - x.outM > 0.005);
  const avW = wdS.reduce((a, x) => a + x.inM - x.outM, 0);
  const wdList = wdS.map(x => `${esc(x.f.name)}: ${jodTxt(x.inM - x.outM)}`).join('<br>');
  const months = [...new Set([today().slice(0, 7), ...al.map(a => String(a.month).slice(0, 7))])].sort().reverse();

  main.innerHTML = `<div class="head"><h1>الصناديق</h1><div class="actions">${wFunds.map(x => `<button class="btn green" data-wd="${x.f.key}">💸 سحب من «${esc(x.f.name)}»</button>`).join('')}<button class="btn primary" id="spend">− صرف من صندوق</button><button class="btn" id="realloc">↻ إعادة الحساب</button></div></div>
    <div class="tabs"><button class="btn ${F.tab === 'month' ? 'primary' : ''}" data-tab="month">📊 الشهر</button><button class="btn ${F.tab === 'spent' ? 'primary' : ''}" data-tab="spent">📤 المصروف من الصناديق</button><button class="btn ${F.tab === 'rules' ? 'primary' : ''}" data-tab="rules">⚙️ قواعد التقسيم</button></div>
    <div class="filters"><label>الشهر <select id="fm">${months.map(x => `<option ${x === F.month ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <span class="muted">سعر الدولار: ${jodRate()} دينار</span></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi green"><div class="n">${jodTxt(totalIn)}</div><div class="l">الوارد هذا الشهر (${(trs || []).length} حوالة)</div></div>
      <div class="kpi green"><div class="n">${jodTxt(Math.max(0, avW))}</div><div class="l"><b>💵 تقدر تسحبه الآن</b>${wdList ? '<br>' + wdList : ''}</div></div>
      <div class="kpi ${salShort > 0 ? 'red' : 'green'}"><div class="n">${salShort > 0 ? jodTxt(salShort) : '✓ مكتملة'}</div><div class="l">${salShort > 0 ? 'ينقص لاكتمال الرواتب' : 'رواتب هذا الشهر'}</div></div>
      <div class="kpi ${short > 0 ? 'orange' : 'green'}"><div class="n">${short > 0 ? jodTxt(short) : '✓'}</div><div class="l">ينقص لاكتمال كل الصناديق الشهرية</div></div>
    </div>
    ${wFunds.map(x => { const o = Math.max(0, x.outM - x.inM); return `<div class="${o > 0 ? 'warn' : 'ok-box'}" style="margin-bottom:10px"><b>${esc(x.f.name)} — ${esc(F.month)}:</b> النصيب من الحوالات ${jodTxt(x.inM)} — سُحب فعلًا ${jodTxt(x.outM)} — ${o > 0 ? `<b>سُحب أكثر من النصيب بـ ${jodTxt(o)}</b>. هذه الزيادة أُخذت من المال المحجوز للرواتب والمصاريف، فزاد النقص بنفس المبلغ.` : `الباقي من النصيب ${jodTxt(x.inM - x.outM)}.`}</div>`; }).join('')}
    <div id="fBody"></div>`;
  const body = $('#fBody');
  $$('[data-wd]', main).forEach(b => b.onclick = () => fundSpendForm(funds, accs || [], b.dataset.wd));

  if (F.tab === 'month') {
    body.innerHTML = table([
      { t: 'الصندوق', f: x => `<b>${esc(x.f.name)}</b>${x.f.active ? '' : ' <span class="badge b-bad">متوقف</span>'}<br><span class="muted">${esc(fundRule(x.f))}</span>` },
      { t: 'دخل هذا الشهر', num: true, f: x => jodTxt(x.inM) },
      { t: 'الاكتمال', f: x => x.target ? `<div class="bar"><span style="width:${x.pct}%" class="${x.pct >= 100 ? 'full' : ''}"></span></div><span class="muted">${x.pct}% من ${x.f.currency === 'JOD' ? jodN(x.f.value) : jodTxt(x.target)}</span>` : '—' },
      { t: 'صُرف هذا الشهر', num: true, f: x => x.outM ? jodTxt(x.outM) : '—' },
      { t: 'رصيد الصندوق', num: true, f: x => `<b class="${x.bal < 0 ? 'red' : ''}">${jodTxt(Math.round(x.bal * 100) / 100)}</b>` },
      { t: 'الإجراء', f: x => x.f.action === 'withdraw' ? '<span class="badge b-ok">💵 تسحبه</span>' : '<span class="badge b-contacted">🔒 محجوز للمصروف</span>' },
      { t: '', f: x => `<button class="btn sm" data-sp="${x.f.key}">صرف</button>` }
    ], stat) + `<h2>توزيع حوالات الشهر</h2>` + table([
      { t: 'الحوالة', f: t => `<b>${esc(t.ref_no)}</b><br><span class="muted">${esc(t.received_at)} — ${esc(t.sender_name || '')}</span>` },
      { t: 'الصافي', num: true, f: t => jodTxt(t.net_usd) },
      { t: 'تقدر تسحبه', num: true, f: t => { const w = mAl.filter(a => a.transfer_id === t.id && (funds.find(f => f.key === a.fund_key) || {}).action === 'withdraw').reduce((x, a) => x + Number(a.amount_usd), 0); return `<b>${jodTxt(w)}</b>`; } },
      { t: 'محجوز للمصاريف', num: true, f: t => jodTxt(mAl.filter(a => a.transfer_id === t.id && (funds.find(f => f.key === a.fund_key) || {}).action !== 'withdraw').reduce((x, a) => x + Number(a.amount_usd), 0)) },
      { t: '', f: t => `<button class="btn sm" data-al="${t.id}">التفاصيل</button>` }
    ], trs || []);
    $$('[data-sp]', main).forEach(b => b.onclick = () => fundSpendForm(funds, accs || [], b.dataset.sp));
    $$('[data-al]', main).forEach(b => b.onclick = () => showAllocation((trs || []).find(t => t.id === b.dataset.al)));
  } else if (F.tab === 'spent') {
    const fname = k => (funds.find(f => f.key === k) || {}).name || k;
    const aname = id => ((accs || []).find(a => a.id === id) || {}).name || '—';
    body.innerHTML = `<p class="muted">كل ما صُرف من الصناديق في ${esc(F.month)}. الصرف يظهر أيضًا في صفحة المصاريف وفي تقرير الأرباح.</p>` + table([
      { t: 'التاريخ', f: e => esc(e.spent_at) },
      { t: 'الصندوق', f: e => esc(fname(e.fund_key)) },
      { t: 'البيان', f: e => esc(e.notes || '') },
      { t: 'المبلغ', num: true, f: e => (e.currency === 'JOD' && e.amount_original ? jodN(e.amount_original) : jodTxt(e.amount)) },
      { t: 'من حساب', f: e => esc(aname(e.account_id)) },
      { t: '', f: e => `<button class="btn sm danger" data-dx="${e.id}">حذف</button>` }
    ], mEx);
    $$('[data-dx]', main).forEach(b => b.onclick = async () => {
      if (!confirm('حذف عملية الصرف هذه؟')) return;
      const { error } = await sb.from('expenses').delete().eq('id', b.dataset.dx);
      if (!fail(error)) route();
    });
  } else {
    body.innerHTML = `<div class="ok-box">ترتيب التقسيم لكل حوالة: <b>1)</b> رسوم الشهادة لكل طالب دبلوم (مرة واحدة لكل تسجيل)، ثم <b>2)</b> النسب الثابتة (المدربون)، ثم <b>3)</b> الصناديق الشهرية بالترتيب حتى يكتمل مبلغ كل واحد منها في الشهر، ثم <b>4)</b> الفائض يُقسم بين الاحتياطي والأرباح. الرقم الأصغر في «الترتيب» يأخذ أولًا.</div>
      <div class="card" style="margin:10px 0"><form class="f" id="rateF"><label>سعر الدولار بالدينار<input type="number" step="any" name="usd_to_jod" value="${esc(jodRate())}"></label><div><button class="btn primary">حفظ السعر</button></div></form></div>
      <div class="actions" style="margin-bottom:8px"><button class="btn primary" id="addFund">+ صندوق جديد</button></div>` + table([
      { t: 'الترتيب', num: true, f: x => x.priority },
      { t: 'الصندوق', f: x => `<b>${esc(x.name)}</b>${x.active ? '' : ' <span class="badge b-bad">متوقف</span>'}${x.notes ? `<br><span class="muted">${esc(x.notes)}</span>` : ''}` },
      { t: 'القاعدة', f: x => esc(FUND_KIND[x.kind]) + '<br><b>' + esc(fundRule(x)) + '</b>' },
      { t: 'الإجراء', f: x => x.action === 'withdraw' ? 'تسحبه' : 'محجوز' },
      { t: '', f: x => `<button class="btn sm" data-ef="${x.key}">تعديل</button>` }
    ], funds);
    const fundForm = (x = {}) => modal(x.key ? 'تعديل ' + x.name : 'صندوق جديد', `
      ${x.key ? '' : '<label>رمز قصير بالإنجليزية *<input name="key" required pattern="[a-z_]+" placeholder="commission"></label>'}
      <label class="full">الاسم *<input name="name" required value="${esc(x.name || '')}"></label>
      <label>نوع القاعدة<select name="kind">${opts(FUND_KIND, x.kind || 'monthly')}</select></label>
      <label>القيمة (مبلغ أو نسبة)<input type="number" step="any" name="value" value="${esc(x.value ?? 0)}"></label>
      <label>العملة (للمبالغ)<select name="currency"><option value="JOD" ${x.currency !== 'USD' ? 'selected' : ''}>دينار</option><option value="USD" ${x.currency === 'USD' ? 'selected' : ''}>دولار</option></select></label>
      <label>الترتيب<input type="number" name="priority" value="${esc(x.priority ?? 100)}"></label>
      <label>الإجراء<select name="action"><option value="keep" ${x.action !== 'withdraw' ? 'selected' : ''}>محجوز للمصروف (يبقى)</option><option value="withdraw" ${x.action === 'withdraw' ? 'selected' : ''}>يُسحب نقدًا</option></select></label>
      <label class="chk"><input type="checkbox" name="active" ${x.active !== false ? 'checked' : ''}> فعّال</label>
      <label class="full">ملاحظات<input name="notes" value="${esc(x.notes || '')}"></label>`,
    async f => {
      f.value = Number(f.value || 0); f.priority = Number(f.priority || 100);
      const { error } = x.key ? await sb.from('funds').update(f).eq('key', x.key) : await sb.from('funds').insert(f);
      if (fail(error)) return false;
      await sb.rpc('reallocate_month', { p_month: m0 });
      toast('تم الحفظ وأُعيد تقسيم حوالات الشهر'); route();
    });
    $('#addFund').onclick = () => fundForm();
    $$('[data-ef]', main).forEach(b => b.onclick = () => fundForm(funds.find(f => f.key === b.dataset.ef)));
    $('#rateF').addEventListener('submit', async e => {
      e.preventDefault();
      const v = formData(e.target).usd_to_jod;
      const { error } = await sb.from('settings').upsert({ key: 'usd_to_jod', value: String(v) });
      if (fail(error)) return;
      await loadShared(); await sb.rpc('reallocate_month', { p_month: m0 });
      toast('تم حفظ السعر'); route();
    });
  }
  $('#fm').onchange = e => { F.month = e.target.value; route(); };
  $$('[data-tab]', main).forEach(b => b.onclick = () => { F.tab = b.dataset.tab; route(); });
  $('#spend').onclick = () => fundSpendForm(funds, accs || []);
  $('#realloc').onclick = async () => {
    const { error } = await sb.rpc('reallocate_month', { p_month: m0 });
    if (!fail(error)) { toast('أُعيد تقسيم حوالات ' + F.month); route(); }
  };
}


/* ---------------------------------------------------------------------
   المحاسبة (3): حركات النقد + الرواتب والسلف + مستحقات المدربين
   كل المبالغ هنا بالدينار؛ المصروف يُسجّل في expenses (بالدولار داخليًا)
   --------------------------------------------------------------------- */
const monthStart = d => String(d || today()).slice(0, 7) + '-01';
const monthLabel = m => String(m).slice(0, 7);
const jSum = (arr, k) => arr.reduce((s, r) => s + Number(r[k] || 0), 0);
const accOptsJ = (accs, sel, empty = '—') => `<option value="">${esc(empty)}</option>` + accs.filter(a => a.active !== false || a.id === sel).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');

/* تسجيل مصروف من صندوق (بالدينار) — يرجع رقم المصروف */
async function payFromFund({ fund_key, amount_jod, account_id, notes, category, cohort_id, program_id, spent_at }) {
  const row = { fund_key, program_id: program_id || null, account_id: account_id || null, notes, category: category || 'other', cohort_id: cohort_id || null,
    spent_at: spent_at || today(), amount_original: Number(amount_jod), currency: 'JOD',
    amount: Math.round(Number(amount_jod) / jodRate() * 100) / 100 };
  const { data, error } = await sb.from('expenses').insert(row).select('id').single();
  if (fail(error)) return null;
  return data.id;
}
async function unpayExpense(id) {
  if (!id) return true;
  const { error } = await sb.from('expenses').delete().eq('id', id);
  return !fail(error);
}

/* --------- حركات النقد: سحب / إيداع / تحويل بين الحسابات --------- */
function moveForm(accs, m = {}) {
  const cash = accs.find(a => a.kind === 'cash');
  modal(m.id ? 'تعديل الحركة' : 'سحب أو تحويل بين الحسابات', `
    <p class="muted full">مثال: استلمت حوالة من العلاونة نقدًا ← من «العلاونة للصرافة» إلى «الصندوق النقدي». أو أودعت نقدًا في البنك ← من «الصندوق النقدي» إلى «بنك الاتحاد».</p>
    <label>من حساب *<select name="from_account" required>${accOptsJ(accs, m.from_account, 'اختر')}</select></label>
    <label>إلى حساب *<select name="to_account" required>${accOptsJ(accs, m.to_account || cash?.id, 'اختر')}</select></label>
    <label>المبلغ (دينار) *<input type="number" step="any" min="0.01" name="amount_jod" required value="${esc(m.amount_jod || '')}"></label>
    <label>عمولة السحب/التحويل (دينار)<input type="number" step="any" min="0" name="fee_jod" value="${esc(m.fee_jod || 0)}"></label>
    <label>التاريخ<input type="date" name="moved_at" value="${esc(m.moved_at || today())}"></label>
    <label class="full">ملاحظات<input name="notes" value="${esc(m.notes || '')}"></label>`,
  async f => {
    if (f.from_account === f.to_account) { toast('اختر حسابين مختلفين', true); return false; }
    f.amount_jod = Number(f.amount_jod); f.fee_jod = Number(f.fee_jod || 0);
    const { error } = m.id ? await sb.from('money_moves').update(f).eq('id', m.id) : await sb.from('money_moves').insert(f);
    if (fail(error)) return false;
    toast('سُجّلت الحركة'); route();
  });
}

/* الرصيد الحقيقي لكل حساب بالدينار */
function accountBalances(accs, allTr, moves, exps) {
  const out = {};
  for (const a of accs) {
    const from = Number(a.opening_balance) ? a.opening_date : '0000-01-01';
    const open = Number(a.opening_balance || 0) * (a.currency === 'JOD' ? 1 : jodPer(a.currency));
    const tin = (allTr || []).filter(t => t.account_id === a.id && t.received_at >= from).reduce((s, t) => s + (t.currency === 'JOD' ? Number(t.amount) : jod(t.amount_usd)), 0);
    const mv = (moves || []).filter(m => m.moved_at >= from);
    const mIn = mv.filter(m => m.to_account === a.id).reduce((s, m) => s + Number(m.amount_jod), 0);
    const mOut = mv.filter(m => m.from_account === a.id).reduce((s, m) => s + Number(m.amount_jod) + Number(m.fee_jod || 0), 0);
    const ex = (exps || []).filter(e => e.account_id === a.id && e.spent_at >= from).reduce((s, e) => s + (e.currency === 'JOD' && e.amount_original ? Number(e.amount_original) : jod(e.amount)), 0);
    out[a.id] = { open, tin, mIn, mOut, ex, bal: Math.round((open + tin + mIn - mOut - ex) * 100) / 100 };
  }
  return out;
}

/* --------- الرواتب --------- */
// عمولة المبيعات: نسبة حسب نوع البرنامج (دبلوم/دورة/ورشة) من المدفوع فعلًا في الشهر أو من قيمة الفواتير المسجلة فيه
const comRate = kind => Number((S.settings || {})['commission_pct_' + kind] || 0);
const comBasis = () => ((S.settings || {}).commission_basis === 'paid' ? 'paid' : 'sold');
const comSellers = () => String((S.settings || {}).commission_sellers || '').split(',').filter(Boolean);
const kindTxtC = { diploma: 'دبلوم', course: 'دورة', workshop: 'ورشة' };
// عمولة فاتورة واحدة بالدولار (نفس حساب كشف الرواتب)، أو null إن كان البائع بلا عمولة
const invCommission = e => { if (!e || !comSellers().includes(e.seller_id) || ['withdrawn', 'refunded'].includes(e.status)) return null;
  const kind = (S.programs.find(x => x.id === e.program_id) || {}).kind || 'course', pct = comRate(kind);
  return { kind, pct, usd: Math.round(Number(e.agreed_price || 0) * pct) / 100 }; };
async function commissionLines(profileIds, month) {
  const from = month || '2000-01-01', to = month ? monthStart(addDays(month, 32)) : '2999-01-01';
  const basis = comBasis(), out = [];
  if (!profileIds.length) return out;
  if (basis === 'paid') {
    const { data, error } = await sb.from('payments').select('id,receipt_no,amount,paid_at,enrollments!inner(id,invoice_no,seller_id,program_id,status,leads(full_name))')
      .gte('paid_at', from).lt('paid_at', to).in('enrollments.seller_id', profileIds);
    if (fail(error)) return null;
    (data || []).forEach(p => { const e = p.enrollments; if (['withdrawn', 'refunded'].includes(e.status)) return;
      out.push({ seller: e.seller_id, ref: p.receipt_no, inv: e.invoice_no, student: (e.leads || {}).full_name, program_id: e.program_id, date: p.paid_at, usd: Number(p.amount) }); });
  } else {
    const { data, error } = await sb.from('enrollments').select('id,invoice_no,seller_id,program_id,status,agreed_price,created_at,leads(full_name)')
      .gte('created_at', from).lt('created_at', to).in('seller_id', profileIds).not('invoice_no', 'like', 'OLD-%');
    if (fail(error)) return null;
    (data || []).forEach(e => { if (['withdrawn', 'refunded'].includes(e.status)) return;
      out.push({ seller: e.seller_id, ref: e.invoice_no, inv: e.invoice_no, student: (e.leads || {}).full_name, program_id: e.program_id, date: String(e.created_at).slice(0, 10), usd: Number(e.agreed_price) }); });
  }
  out.forEach(l => { const pg = S.programs.find(x => x.id === l.program_id) || {}; l.kind = pg.kind || 'course'; l.pct = comRate(l.kind); l.com_usd = Math.round(l.usd * l.pct) / 100; l.com_jod = Math.round(l.com_usd * jodRate() * 100) / 100; });
  return out;
}
// صفحة العمولات: ملف لكل بائع (نور، فرح…) تُضاف إليه عمولة كل فاتورة باعها تلقائيًا. الحساب مباشر من الفواتير، فأي تعديل على الفاتورة (المبلغ، البرنامج، البائع) ينعكس فورًا
async function viewCommissions(main) {
  const sellers = comSellers(), m = monthStart();
  const all = await commissionLines(sellers, null); if (all === null) return;
  main.innerHTML = `<div class="head"><h1>💰 عمولات المبيعات</h1></div>
    ${sellers.length ? table([
      { t: 'البائع', f: id => `<a href="#/admin/commissions/${id}"><b>${esc(staffName(id))}</b></a>` },
      { t: 'فواتير هذا الشهر', num: true, f: id => all.filter(l => l.seller === id && l.date >= m).length },
      { t: 'عمولة هذا الشهر $', num: true, f: id => money(jSum(all.filter(l => l.seller === id && l.date >= m), 'com_usd')) },
      { t: 'كل الفواتير', num: true, f: id => all.filter(l => l.seller === id).length },
      { t: 'كل العمولات $', num: true, f: id => money(jSum(all.filter(l => l.seller === id), 'com_usd')) },
      { t: '', f: id => `<a class="btn sm" href="#/admin/commissions/${id}">فتح الملف</a>` }
    ], sellers) : '<div class="warn">لم تختر بعد من يأخذ عمولة.</div>'}
    <div class="card" style="margin-top:14px"><h3>قواعد العمولة</h3><form class="f" id="comF">
      <label>عمولة الدبلوم %<input type="number" step="any" name="commission_pct_diploma" value="${esc(comRate('diploma'))}"></label>
      <label>عمولة الدورة %<input type="number" step="any" name="commission_pct_course" value="${esc(comRate('course'))}"></label>
      <label>عمولة الورشة %<input type="number" step="any" name="commission_pct_workshop" value="${esc(comRate('workshop'))}"></label>
      <label>تُحسب من<select name="commission_basis"><option value="sold" ${comBasis() === 'sold' ? 'selected' : ''}>قيمة الفاتورة عند إصدارها</option><option value="paid" ${comBasis() === 'paid' ? 'selected' : ''}>ما يدفعه الطالب فعلًا</option></select></label>
      <div class="full"><b>من يأخذ عمولة؟</b> ${S.staff.filter(p => (p.active && ['sales', 'operations'].includes(p.role)) || sellers.includes(p.id)).map(p => `<label class="chk" style="display:inline-flex;margin-inline-end:12px"><input type="checkbox" class="comS" value="${p.id}" ${sellers.includes(p.id) ? 'checked' : ''}> ${esc(p.full_name)}</label>`).join('')}</div>
      <div><button class="btn primary">حفظ القواعد</button></div></form>
      <p class="muted">البائع هو «البائع» المختار في الفاتورة. لا عمولة على التسجيل المنسحب أو المسترد، ولا على الطلاب القدامى (OLD-).</p></div>`;
  $('#comF').onsubmit = async e => {
    e.preventDefault(); const f = formData(e.target);
    f.commission_sellers = $$('.comS', e.target).filter(c => c.checked).map(c => c.value).join(',');
    const { error } = await sb.from('settings').upsert(Object.entries(f).map(([key, value]) => ({ key, value: String(value) })));
    if (fail(error)) return; Object.assign(S.settings, f); toast('تم حفظ قواعد العمولة'); route();
  };
}
async function viewCommissionFile(main, id) {
  const ls = await commissionLines([id], null); if (ls === null) return;
  ls.sort((a, b) => b.date.localeCompare(a.date));
  const months = [...new Set(ls.map(l => l.date.slice(0, 7) + '-01'))];
  main.innerHTML = `<div class="head"><h1>💰 ملف عمولات ${esc(staffName(id))}</h1><div class="actions"><a class="btn" href="#/admin/commissions">→ كل البائعين</a></div></div>
    ${comSellers().includes(id) ? '' : '<div class="warn">هذا الموظف ليس ضمن من يأخذون عمولة. فعّله من صفحة «عمولات المبيعات».</div>'}
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${ls.length}</div><div class="l">فواتير باعها</div></div>
      <div class="kpi green"><div class="n">${money(jSum(ls, 'com_usd'))}</div><div class="l">مجموع العمولات</div></div>
      <div class="kpi"><div class="n">${money(jSum(ls.filter(l => l.date >= monthStart()), 'com_usd'))}</div><div class="l">عمولة هذا الشهر</div></div></div>
    ${ls.length ? months.map(m => { const ml = ls.filter(l => l.date.slice(0, 7) + '-01' === m); return `<h3>${monthLabel(m)}: ${money(jSum(ml, 'com_usd'))} <span class="muted">(${jodN(jSum(ml, 'com_jod'))})</span></h3>` + table([
      { t: 'التاريخ', f: l => esc(l.date) }, { t: 'الفاتورة', f: l => esc(l.inv) }, { t: 'الطالب', f: l => esc(l.student || '') },
      { t: 'سبب العمولة', f: l => `${kindTxtC[l.kind] || l.kind}: ${esc(progName(l.program_id))}` },
      { t: 'قيمة الفاتورة $', num: true, f: l => money(l.usd) }, { t: 'النسبة', num: true, f: l => l.pct + '%' },
      { t: 'العمولة $', num: true, f: l => `<b>${money(l.com_usd)}</b>` }
    ], ml); }).join('') : '<div class="empty">لا فواتير باسمه بعد.</div>'}`;
}
async function viewPayroll(main) {
  const F = S.payF || (S.payF = { month: monthStart(), tab: 'month' });
  const [{ data: staff, error }, { data: rows }, { data: adv }, { data: accs }, { data: funds }] = await Promise.all([
    sb.from('staff_pay').select('*').order('created_at'),
    sb.from('payroll').select('*').eq('month', F.month),
    sb.from('salary_advances').select('*').order('given_at', { ascending: false }),
    sb.from('money_accounts').select('*').order('created_at'),
    sb.from('funds').select('key,name,action').order('priority')
  ]);
  if (error) { main.innerHTML = `<div class="warn">صفحة الرواتب غير مفعّلة بعد في قاعدة البيانات (ملف supabase/11).<br><small>${esc(error.message)}</small></div>`; return; }
  const sName = id => (staff.find(s => s.id === id) || {}).name || '—';
  const aName = id => ((accs || []).find(a => a.id === id) || {}).name || '—';
  const salFunds = (funds || []).filter(f => f.key.startsWith('sal_') || f.action === 'withdraw');
  const mAdv = (adv || []).filter(a => a.deduct_month === F.month);
  const months = [...new Set([monthStart(), monthStart(addDays(monthStart(), -1)), monthStart(addDays(monthStart(), 32)), F.month])].sort().reverse();
  const pr = rows || [];
  const total = jSum(pr, 'net_jod'), paid = jSum(pr.filter(r => r.paid), 'net_jod');

  main.innerHTML = `<div class="head"><h1>الرواتب والسلف</h1><div class="actions">
      <button class="btn primary" id="genP">↻ إنشاء/تحديث كشف ${monthLabel(F.month)}</button><button class="btn" id="addAdv">+ سلفة</button></div></div>
    <div class="tabs"><button class="btn ${F.tab === 'month' ? 'primary' : ''}" data-tab="month">📄 كشف الشهر</button><button class="btn ${F.tab === 'adv' ? 'primary' : ''}" data-tab="adv">💵 السلف</button><button class="btn ${F.tab === 'staff' ? 'primary' : ''}" data-tab="staff">👤 الموظفون والرواتب الأساسية</button><button class="btn ${F.tab === 'com' ? 'primary' : ''}" data-tab="com">💰 العمولات</button></div>
    <div class="filters"><label>الشهر <select id="pm">${months.map(m => `<option value="${m}" ${m === F.month ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></label></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${jodN(total)}</div><div class="l">صافي رواتب الشهر (${pr.length} موظف)</div></div>
      <div class="kpi green"><div class="n">${jodN(paid)}</div><div class="l">تم دفعه</div></div>
      <div class="kpi ${total - paid > 0 ? 'orange' : 'green'}"><div class="n">${jodN(total - paid)}</div><div class="l">باقي للدفع</div></div>
      <div class="kpi"><div class="n">${jodN(jSum(mAdv, 'amount_jod'))}</div><div class="l">سلف تُخصم هذا الشهر</div></div></div>
    <div id="pBody"></div>`;
  const body = $('#pBody');

  if (F.tab === 'month') {
    body.innerHTML = pr.length ? table([
      { t: 'الموظف', f: r => `<b>${esc(sName(r.staff_id))}</b>` },
      { t: 'الأساسي', num: true, f: r => jodN(r.base_jod) },
      { t: 'عمولة', num: true, f: r => Number(r.commission_jod) ? jodN(r.commission_jod) : '—' },
      { t: 'مكافأة', num: true, f: r => Number(r.bonus_jod) ? jodN(r.bonus_jod) : '—' },
      { t: 'خصم', num: true, f: r => Number(r.deduction_jod) ? jodN(r.deduction_jod) : '—' },
      { t: 'سلف', num: true, f: r => Number(r.advance_jod) ? jodN(r.advance_jod) : '—' },
      { t: 'الصافي', num: true, f: r => `<b>${jodN(r.net_jod)}</b>` },
      { t: 'الحالة', f: r => r.paid ? `<span class="badge b-ok">مدفوع ${esc(r.paid_at || '')}</span><br><span class="muted">${esc(aName(r.account_id))}</span>` : '<span class="badge b-contacted">غير مدفوع</span>' },
      { t: '', f: r => r.paid ? `<button class="btn sm" data-un="${r.id}">إلغاء الدفع</button>` : `<button class="btn sm green" data-pay="${r.id}">دفع</button> <button class="btn sm" data-ed="${r.id}">تعديل</button>` }
    ], pr) : `<div class="empty">لا يوجد كشف لهذا الشهر بعد. اضغط «إنشاء كشف ${monthLabel(F.month)}».</div>`;
    $$('[data-ed]', main).forEach(b => b.onclick = () => {
      const r = pr.find(x => x.id === b.dataset.ed);
      modal('تعديل راتب ' + sName(r.staff_id) + ' — ' + monthLabel(F.month), `
        <label>الراتب الأساسي<input type="number" step="any" name="base_jod" value="${esc(r.base_jod)}"></label>
        <label>العمولة<input type="number" step="any" name="commission_jod" value="${esc(r.commission_jod)}"></label>
        <label>مكافأة<input type="number" step="any" name="bonus_jod" value="${esc(r.bonus_jod)}"></label>
        <label>خصم (غياب...)<input type="number" step="any" name="deduction_jod" value="${esc(r.deduction_jod)}"></label>
        <label>سلف تُخصم<input type="number" step="any" name="advance_jod" value="${esc(r.advance_jod)}"></label>
        <label class="full">ملاحظات<input name="notes" value="${esc(r.notes || '')}"></label>`,
      async f => {
        ['base_jod', 'commission_jod', 'bonus_jod', 'deduction_jod', 'advance_jod'].forEach(k => f[k] = Number(f[k] || 0));
        const { error } = await sb.from('payroll').update(f).eq('id', r.id);
        if (fail(error)) return false; toast('تم الحفظ'); route();
      });
    });
    $$('[data-pay]', main).forEach(b => b.onclick = () => {
      const r = pr.find(x => x.id === b.dataset.pay), s = staff.find(x => x.id === r.staff_id) || {};
      modal('دفع راتب ' + s.name, `
        <p class="full">الصافي: <b>${jodN(r.net_jod)}</b> — يُخصم من صندوق «${esc(((funds || []).find(f => f.key === s.fund_key) || {}).name || s.fund_key)}»</p>
        <label>تاريخ الدفع<input type="date" name="paid_at" value="${esc(today())}"></label>
        <label>دُفع من حساب<select name="account_id">${accOptsJ(accs || [], ((accs || []).find(a => a.kind === 'cash') || {}).id)}</select></label>`,
      async f => {
        const eid = Number(r.net_jod) > 0 ? await payFromFund({ fund_key: s.fund_key, amount_jod: r.net_jod, account_id: f.account_id, category: 'salary', spent_at: f.paid_at, notes: `راتب ${s.name} لشهر ${monthLabel(F.month)}` }) : null;
        if (Number(r.net_jod) > 0 && !eid) return false;
        const { error } = await sb.from('payroll').update({ paid: true, paid_at: f.paid_at, account_id: f.account_id, expense_id: eid }).eq('id', r.id);
        if (fail(error)) return false; toast('سُجّل الدفع'); route();
      }, 'تأكيد الدفع');
    });
    $$('[data-un]', main).forEach(b => b.onclick = async () => {
      const r = pr.find(x => x.id === b.dataset.un);
      if (!confirm('إلغاء دفع هذا الراتب؟ سيُحذف المصروف المرتبط به.')) return;
      if (!(await unpayExpense(r.expense_id))) return;
      const { error } = await sb.from('payroll').update({ paid: false, paid_at: null, account_id: null, expense_id: null }).eq('id', r.id);
      if (!fail(error)) route();
    });
  } else if (F.tab === 'adv') {
    body.innerHTML = table([
      { t: 'التاريخ', f: a => esc(a.given_at) }, { t: 'الموظف', f: a => `<b>${esc(sName(a.staff_id))}</b>` },
      { t: 'المبلغ', num: true, f: a => jodN(a.amount_jod) }, { t: 'تُخصم من راتب', f: a => monthLabel(a.deduct_month) },
      { t: 'من حساب', f: a => esc(aName(a.account_id)) }, { t: 'ملاحظات', f: a => esc(a.notes || '') },
      { t: '', f: a => `<button class="btn sm danger" data-dadv="${a.id}">حذف</button>` }
    ], adv || []);
    $$('[data-dadv]', main).forEach(b => b.onclick = async () => {
      const a = adv.find(x => x.id === b.dataset.dadv);
      if (!confirm('حذف السلفة؟ سيُحذف المصروف المرتبط بها. إذا كانت محسوبة في كشف راتب فعدّل الكشف أيضًا.')) return;
      if (!(await unpayExpense(a.expense_id))) return;
      const { error } = await sb.from('salary_advances').delete().eq('id', a.id);
      if (!fail(error)) route();
    });
  } else if (F.tab === 'com') {
    const sellers = comSellers();
    const lines = await commissionLines(sellers, F.month) || [];
    const kindTxt = kindTxtC;
    body.innerHTML = `<div class="card" style="margin-bottom:12px"><form class="f" id="comF">
        <label>عمولة الدبلوم %<input type="number" step="any" name="commission_pct_diploma" value="${esc(comRate('diploma'))}"></label>
        <label>عمولة الدورة %<input type="number" step="any" name="commission_pct_course" value="${esc(comRate('course'))}"></label>
        <label>عمولة الورشة %<input type="number" step="any" name="commission_pct_workshop" value="${esc(comRate('workshop'))}"></label>
        <label>تُحسب من<select name="commission_basis"><option value="paid" ${comBasis() === 'paid' ? 'selected' : ''}>المبالغ التي دفعها الطالب فعلًا في الشهر</option><option value="sold" ${comBasis() === 'sold' ? 'selected' : ''}>قيمة الفاتورة كاملة في شهر التسجيل</option></select></label>
        <div class="full"><b>من يأخذ عمولة؟</b> ${S.staff.filter(p => p.active && ['sales', 'operations'].includes(p.role) || sellers.includes(p.id)).map(p => `<label class="chk" style="display:inline-flex;margin-inline-end:12px"><input type="checkbox" class="comS" value="${p.id}" ${sellers.includes(p.id) ? 'checked' : ''}> ${esc(p.full_name)}</label>`).join('')}</div>
        <div><button class="btn primary">حفظ القواعد</button></div></form>
        <p class="muted">البائع = «البائع» المختار في الفاتورة. لا عمولة على التسجيلات المنسحبة أو المستردة. المبالغ بالدولار تُحوَّل للدينار بسعر صفحة الحوالات (${jodRate()}).</p></div>
      ${sellers.length ? '' : `<div class="warn">لم تختر بعد من يأخذ عمولة. ضع علامة على أسمائهم في الأعلى ثم احفظ.</div>`}
      ${sellers.map(id => { const ls = lines.filter(l => l.seller === id); return `<h3>${esc(staffName(id))}: ${money(jSum(ls, 'com_usd'))} = ${jodN(jSum(ls, 'com_jod'))}</h3>` + (ls.length ? table([
        { t: 'التاريخ', f: l => esc(l.date) }, { t: comBasis() === 'paid' ? 'سند القبض' : 'الفاتورة', f: l => esc(l.ref) }, { t: 'الطالب', f: l => esc(l.student || '') },
        { t: 'البرنامج', f: l => esc(progName(l.program_id)) + ` <span class="muted">(${kindTxt[l.kind] || l.kind})</span>` },
        { t: 'المبلغ $', num: true, f: l => money(l.usd) }, { t: 'النسبة', num: true, f: l => l.pct + '%' }, { t: 'العمولة $', num: true, f: l => money(l.com_usd) }, { t: 'بالدينار', num: true, f: l => jodN(l.com_jod) }
      ], ls) : '<div class="empty">لا مبيعات له في هذا الشهر.</div>'); }).join('')}
      <p class="muted">تُنقل العمولة إلى كشف الراتب عند الضغط على «↻ إنشاء/تحديث كشف ${monthLabel(F.month)}»، لكل موظف في تبويب «👤 الموظفون» ربطته بحسابه في النظام. إن كان راتبهما ضمن بند واحد مثل «رواتب فريق المبيعات» فأضف عمولتهما يدويًا من «تعديل».</p>`;
    $('#comF').onsubmit = async e => {
      e.preventDefault(); const f = formData(e.target);
      f.commission_sellers = $$('.comS', e.target).filter(c => c.checked).map(c => c.value).join(',');
      const { error } = await sb.from('settings').upsert(Object.entries(f).map(([key, value]) => ({ key, value: String(value) })));
      if (fail(error)) return; Object.assign(S.settings, f); toast('تم حفظ قواعد العمولة'); route();
    };
  } else {
    body.innerHTML = `<div class="actions" style="margin-bottom:8px"><button class="btn primary" id="addSt">+ موظف</button></div>` + table([
      { t: 'الاسم', f: s => `<b>${esc(s.name)}</b>${s.active ? '' : ' <span class="badge b-bad">متوقف</span>'}${s.notes ? `<br><span class="muted">${esc(s.notes)}</span>` : ''}` },
      { t: 'الراتب الأساسي', num: true, f: s => jodN(s.base_jod) },
      { t: 'حسابه في النظام', f: s => s.profile_id ? esc(staffName(s.profile_id)) + (comSellers().includes(s.profile_id) ? ' 💰' : '') : '—' },
      { t: 'يُصرف من صندوق', f: s => esc(((funds || []).find(f => f.key === s.fund_key) || {}).name || s.fund_key) },
      { t: '', f: s => `<button class="btn sm" data-est="${s.id}">تعديل</button>` }
    ], staff) + `<p class="muted">مجموع رواتب الموظفين في كل صندوق يجب أن يساوي مبلغ الصندوق في «الصناديق ← قواعد التقسيم».</p>`;
    const stForm = (s = {}) => modal(s.id ? 'تعديل ' + s.name : 'موظف جديد', `
      <label class="full">الاسم *<input name="name" required value="${esc(s.name || '')}"></label>
      <label>الراتب الأساسي (دينار)<input type="number" step="any" name="base_jod" value="${esc(s.base_jod ?? 0)}"></label>
      <label>يُصرف من صندوق<select name="fund_key">${salFunds.map(f => `<option value="${f.key}" ${f.key === (s.fund_key || 'sal_staff') ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" name="active" ${s.active !== false ? 'checked' : ''}> فعّال</label>
      <label>حسابه في النظام (البائع في الفواتير)<select name="profile_id">${staffOpts(s.profile_id || '', '— بلا حساب —')}</select></label>
      <label class="full">ملاحظات<input name="notes" value="${esc(s.notes || '')}"></label>`,
    async f => {
      f.base_jod = Number(f.base_jod || 0); f.profile_id = f.profile_id || null;
      const { error } = s.id ? await sb.from('staff_pay').update(f).eq('id', s.id) : await sb.from('staff_pay').insert(f);
      if (fail(error)) return false; toast('تم الحفظ'); route();
    });
    $('#addSt').onclick = () => stForm();
    $$('[data-est]', main).forEach(b => b.onclick = () => stForm(staff.find(s => s.id === b.dataset.est)));
  }

  $('#pm').onchange = e => { F.month = e.target.value; route(); };
  $$('[data-tab]', main).forEach(b => b.onclick = () => { F.tab = b.dataset.tab; route(); });
  $('#genP').onclick = async () => {
    const ins = [];
    const lines = await commissionLines(comSellers(), F.month);
    if (lines === null) return;
    for (const s of staff.filter(s => s.active)) {
      const advSum = jSum(mAdv.filter(a => a.staff_id === s.id), 'amount_jod');
      const ex = pr.find(r => r.staff_id === s.id);
      const com = s.profile_id && comSellers().includes(s.profile_id) ? Math.round(jSum(lines.filter(l => l.seller === s.profile_id), 'com_jod') * 100) / 100 : null;
      const upd = { base_jod: s.base_jod, advance_jod: advSum }; if (com !== null) upd.commission_jod = com;
      if (!ex) ins.push({ month: F.month, staff_id: s.id, ...upd });
      else if (!ex.paid) await sb.from('payroll').update(upd).eq('id', ex.id);
    }
    if (ins.length) { const { error } = await sb.from('payroll').insert(ins); if (fail(error)) return; }
    toast('تم تجهيز كشف ' + monthLabel(F.month)); route();
  };
  $('#addAdv').onclick = () => modal('سلفة لموظف', `
    <label>الموظف *<select name="staff_id" required>${staff.filter(s => s.active).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
    <label>المبلغ (دينار) *<input type="number" step="any" min="0.01" name="amount_jod" required></label>
    <label>تاريخ السلفة<input type="date" name="given_at" value="${esc(today())}"></label>
    <label>تُخصم من راتب شهر<input type="month" name="deduct_month" value="${esc(F.month.slice(0, 7))}"></label>
    <label>من حساب<select name="account_id">${accOptsJ(accs || [], ((accs || []).find(a => a.kind === 'cash') || {}).id)}</select></label>
    <label class="full">ملاحظات<input name="notes"></label>`,
  async f => {
    const s = staff.find(x => x.id === f.staff_id);
    f.amount_jod = Number(f.amount_jod); f.deduct_month = (f.deduct_month || F.month.slice(0, 7)) + '-01';
    const eid = await payFromFund({ fund_key: s.fund_key, amount_jod: f.amount_jod, account_id: f.account_id, category: 'salary', spent_at: f.given_at, notes: `سلفة ${s.name} (تُخصم من ${f.deduct_month.slice(0, 7)})` });
    if (!eid) return false;
    const { error } = await sb.from('salary_advances').insert({ ...f, expense_id: eid });
    if (fail(error)) { await unpayExpense(eid); return false; }
    const row = pr.find(r => r.staff_id === s.id);
    if (f.deduct_month === F.month && row && !row.paid) await sb.from('payroll').update({ advance_jod: Number(row.advance_jod) + f.amount_jod }).eq('id', row.id);
    toast('سُجّلت السلفة'); route();
  }, 'تسجيل السلفة');
}

/* --------- مستحقات المدربين --------- */
async function viewTrainerDues(main) {
  const F = S.trF2 || (S.trF2 = { show: 'open' });
  const [{ data: cs, error }, { data: accs }, { data: al }, { data: ex }, { data: pays, error: payErr }] = await Promise.all([
    sb.from('cohorts').select('*').not('trainer_name', 'is', null).neq('status', 'cancelled').order('start_date', { ascending: false }),
    sb.from('money_accounts').select('*').order('created_at'),
    sb.from('fund_allocations').select('amount_usd').eq('fund_key', 'trainers'),
    sb.from('expenses').select('amount').eq('fund_key', 'trainers'),
    sb.from('cohort_trainer_pay').select('*')
  ]);
  if (error || payErr) { main.innerHTML = `<div class="warn">${esc((error || payErr).message)}</div>`; return; }
  const t0 = today();
  // سطر لكل مدرب: الدورة العادية سطر واحد، والدورة بأكثر من مدرب سطر لكل مدرب حسب محاضراته
  const items = [];
  (cs || []).forEach(c => {
    if (!hasPlan(c)) {
      items.push({ c, name: c.trainer_name, days: Number(c.training_days) || 0, rate: Number(c.trainer_day_rate) || 0, start: c.start_date, end: c.end_date,
        paid: c.trainer_paid, paid_at: c.trainer_paid_at, paid_jod: c.trainer_paid_jod, expense_id: c.trainer_expense_id });
      return;
    }
    const ss = planSessions(c);
    c.trainer_plan.trainers.forEach(t => {
      const p = (pays || []).find(x => x.cohort_id === c.id && x.trainer_id === t.id) || {};
      const mine = ss.filter(x => x.t.id === t.id);
      items.push({ c, tid: t.id, name: t.name, days: planCount(c.trainer_plan, t.id), rate: Number(p.day_rate) || 0, start: (mine[0] || {}).d, end: (mine[mine.length - 1] || {}).d,
        paid: !!p.paid, paid_at: p.paid_at, paid_jod: p.paid_jod, expense_id: p.expense_id });
    });
  });
  // مدرب دُفع أجره ثم أُزيل من توزيع الدورة: يبقى سجل دفعه ظاهرًا
  (pays || []).filter(p => p.paid).forEach(p => {
    const c = (cs || []).find(x => x.id === p.cohort_id);
    if (!c || (hasPlan(c) && c.trainer_plan.trainers.some(t => t.id === p.trainer_id))) return;
    items.push({ c, tid: p.trainer_id, name: p.trainer_name, days: 0, rate: Number(p.day_rate) || 0, removed: true, paid: true, paid_at: p.paid_at, paid_jod: p.paid_jod, expense_id: p.expense_id });
  });
  const due = x => x.end ? addDays(x.end, 7) : null;
  const owed = x => jod(x.rate * x.days);
  const st = x => x.paid ? ['b-ok', 'مدفوع'] : !x.end ? ['b-new', 'لا يوجد تاريخ نهاية'] : due(x) < t0 ? ['b-bad', 'متأخر'] : due(x) <= addDays(t0, 7) ? ['b-orange', 'مستحق هذا الأسبوع'] : ['b-contacted', 'قادم'];
  const list = items.filter(x => F.show === 'all' || !x.paid);
  const unpaid = items.filter(x => !x.paid);
  const late = unpaid.filter(x => x.end && due(x) < t0), week = unpaid.filter(x => x.end && due(x) >= t0 && due(x) <= addDays(t0, 7));
  const noRate = unpaid.filter(x => x.tid && !x.rate);
  const fundBal = jod(jSum(al || [], 'amount_usd') - jSum(ex || [], 'amount'));
  const sumOwed = arr => arr.reduce((s, x) => s + owed(x), 0);
  main.innerHTML = `<div class="head"><h1>مستحقات المدربين</h1></div>
    <p class="muted">المستحق = عدد الأيام × أجر اليوم (من صفحة الدفعة). موعد الدفع = نهاية الدورة + 7 أيام. الدفع يُخصم من صندوق «أجور المدربين».<br>في الدورة التي فيها أكثر من مدرب: لكل مدرب سطر، والمستحق = عدد محاضراته × أجر المحاضرة، وموعد دفعه = آخر محاضرة له + 7 أيام.</p>
    ${noRate.length ? `<div class="warn">اكتب أجر المحاضرة لـ: ${noRate.map(x => esc(x.name)).join('، ')} (زر «تعديل»).</div>` : ''}
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi ${late.length ? 'red' : ''}"><div class="n">${jodN(sumOwed(late))}</div><div class="l">متأخر (${late.length} دورة)</div></div>
      <div class="kpi ${week.length ? 'orange' : ''}"><div class="n">${jodN(sumOwed(week))}</div><div class="l">مستحق خلال 7 أيام (${week.length})</div></div>
      <div class="kpi"><div class="n">${jodN(sumOwed(unpaid))}</div><div class="l">كل غير المدفوع (${unpaid.length})</div></div>
      <div class="kpi ${fundBal < sumOwed(unpaid) ? 'orange' : 'green'}"><div class="n">${jodN(fundBal)}</div><div class="l">رصيد صندوق المدربين</div></div></div>
    <div class="filters"><label>عرض <select id="tShow"><option value="open" ${F.show === 'open' ? 'selected' : ''}>غير المدفوع</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>الكل</option></select></label></div>` +
    table([
      { t: 'الدورة', f: x => `<a href="#/cohort/${x.c.id}"><b>${esc(progName(x.c.program_id))}</b></a><br><span class="muted">${esc(x.c.title || '')}</span>` },
      { t: 'المدرب', f: x => `<b>${esc(x.name)}</b>${x.removed ? '<br><span class="muted">أُزيل من توزيع الدورة</span>' : ''}` },
      { t: 'الأيام × الأجر', num: true, f: x => x.removed ? '—' : `${x.days} × ${money(x.rate)}` },
      { t: 'المستحق', num: true, f: x => `<b>${jodN(x.paid ? x.paid_jod : owed(x))}</b>` },
      { t: 'البداية / النهاية', f: x => `${esc(x.start || '—')}<br>${esc(x.end || '—')}` },
      { t: 'موعد الدفع', f: x => x.paid ? esc(x.paid_at || '') : esc(due(x) || '—') },
      { t: 'الحالة', f: x => `<span class="badge ${st(x)[0]}">${st(x)[1]}</span>` },
      { t: '', f: x => { const i = items.indexOf(x); return x.paid ? `<button class="btn sm" data-tun="${i}">إلغاء الدفع</button>` : `<button class="btn sm green" data-tpay="${i}">دفع</button> <button class="btn sm" data-ted="${i}">تعديل</button>`; } }
    ], list);
  const payRow = (x, v) => sb.from('cohort_trainer_pay').upsert({ cohort_id: x.c.id, trainer_id: x.tid, trainer_name: x.name, ...v }, { onConflict: 'cohort_id,trainer_id' });
  $('#tShow').onchange = e => { F.show = e.target.value; route(); };
  $$('[data-ted]', main).forEach(b => b.onclick = () => {
    const x = items[b.dataset.ted], c = x.c;
    if (x.tid) {
      modal(`أجر المدرب ${x.name} — ${progName(c.program_id)}`, `
        <label>أجر المحاضرة / اليوم التدريبي ($)<input type="number" step="any" min="0" name="day_rate" value="${esc(x.rate || '')}"></label>
        <p class="muted full">عدد محاضراته ${x.days}. لتغيير الاسم أو اليوم أو عدد المحاضرات افتح «تعديل» في جدول الدورات الشهري.</p>`,
      async f => {
        const { error } = await payRow(x, { day_rate: f.day_rate === null ? null : Number(f.day_rate) });
        if (fail(error)) return false; toast('تم الحفظ'); route();
      });
      return;
    }
    modal('بيانات المدرب — ' + progName(c.program_id), `
      <label>المدرب<input name="trainer_name" value="${esc(c.trainer_name || '')}"></label>
      <label>أجر اليوم ($)<input type="number" step="any" name="trainer_day_rate" value="${esc(c.trainer_day_rate || '')}"></label>
      <label>عدد الأيام التدريبية<input type="number" name="training_days" value="${esc(c.training_days || '')}"></label>
      <label>تاريخ نهاية الدورة<input type="date" name="end_date" value="${esc(c.end_date || '')}"></label>`,
    async f => {
      f.trainer_day_rate = f.trainer_day_rate === null ? null : Number(f.trainer_day_rate); f.training_days = f.training_days === null ? null : Number(f.training_days);
      const { error } = await sb.from('cohorts').update(f).eq('id', c.id);
      if (fail(error)) return false; toast('تم الحفظ'); route();
    });
  });
  $$('[data-tpay]', main).forEach(b => b.onclick = () => {
    const x = items[b.dataset.tpay], c = x.c;
    modal('دفع أجر المدرب ' + x.name, `
      <label>المبلغ (دينار) *<input type="number" step="any" min="0.01" name="amount" required value="${esc(owed(x) || '')}"></label>
      <label>تاريخ الدفع<input type="date" name="paid_at" value="${esc(today())}"></label>
      <label>دُفع من حساب<select name="account_id">${accOptsJ(accs || [])}</select></label>
      <p class="muted full">المحسوب: ${x.days} ${x.tid ? 'محاضرة' : 'يوم'} × ${money(x.rate)} = ${money(x.rate * x.days)} ≈ ${jodN(owed(x))}</p>`,
    async f => {
      const amt = Number(f.amount);
      const eid = await payFromFund({ fund_key: 'trainers', amount_jod: amt, account_id: f.account_id, category: 'trainer', cohort_id: c.id, program_id: c.program_id, spent_at: f.paid_at, notes: `أجر المدرب ${x.name} — ${progName(c.program_id)} ${c.title || ''}` });
      if (!eid) return false;
      const { error } = x.tid ? await payRow(x, { paid: true, paid_at: f.paid_at, paid_jod: amt, expense_id: eid })
        : await sb.from('cohorts').update({ trainer_paid: true, trainer_paid_at: f.paid_at, trainer_paid_jod: amt, trainer_expense_id: eid }).eq('id', c.id);
      if (fail(error)) { await unpayExpense(eid); return false; }
      toast('سُجّل دفع أجر المدرب'); route();
    }, 'تأكيد الدفع');
  });
  $$('[data-tun]', main).forEach(b => b.onclick = async () => {
    const x = items[b.dataset.tun], c = x.c;
    if (!confirm('إلغاء دفع أجر المدرب؟ سيُحذف المصروف المرتبط.')) return;
    if (!(await unpayExpense(x.expense_id))) return;
    const { error } = x.tid ? await payRow(x, { paid: false, paid_at: null, paid_jod: null, expense_id: null })
      : await sb.from('cohorts').update({ trainer_paid: false, trainer_paid_at: null, trainer_paid_jod: null, trainer_expense_id: null }).eq('id', c.id);
    if (!fail(error)) route();
  });
}

/* ---------------------------------------------------------------------
   4) الدفعات (الشُّعب) وقوائم الانتظار
   --------------------------------------------------------------------- */
/* أكثر من مدرب في الدورة: trainer_plan = { mode, trainers: [{ id, name, day }], order: [رقم مدرب كل أسبوع] }
   التواريخ تُحسب من تاريخ البدء: محاضرة واحدة كل أسبوع، في يوم مدرب ذلك الأسبوع */
const hasPlan = c => !!(c.trainer_plan && (c.trainer_plan.trainers || []).length && (c.trainer_plan.order || []).length);
const planCount = (p, id) => p.order.filter(x => x === id).length;
const planDays = p => [...new Set(p.trainers.map(t => t.day))].sort((a, b) => a - b);
const planDaysTxt = c => c.trainer_plan.trainers.map(t => `${WDAYS[t.day]} (${t.name})`).join('، ');
function planSessions(c) {
  if (!hasPlan(c) || !c.start_date) return [];
  const p = c.trainer_plan, days = planDays(p), by = Object.fromEntries(p.trainers.map(t => [t.id, t]));
  // بداية الأسبوع هي اليوم الذي يجعل أيام المدربين متقاربة (الجمعة ثم السبت)، حتى لا تجتمع محاضرتان في نهاية أسبوع واحدة
  const span = s => Math.max(...days.map(d => (d - s + 7) % 7));
  const w0 = days.reduce((m, d) => span(d) < span(m) ? d : m);
  const off = t => (t.day - w0 + 7) % 7;
  let w = addDays(c.start_date, -((new Date(c.start_date + 'T12:00:00').getDay() - w0 + 7) % 7));
  if (addDays(w, off(by[p.order[0]])) < c.start_date) w = addDays(w, 7);
  return p.order.map((id, i) => ({ d: addDays(w, i * 7 + off(by[id])), t: by[id] }));
}
function trainerPlanEditor(box, plan, startDate, changed) {
  const newId = () => 't' + Math.random().toString(36).slice(2, 9);
  let mode = (plan || {}).mode || 'seq';
  let T = plan ? plan.trainers.map(t => ({ ...t, n: planCount(plan, t.id) })) : [];
  let order = plan ? [...plan.order] : [];
  const value = () => ({ mode, trainers: T.map(({ id, name, day }) => ({ id, name: name.trim(), day })), order: [...order] });
  const deal = () => {
    order = [];
    if (mode === 'seq') T.forEach(t => { for (let i = 0; i < t.n; i++) order.push(t.id); });
    else for (let i = 0; T.some(t => t.n > i); i++) T.forEach(t => { if (t.n > i) order.push(t.id); });
  };
  const weeks = () => {
    const ss = planSessions({ start_date: startDate(), trainer_plan: value() });
    $('.tpw', box).innerHTML = !order.length ? '<div class="muted">اكتب عدد محاضرات كل مدرب، فتظهر هنا كل محاضرة وتاريخها.</div>' : `<div class="table-wrap" style="max-height:320px;overflow:auto"><table>
      <thead><tr><th>الأسبوع</th><th>التاريخ</th><th>اليوم</th><th>المدرب</th></tr></thead><tbody>${order.map((id, i) => `<tr><td class="num">${i + 1}</td><td style="white-space:nowrap">${esc((ss[i] || {}).d || '—')}</td>
      <td>${esc(WDAYS[T.find(t => t.id === id).day])}</td><td><select data-w="${i}" style="min-width:90px">${T.map(t => `<option value="${t.id}" ${t.id === id ? 'selected' : ''}>${esc(t.name || 'بلا اسم')}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>`;
    $$('[data-w]', box).forEach(s => s.onchange = () => {
      order[Number(s.dataset.w)] = s.value;
      T.forEach((t, i) => { t.n = order.filter(x => x === t.id).length; $(`[data-n="${i}"]`, box).value = t.n; });
      weeks(); changed();
    });
  };
  const draw = () => {
    box.innerHTML = `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px">
      ${T.map((t, i) => `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px">
        <label style="flex:1;min-width:150px">المدرب ${i + 1}<input data-name="${i}" value="${esc(t.name)}"></label>
        <label>يومه<select data-day="${i}">${[6, 0, 1, 2, 3, 4, 5].map(d => `<option value="${d}" ${d === t.day ? 'selected' : ''}>${WDAYS[d]}</option>`).join('')}</select></label>
        <label style="width:120px">عدد محاضراته<input type="number" min="0" max="200" step="1" data-n="${i}" value="${t.n || ''}"></label>
        ${T.length > 2 ? `<button type="button" class="btn sm danger" data-rm="${i}">حذف</button>` : ''}</div>`).join('')}
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px"><button type="button" class="btn sm" data-addt>➕ مدرب آخر</button>
        <label>ترتيب المحاضرات<select data-mode><option value="seq" ${mode === 'seq' ? 'selected' : ''}>يكمل الأول ثم يبدأ الثاني</option><option value="alt" ${mode === 'alt' ? 'selected' : ''}>بالتناوب أسبوعًا بأسبوع</option></select></label></div>
      <div class="muted" style="margin-bottom:8px">يمكنك تغيير مدرب أي أسبوع من الجدول، فينتقل تاريخه إلى يوم ذلك المدرب. تغيير العدد أو الترتيب يعيد التوزيع من البداية.${isAdmin() ? ' أجر كل مدرب يُكتب في صفحة «مستحقات المدربين».' : ''}</div>
      <div class="tpw"></div></div>`;
    $$('[data-name]', box).forEach(e => e.oninput = () => { T[e.dataset.name].name = e.value; weeks(); });
    $$('[data-day]', box).forEach(e => e.onchange = () => { T[e.dataset.day].day = Number(e.value); weeks(); changed(); });
    $$('[data-n]', box).forEach(e => e.oninput = () => { T[e.dataset.n].n = Math.min(200, Math.max(0, Math.floor(Number(e.value) || 0))); deal(); weeks(); changed(); });
    $$('[data-rm]', box).forEach(e => e.onclick = () => { T.splice(Number(e.dataset.rm), 1); deal(); draw(); changed(); });
    $('[data-addt]', box).onclick = () => { T.push({ id: newId(), name: '', day: 6, n: 0 }); draw(); };
    $('[data-mode]', box).onchange = e => { mode = e.target.value; deal(); weeks(); changed(); };
    weeks();
  };
  const seed = one => {
    if (T.length) return;
    const day = one.day === undefined ? 6 : one.day;
    T = [{ id: newId(), name: one.name, day, n: one.n }, { id: newId(), name: '', day: day === 5 ? 6 : 5, n: 0 }];
    deal(); draw();
  };
  if (T.length) draw();
  return { value, seed, weeks: () => { if (T.length) weeks(); } };
}
// سعر الدورة في الجدول بالدولار الأمريكي: قبل الخصم وبعده
const hasVal = v => v !== null && v !== undefined && v !== '';
const priceFields = c => `<label>السعر قبل الخصم (دولار أمريكي $)<input type="number" step="any" min="0" name="price_before_usd" value="${esc(c.price_before_usd)}"></label>
    <label>السعر بعد الخصم (دولار أمريكي $)<input type="number" step="any" min="0" name="price_after_usd" value="${esc(c.price_after_usd)}" placeholder="اتركه فارغًا إذا لا يوجد خصم"></label>`;
function readPrices(f) {
  ['price_before_usd', 'price_after_usd'].forEach(k => { f[k] = hasVal(f[k]) ? Math.round(Number(f[k]) * 100) / 100 : null; });
  const bad = f.price_after_usd !== null && f.price_before_usd === null ? 'اكتب السعر قبل الخصم أيضًا'
    : f.price_after_usd !== null && f.price_after_usd > f.price_before_usd ? 'السعر بعد الخصم أكبر من السعر قبل الخصم' : '';
  if (bad) toast(bad, true);
  return !bad;
}
const discPct = c => hasVal(c.price_after_usd) && Number(c.price_before_usd) > Number(c.price_after_usd) ? Math.round((1 - c.price_after_usd / c.price_before_usd) * 100) : 0;
const priceAfterHtml = c => hasVal(c.price_after_usd) ? `<b>${money(c.price_after_usd)}</b>${discPct(c) ? ` <span class="badge b-ok" dir="rtl">خصم ${discPct(c)}%</span>` : ''}` : '<span class="muted">—</span>';
function priceForm(c) {
  modal(`سعر ${progName(c.program_id)}${c.title ? ` (${c.title})` : ''}`, priceFields(c), async f => {
    if (!readPrices(f)) return false;
    const { error } = await sb.from('cohorts').update({ price_before_usd: f.price_before_usd, price_after_usd: f.price_after_usd }).eq('id', c.id);
    if (fail(error)) return false;
    toast('تم حفظ السعر'); route();
  });
}
function cohortForm(c = {}) {
  const dw = c.days_of_week || [];
  const form = modal(c.id ? 'تعديل الدفعة' : 'دفعة جديدة', `
    <label class="full">البرنامج *<select name="program_id" required>${programOpts(c.program_id)}</select></label>
    <label>اسم الدفعة<input name="title" placeholder="مثال: دفعة فبراير 2027" value="${esc(c.title)}"></label>
    <label>تاريخ البدء<input type="date" name="start_date" value="${esc(c.start_date)}"></label>
    <label class="full">مدربو الدورة<select id="tpMulti"><option value="">مدرب واحد</option><option value="1" ${hasPlan(c) ? 'selected' : ''}>أكثر من مدرب، لكل مدرب يومه</option></select></label>
    <div class="full" id="tpBox"></div>
    <div class="full" data-one><div style="margin-bottom:4px">أيام الدوام</div>${[6, 0, 1, 2, 3, 4, 5].map(d => `<label class="chk" style="display:inline-flex;margin-left:12px"><input type="checkbox" name="day_${d}" ${dw.includes(d) ? 'checked' : ''}> ${WDAYS[d]}</label>`).join('')}</div>
    <label>من الساعة${timeSel('time_from', c.time_from || '')}</label>
    <label>إلى الساعة${timeSel('time_to', c.time_to || '')}</label>
    <label data-one>عدد الجلسات (المحاضرات)<input type="number" min="1" name="sessions_count" value="${esc(c.sessions_count)}"></label>
    <label>الساعات التدريبية (كما في الكتيب)<input type="number" step="any" name="total_hours" value="${esc(c.total_hours)}" placeholder="مثال: 24"></label>
    <div class="full muted" style="margin:0">الساعة التدريبية = 45 دقيقة. يوم تدريبي مدته 3 ساعات فعلية = 4 ساعات تدريبية. اكتب الساعات التدريبية من الكتيب فيُحسب عدد الجلسات وحده، أو اكتب عدد الجلسات فتُحسب الساعات التدريبية.</div>
    <div class="full ok-box" id="schCalc" style="margin:0">اختر تاريخ البدء والأيام ووقت الجلسة، ثم اكتب الساعات التدريبية أو عدد الجلسات.</div>
    <label>المواعيد (نص إضافي)<input name="schedule_text" placeholder="مثال: بتوقيت الأردن" value="${esc(c.schedule_text)}"></label>
    <label data-one>المدرب<input name="trainer_name" value="${esc(c.trainer_name)}"></label>
    <label data-one>أجر اليوم التدريبي ($)<input type="number" step="any" name="trainer_day_rate" value="${esc(c.trainer_day_rate)}"></label>
    <label data-one>عدد الأيام التدريبية<input type="number" name="training_days" value="${esc(c.training_days)}"></label>
    <label>تاريخ الانتهاء<input type="date" name="end_date" value="${esc(c.end_date)}"></label>
    ${priceFields(c)}
    <label>الحد الأدنى للطلاب<input type="number" name="min_students" value="${esc(c.min_students || 5)}"></label>
    <label>العدد المستهدف<input type="number" name="target_students" value="${esc(c.target_students || 10)}"></label>
    <label>الحالة<select name="status">${opts(L.cohort, c.status || 'collecting')}</select></label>
    <label>رابط جروب الواتساب<input name="whatsapp_group" dir="ltr" value="${esc(c.whatsapp_group)}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(c.notes)}</textarea></label>`,
  async f => {
    if (!readPrices(f)) return false;
    f.days_of_week = [0, 1, 2, 3, 4, 5, 6].filter(d => f['day_' + d]);
    [0, 1, 2, 3, 4, 5, 6].forEach(d => delete f['day_' + d]);
    if (!f.days_of_week.length) f.days_of_week = null;
    ['trainer_day_rate', 'training_days', 'min_students', 'target_students', 'sessions_count', 'total_hours'].forEach(k => { if (f[k] !== null && f[k] !== undefined) f[k] = Number(f[k]); });
    if (multi()) {
      const p = tp.value();
      const bad = p.trainers.length < 2 ? 'أضف مدربين على الأقل، أو اختر «مدرب واحد»' : p.trainers.some(t => !t.name) ? 'اكتب اسم كل مدرب'
        : p.trainers.some(t => !planCount(p, t.id)) ? 'يوجد مدرب بلا محاضرات. اكتب عدد محاضراته أو احذفه' : c.trainer_paid ? 'أجر مدرب هذه الدورة مدفوع. ألغِ الدفع أولًا من «مستحقات المدربين» ثم وزّع المحاضرات' : '';
      if (bad) { toast(bad, true); return false; }
      f.trainer_plan = p; f.trainer_name = p.trainers.map(t => t.name).join('، ');
      f.days_of_week = planDays(p); f.sessions_count = p.order.length;
      delete f.trainer_day_rate; delete f.training_days;
    } else if (hasPlan(c)) f.trainer_plan = null;
    const q = c.id ? sb.from('cohorts').update(f).eq('id', c.id) : sb.from('cohorts').insert(f).select('id').single();
    const { data, error } = await q;
    if (fail(error)) return false;
    toast('تم الحفظ');
    c.id || location.hash === '#/schedule' ? route() : (location.hash = '#/cohort/' + data.id);
  });
  const val = n => $(`[name=${n}]`, form).value;
  const multi = () => $('#tpMulti', form).value === '1';
  const recalc = (keepHours) => {
    const plan = multi() ? tp.value() : null;
    const days = plan ? planDays(plan) : [0, 1, 2, 3, 4, 5, 6].filter(d => $(`[name=day_${d}]`, form).checked);
    if (plan) $('[name=sessions_count]', form).value = plan.order.length || '';
    const x = { trainer_plan: plan, start_date: val('start_date'), days_of_week: days, sessions_count: Number(val('sessions_count')) || 0, time_from: val('time_from'), time_to: val('time_to') };
    const hp = sessHours(x);
    const box = $('#schCalc', form);
    if (!x.start_date || !days.length || !x.sessions_count) { box.textContent = 'اختر تاريخ البدء والأيام ووقت الجلسة، ثم اكتب الساعات التدريبية أو عدد الجلسات.'; return; }
    const ds = cohortSessions(x);
    const end = ds[ds.length - 1];
    $('[name=end_date]', form).value = end;
    const real = Math.round(hp * x.sessions_count * 10) / 10, th = trainHrs(real);
    if (hp && keepHours !== true) $('[name=total_hours]', form).value = th;
    const want = Number(val('total_hours')) || 0;
    box.innerHTML = `${x.sessions_count} جلسة (${days.map(d => WDAYS[d]).join('، ')})${hp ? ` × ${hp} ساعة فعلية = ${real} ساعة فعلية = <b>${th} ساعة تدريبية</b>` : ''}. أول جلسة ${esc(ds[0])}، وآخر جلسة <b>${esc(end)}</b>.${plan && ds[0] !== x.start_date ? `<br><span class="badge b-orange">تاريخ البدء ${esc(x.start_date)} ليس يوم المدرب الأول، فأول محاضرة ${esc(ds[0])}</span>` : ''}${hp && want && Math.abs(want - th) > 0.05 ? `<br><span class="badge b-orange">الكتيب ${want} ساعة تدريبية، والجلسات تعطي ${th}</span>` : ''}`;
  };
  // كتابة الساعات التدريبية من الكتيب تحسب عدد الجلسات
  $('[name=total_hours]', form).addEventListener('input', () => {
    const want = Number(val('total_hours')) || 0;
    const hp = sessHours({ time_from: val('time_from'), time_to: val('time_to') });
    if (multi()) { recalc(true); return; }
    if (want && hp) { $('[name=sessions_count]', form).value = Math.ceil(want * 0.75 / hp - 1e-9); recalc(true); }
  });
  ['start_date', 'sessions_count', 'time_from', 'time_to', ...[0, 1, 2, 3, 4, 5, 6].map(d => 'day_' + d)].forEach(n => $(`[name=${n}]`, form).addEventListener('change', () => recalc()));
  $('[name=sessions_count]', form).addEventListener('input', () => recalc());
  // أكثر من مدرب
  const tp = trainerPlanEditor($('#tpBox', form), hasPlan(c) ? c.trainer_plan : null, () => val('start_date'), () => recalc());
  const showMode = () => { $$('[data-one]', form).forEach(e => { e.style.display = multi() ? 'none' : ''; }); $('#tpBox', form).style.display = multi() ? '' : 'none'; };
  $('#tpMulti', form).onchange = () => {
    if (multi()) tp.seed({ name: val('trainer_name'), day: [6, 0, 1, 2, 3, 4, 5].find(d => $(`[name=day_${d}]`, form).checked), n: Number(val('sessions_count')) || 0 });
    else {
      const t = tp.value().trainers[0];
      if (t) { $('[name=trainer_name]', form).value = t.name; [0, 1, 2, 3, 4, 5, 6].forEach(d => { $(`[name=day_${d}]`, form).checked = d === t.day; }); }
    }
    showMode(); recalc(true);
  };
  $('[name=start_date]', form).addEventListener('change', () => tp.weeks());
  showMode();
  if (c.id && dw.length && c.sessions_count) recalc(true);
  progPicker(form);
  bindTimeSel(form);
  return form;
}

/* ---------------------------------------------------------------------
   جدول الدورات الشهري: الأيام والساعات وتاريخ البدء والانتهاء
   --------------------------------------------------------------------- */
const WDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
// الساعة التدريبية في أوسيا = 45 دقيقة: الساعات التدريبية = الساعات الفعلية ÷ 0.75
const trainHrs = real => Math.round(real / 0.75 * 10) / 10;
const sessHours = c => {
  if (!c.time_from || !c.time_to) return 0;
  const [h1, m1] = c.time_from.split(':').map(Number), [h2, m2] = c.time_to.split(':').map(Number);
  let d = (h2 * 60 + m2) - (h1 * 60 + m1); if (d <= 0) d += 1440;
  return Math.round(d / 6) / 10;
};
// تواريخ الجلسات: من تاريخ البدء على أيام الدوام حتى يكتمل عدد الجلسات (أو حتى تاريخ الانتهاء)
function cohortSessions(c) {
  if (hasPlan(c)) return c.start_date ? planSessions(c).map(x => x.d) : [];
  const days = c.days_of_week || [];
  if (!c.start_date || !days.length) return c.start_date ? [c.start_date] : [];
  const out = []; let d = c.start_date;
  for (let i = 0; i < 800 && out.length < 400; i++, d = addDays(d, 1)) {
    if (c.sessions_count && out.length >= c.sessions_count) break;
    if (!c.sessions_count && c.end_date && d > c.end_date) break;
    if (!c.sessions_count && !c.end_date && out.length >= 1) break;
    if (days.includes(new Date(d + 'T12:00:00').getDay())) out.push(d);
  }
  return out;
}
async function viewSchedule(main) {
  const ym = S.schedYm || (S.schedYm = today().slice(0, 7));
  const m1 = ym + '-01';
  const nextM = addDays(addDays(m1, 31).slice(0, 8) + '01', 0);
  const mEnd = addDays(nextM, -1);
  const [{ data: cs, error }, { data: stats }] = await Promise.all([
    sb.from('cohorts').select('*').neq('status', 'cancelled').lte('start_date', mEnd).order('start_date'),
    sb.from('cohort_stats').select('cohort_id,enrolled,paying')
  ]);
  if (fail(error)) return;
  const sm = Object.fromEntries((stats || []).map(x => [x.cohort_id, x]));
  const rows = (cs || []).map(c => ({ ...c, _s: cohortSessions(c) })).map(c => ({ ...c, _end: c.end_date || c._s[c._s.length - 1] || c.start_date }))
    .filter(c => c._end >= m1);
  const can = canVerify();
  const COLORS = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#db2777', '#4d7c0f', '#7c3aed', '#b45309'];
  rows.forEach(c => { if (hasPlan(c)) c._t = Object.fromEntries(planSessions(c).map(x => [x.d, x.t.name])); });
  rows.forEach((c, i) => { c._color = COLORS[i % COLORS.length]; c._h = sessHours(c); });
  const inMonth = c => c._s.filter(d => d >= m1 && d <= mEnd);
  const monthHours = rows.reduce((t, c) => t + inMonth(c).length * c._h, 0);
  const starting = rows.filter(c => c.start_date >= m1 && c.start_date <= mEnd).length;
  const ending = rows.filter(c => c._end >= m1 && c._end <= mEnd).length;
  const missing = rows.filter(c => !(c.days_of_week || []).length || !c.time_from || !c.time_to || !(c.end_date || c.sessions_count));
  const monthName = new Date(m1 + 'T12:00:00').toLocaleDateString('ar', { month: 'long', year: 'numeric' });
  // شبكة التقويم (الأسبوع يبدأ السبت)
  const byDay = {};
  rows.forEach(c => inMonth(c).forEach(d => (byDay[d] ||= []).push(c)));
  const firstDow = (new Date(m1 + 'T12:00:00').getDay() + 1) % 7;
  let cells = '';
  for (let i = 0; i < firstDow; i++) cells += '<div class="cal-c empty"></div>';
  for (let d = m1; d <= mEnd; d = addDays(d, 1)) {
    const list = (byDay[d] || []).sort((a, b) => String(a.time_from).localeCompare(String(b.time_from)));
    cells += `<div class="cal-c ${d === today() ? 'today' : ''}"><div class="cal-d">${Number(d.slice(8))}</div>${list.map(c =>
      `<a class="cal-e" href="#/cohort/${c.id}" style="border-right-color:${c._color}" title="${esc(progName(c.program_id))}">${c.time_from ? `<b>${esc(t12(c.time_from))}</b> ` : ''}${c._t ? `<b>(${esc(c._t[d] || '')})</b> ` : ''}${esc(progName(c.program_id))}${c.start_date === d ? ' 🚀' : ''}${c._end === d ? ' 🏁' : ''}</a>`).join('')}</div>`;
  }
  main.innerHTML = `<div class="head"><h1>🗓️ جدول الدورات الشهري</h1>
    <div class="actions"><button class="btn" id="mPrev">→ الشهر السابق</button><input type="month" id="mPick" value="${esc(ym)}"><button class="btn" id="mNext">الشهر التالي ←</button>
    ${can ? '<button class="btn primary" id="add">+ دورة / دبلوم في الجدول</button>' : ''}</div></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${rows.length}</div><div class="l">دورات ودبلومات تعمل في ${esc(monthName)}</div></div>
      <div class="kpi green"><div class="n">${starting}</div><div class="l">تبدأ هذا الشهر 🚀</div></div>
      <div class="kpi orange"><div class="n">${ending}</div><div class="l">تنتهي هذا الشهر 🏁</div></div>
      <div class="kpi"><div class="n">${Math.round(monthHours * 10) / 10}</div><div class="l">ساعات تدريب هذا الشهر</div></div>
    </div>
    ${can && missing.length ? `<div class="warn">${missing.length} دفعة ينقصها الأيام أو الساعات أو عدد الجلسات، فلا تظهر كاملة في التقويم: ${missing.map(c => `<a href="#" data-ed="${c.id}">${esc(progName(c.program_id))}</a>`).join('، ')}</div>` : ''}
    <div class="filters"><input id="schQ" type="search" placeholder="🔍 ابحث عن دورة أو دبلوم لمعرفة وقتها ومعلوماتها (في كل الأشهر القادمة والحالية)" style="min-width:420px;font-size:16px"></div>
    <div id="schRes"></div>
    <div class="cal"><div class="cal-h">${[6, 0, 1, 2, 3, 4, 5].map(d => `<div>${WDAYS[d]}</div>`).join('')}</div><div class="cal-g">${cells}</div></div>
    <h2 style="margin-top:20px">تفاصيل الدورات في ${esc(monthName)}</h2>
    ${table([
      { t: 'البرنامج', f: c => `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c._color};margin-left:6px"></span>${esc(progName(c.program_id))}${c.title ? `<br><span class="muted">${esc(c.title)}</span>` : ''}` },
      { t: 'النوع', f: c => esc(L.kind[(S.programs.find(p => p.id === c.program_id) || {}).kind] || '') },
      { t: 'الأيام', f: c => hasPlan(c) ? esc(planDaysTxt(c)) : (c.days_of_week || []).length ? esc(c.days_of_week.map(d => WDAYS[d]).join('، ')) : '<span class="muted">—</span>' },
      { t: 'الساعة', f: c => c.time_from ? `${esc(t12(c.time_from))} – ${esc(t12(c.time_to))}` : '<span class="muted">—</span>' },
      { t: 'الجلسات', num: true, f: c => c.sessions_count || (c._s.length > 1 ? c._s.length : '—') },
      { t: 'الساعات التدريبية', num: true, f: c => c.total_hours || (c._h && c._s.length > 1 ? trainHrs(c._h * c._s.length) : '—') },
      { t: 'البدء', f: c => esc(c.start_date || '—') },
      { t: 'الانتهاء', f: c => esc(c._end || '—') },
      { t: 'السعر قبل الخصم', num: true, f: c => money(c.price_before_usd) },
      { t: 'السعر بعد الخصم', num: true, f: c => priceAfterHtml(c) + (can ? `<br><button class="btn sm" data-pr="${c.id}">${hasVal(c.price_before_usd) ? 'تعديل السعر' : '➕ أضف السعر'}</button>` : '') },
      { t: 'المدرب', f: c => esc(c.trainer_name || '—') },
      { t: 'الحالة', f: c => badge(L.cohort, c.status) },
      { t: 'الطلاب', num: true, f: c => (sm[c.id] || {}).enrolled || 0 },
      { t: '', f: c => (can ? `<button class="btn sm" data-ed="${c.id}">تعديل</button>` : '') + (canVerify() ? ` <button class="btn sm danger" data-dc="${c.id}">🗑️ حذف</button>` : '') }
    ], rows)}`;
  const nrm = t => String(t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  let allC = null;
  $('#schQ').oninput = async e => {
    const v = nrm(e.target.value);
    const box = $('#schRes');
    if (v.length < 2) { box.innerHTML = ''; return; }
    if (!allC) {
      const { data } = await sb.from('cohorts').select('*').neq('status', 'cancelled').order('start_date');
      allC = (data || []).map(c => { const ss = cohortSessions(c); return { ...c, _s: ss, _h: sessHours(c), _end: c.end_date || ss[ss.length - 1] || c.start_date }; })
        .filter(c => !c._end || c._end >= today() || !c.start_date);
    }
    const hits = allC.filter(c => nrm(progName(c.program_id) + ' ' + (c.title || '') + ' ' + (c.trainer_name || '')).includes(v));
    const fmtD = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'غير محدد';
    box.innerHTML = hits.length ? hits.map(c => {
      const next = c._s.find(d => d >= today());
      return `<div class="card" style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b style="font-size:16px">${esc(progName(c.program_id))}</b>${badge(L.cohort, c.status)}</div>
        ${c.title ? `<div class="muted">${esc(c.title)}</div>` : ''}
        <div class="table-wrap" style="margin-top:8px"><table><tbody>
          <tr><th>الأيام</th><td>${hasPlan(c) ? esc(planDaysTxt(c)) : (c.days_of_week || []).length ? esc(c.days_of_week.map(d => WDAYS[d]).join('، ')) : 'غير محدد'}</td></tr>
          <tr><th>الساعة (بتوقيت الأردن)</th><td>${c.time_from ? esc(t12(c.time_from) + ' – ' + t12(c.time_to)) : 'غير محدد'}</td></tr>
          <tr><th>تاريخ البدء</th><td>${esc(fmtD(c.start_date))}</td></tr>
          <tr><th>تاريخ الانتهاء</th><td>${esc(fmtD(c._end))}</td></tr>
          <tr><th>الجلسة القادمة</th><td>${next ? esc(fmtD(next)) + (hasPlan(c) ? ` مع ${esc(planSessions(c).find(x => x.d === next).t.name)}` : '') : '—'}</td></tr>
          <tr><th>عدد الجلسات / الساعات التدريبية</th><td>${esc(c.sessions_count || (c._s.length > 1 ? c._s.length : '—'))} / ${esc(c.total_hours || (c._h && c._s.length > 1 ? trainHrs(c._h * c._s.length) : '—'))}</td></tr>
          <tr><th>السعر قبل الخصم</th><td>${hasVal(c.price_before_usd) ? money(c.price_before_usd) : 'غير محدد'}</td></tr>
          ${hasVal(c.price_after_usd) ? `<tr><th>السعر بعد الخصم</th><td>${priceAfterHtml(c)}</td></tr>` : ''}
          <tr><th>المدرب</th><td>${esc(c.trainer_name || '—')}</td></tr>
          ${c.schedule_text ? `<tr><th>ملاحظة المواعيد</th><td>${esc(c.schedule_text)}</td></tr>` : ''}
        </tbody></table></div>
        <a class="btn sm" href="#/cohort/${c.id}" style="margin-top:8px">فتح صفحة الدفعة</a></div>`;
    }).join('') : '<div class="empty">لا توجد دفعة حالية أو قادمة بهذا الاسم.</div>';
  };
  const go = v => { S.schedYm = v; route(); };
  $('#mPick').onchange = e => e.target.value && go(e.target.value);
  $('#mPrev').onclick = () => go(addDays(m1, -1).slice(0, 7));
  $('#mNext').onclick = () => go(nextM.slice(0, 7));
  if ($('#add')) $('#add').onclick = () => cohortForm({ start_date: m1 > today() ? m1 : today(), status: 'scheduled' });
  $$('[data-ed]', main).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); cohortForm(rows.find(c => c.id === b.dataset.ed)); });
  $$('[data-pr]', main).forEach(b => b.onclick = () => priceForm(rows.find(c => c.id === b.dataset.pr)));
  $$('[data-dc]', main).forEach(b => b.onclick = async e => {
    e.preventDefault(); e.stopPropagation(); b.disabled = true;
    if (await cohortDelete(rows.find(c => c.id === b.dataset.dc))) route(); else b.disabled = false;
  });
}
// حذف دورة من الجدول (البرنامج نفسه يبقى). المرتبطة بطلاب أو مصاريف لا تُحذف، بل تُخفى بحالة «أُلغيت» حتى لا يضيع سجلها
async function cohortDelete(c) {
  const name = `«${progName(c.program_id)}»${c.title ? ` (${c.title})` : ''}${c.start_date ? ` التي تبدأ ${c.start_date}` : ''}`;
  const cnt = await Promise.all(['enrollments', 'leads', 'expenses'].map(t => sb.from(t).select('id', { count: 'exact', head: true }).eq('cohort_id', c.id)));
  const bad = cnt.find(x => x.error);
  if (bad) { fail(bad.error); return false; }
  const linked = ['تسجيل', 'طالب مهتم', 'مصروف'].map((t, i) => cnt[i].count ? `• ${t}: ${cnt[i].count}` : '').filter(Boolean);
  if (linked.length) {
    if (!confirm(`لا يمكن حذف ${name} نهائيًا لأنها مرتبطة بـ:\n${linked.join('\n')}\n\nهل تريد إخفاءها من الجدول؟ ستصبح حالتها «أُلغيت»، وتبقى بيانات الطلاب والدفعات كما هي.`)) return false;
    const { error } = await sb.from('cohorts').update({ status: 'cancelled' }).eq('id', c.id);
    if (fail(error)) return false;
    toast('أُخفيت الدورة من الجدول');
    return true;
  }
  if (!confirm(`حذف ${name} من الجدول نهائيًا، بكل جلساتها في كل الأشهر؟\nالبرنامج نفسه يبقى في صفحة «البرامج».`)) return false;
  const { data, error } = await sb.from('cohorts').delete().eq('id', c.id).select('id');
  if (fail(error)) return false;
  if (!(data || []).length) { toast('لم تُحذف الدورة. الحذف متاح للإدارة فقط.', true); return false; }
  toast('تم الحذف');
  return true;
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
    ${canVerify() ? '<button class="btn primary" id="add">+ دفعة جديدة</button>' : ''}</div></div>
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
  if ($('#add')) $('#add').onclick = () => cohortForm();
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
  const lm = {}, gm = {};
  if (lids.length) {
    const [{ data }, { data: eg }] = await Promise.all([
      sb.from('leads').select('id,full_name,phone').in('id', lids),
      sb.from('enrollments').select('id,in_group,left_group').in('id', (ens || []).map(r => r.enrollment_id))
    ]);
    (data || []).forEach(l => { lm[l.id] = l; }); (eg || []).forEach(x => { gm[x.id] = x; });
  }
  const live = (ens || []).filter(r => !['withdrawn', 'refunded'].includes(r.status));
  const canJoin = live.filter(r => groupOK(r) && !(gm[r.enrollment_id] || {}).in_group);
  const badIn = live.filter(r => !groupOK(r) && (gm[r.enrollment_id] || {}).in_group);
  const grpCell = r => { const g = gm[r.enrollment_id] || {}; return g.left_group ? '<span class="badge">غادر</span>' : g.in_group ? (groupOK(r) ? '<span class="badge b-ok">👥 داخل الجروب</span>' : '<span class="badge b-bad">داخل الجروب بدون عربون</span>') : groupOK(r) ? '<span class="badge b-orange">✅ مسموح، أضفه</span>' : '<span class="badge b-bad">⛔ لم يدفع العربون</span>'; };
  const pn = progName(c.program_id);
  const s = st || {};
  let trainerCost = (Number(c.trainer_day_rate) || 0) * (Number(c.training_days) || 0);
  if (hasPlan(c) && isAdmin()) {
    const { data: tpay, error: te } = await sb.from('cohort_trainer_pay').select('trainer_id,day_rate').eq('cohort_id', id);
    fail(te);
    trainerCost = c.trainer_plan.trainers.reduce((t, x) => t + planCount(c.trainer_plan, x.id) * (Number((((tpay || []).find(p => p.trainer_id === x.id)) || {}).day_rate) || 0), 0);
  }
  const startMsg = r => fillTpl('wa_cohort_start', { name: r.full_name, program: pn, date: c.start_date || '' });
  main.innerHTML = `<div class="head"><h1>${esc(pn)} — ${esc(c.title || '')} ${badge(L.cohort, c.status)}</h1>
    <div class="actions">${canVerify() ? '<button class="btn" id="edit">تعديل</button>' : ''}${c.whatsapp_group ? `<a class="btn wa" target="_blank" rel="noopener" href="${esc(c.whatsapp_group)}">جروب الواتساب</a>` : ''}</div></div>
    <div class="grid k4">
      <div class="kpi"><div class="n">${esc(c.start_date || 'غير محدد')}</div><div class="l">تاريخ البدء — ${esc(c.schedule_text || '')}</div></div>
      <div class="kpi orange"><div class="n">${s.waiting || 0}</div><div class="l">بالانتظار</div></div>
      <div class="kpi green"><div class="n">${s.paying || 0} / ${c.min_students}</div><div class="l">دفعوا / الحد الأدنى</div></div>
      <div class="kpi"><div class="n">${money(s.collected)}</div><div class="l">المحصّل</div></div>
      ${isAdmin() ? `<div class="kpi red"><div class="n">${money(trainerCost)}</div><div class="l">تكلفة ${hasPlan(c) ? 'المدربين' : 'المدرب'} المتوقعة (${esc(c.trainer_name || '—')})</div></div>` : ''}
    </div>
    ${hasPlan(c) ? `<details class="card" style="margin-top:12px"><summary style="cursor:pointer"><b>المحاضرات وتواريخها ومدربوها (${c.trainer_plan.order.length})</b> — ${esc(planDaysTxt(c))}</summary>
      ${table([{ t: 'الأسبوع', num: true, f: x => x.i }, { t: 'التاريخ', f: x => esc(x.d) }, { t: 'اليوم', f: x => esc(WDAYS[x.t.day]) }, { t: 'المدرب', f: x => esc(x.t.name) },
        { t: '', f: x => x.d < today() ? '<span class="muted">مضت</span>' : x.d === today() ? '<span class="badge b-ok">اليوم</span>' : '' }], planSessions(c).map((x, i) => ({ ...x, i: i + 1 })))}</details>` : ''}
    <h2>الطلاب المسجّلون</h2>
    ${badIn.length ? `<div class="warn">⚠️ ${badIn.length} طالب داخل جروب الواتساب ولم يدفعوا العربون.</div>` : ''}
    ${canJoin.length ? `<div class="ok-box">✅ ${canJoin.length} طالب دفعوا العربون ولم يُضافوا للجروب بعد. <button class="btn sm primary" id="cpJoin">📋 نسخ أرقامهم</button> ثم افتح الجروب وأضفهم، وعلّم «أُضيف لجروب الواتساب» في صفحة كل طالب.</div>` : ''}
    ${table([
      { t: 'الطالب', f: r => `<a href="#/enrollment/${r.enrollment_id}">${esc((lm[r.lead_id] || {}).full_name)}</a>` },
      { t: 'الحالة', f: r => badge(L.enroll, r.status) },
      { t: 'الجروب', f: grpCell },
      { t: 'المدفوع', num: true, f: r => money(r.paid) },
      { t: 'المتبقي', num: true, f: r => money(r.balance) },
      { t: 'المتأخر', num: true, f: r => Number(r.overdue) > 0 ? `<span class="badge b-bad">${money(r.overdue)}</span>` : '—' },
      { t: '', f: r => waBtn((lm[r.lead_id] || {}).phone, startMsg(lm[r.lead_id] || {}), 'إبلاغ بالموعد') }
    ], ens || [], r => '#/enrollment/' + r.enrollment_id)}
    <h2>قائمة الانتظار لهذه الدفعة</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: 'المتابعة القادمة', f: r => esc(r.next_follow_up || '—') },
      { t: '', f: r => waBtn(r.phone, startMsg(r), 'إبلاغ بالموعد') + ` <button class="btn sm" data-out="${r.id}">إزالة</button>` }
    ], waiting || [], r => '#/lead/' + r.id)}
    <h2>مهتمون بنفس البرنامج غير مرتبطين بدفعة</h2>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}">${esc(leadName(r))}</a>` },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'البائع', f: r => esc(staffName(r.owner_id)) },
      { t: 'أُضيف', f: r => esc(fdate(r.created_at)) },
      { t: '', f: r => `<button class="btn sm primary" data-in="${r.id}">ضمّ لهذه الدفعة</button>` }
    ], pool || [], r => '#/lead/' + r.id)}
    ${c.notes ? `<div class="card" style="margin-top:12px;white-space:pre-wrap">${esc(c.notes)}</div>` : ''}`;
  if ($('#edit')) $('#edit').onclick = () => cohortForm(c);
  if ($('#cpJoin')) $('#cpJoin').onclick = async () => {
    const txt = canJoin.map(r => `${(lm[r.lead_id] || {}).full_name || ''} ${(lm[r.lead_id] || {}).phone || ''}`.trim()).join('\n');
    try { await navigator.clipboard.writeText(txt); toast('تم نسخ ' + canJoin.length + ' رقم'); } catch (e) { prompt('انسخ الأرقام:', txt); }
  };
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
    <label>السعر الأصلي ($)<input type="number" step="any" name="list_price_usd" value="${esc(p.list_price_usd)}"></label>
    <label class="full">جهة الشهادة<select name="cert_body">${opts(L.cert, p.cert_body || 'osia')}</select></label>
    <label class="full">أسماء أخرى للبرنامج (افصل بينها بـ ؛)<input name="aliases" value="${esc(p.aliases)}"></label>
    <label class="chk"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}> نشط ويظهر في القوائم</label>
    <label class="full">ملاحظات<textarea name="notes">${esc(p.notes)}</textarea></label>
    ${p.id && canVerify() ? `<div class="full" style="margin-top:6px"><button type="button" class="btn sm danger" id="progDel">🗑️ حذف البرنامج</button> <span class="muted">إن كان مرتبطًا بطلاب أو دورات أو كتيّب فلن يُحذف، والأفضل إزالة علامة «نشط» لإخفائه.</span></div>` : ''}`,
  async f => {
    if (f.list_price_usd !== null) f.list_price_usd = Number(f.list_price_usd);
    const { error } = p.id ? await sb.from('programs').update(f).eq('id', p.id) : await sb.from('programs').insert(f);
    if (fail(error)) return false;
    await loadShared(); toast('تم الحفظ'); route();
  });
  const del = $('#progDel');
  if (del) del.onclick = async () => {
    if (!confirm('حذف «' + p.name_ar + '» نهائيًا؟')) return;
    const { data, error } = await sb.rpc('delete_program', { p_id: p.id });
    if (fail(error)) return;
    if (String(data).startsWith('linked:')) return alert('لا يمكن حذف «' + p.name_ar + '» لأنه مرتبط بـ:' + String(data).slice(7) + '\n\nحتى لا تضيع هذه البيانات، أزل علامة «نشط» بدل الحذف، فيختفي من القوائم.');
    document.querySelector('.modal-bg, .modal')?.remove();
    await loadShared(); toast('تم حذف البرنامج'); route();
  };
}

/* كتيبات الدورات: ملف لكل برنامج في Supabase Storage (حاوية brochures الخاصة) */
async function brochureDownload(p) {
  const ext = (p.brochure_path.split('.').pop() || 'pdf').toLowerCase();
  const { data, error } = await sb.storage.from('brochures').createSignedUrl(p.brochure_path, 300, { download: `كتيب - ${p.name_ar}.${ext}` });
  if (fail(error)) return;
  const a = document.createElement('a'); a.href = data.signedUrl; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
async function brochureOpen(p) {
  const { data, error } = await sb.storage.from('brochures').createSignedUrl(p.brochure_path, 300);
  if (fail(error)) return;
  window.open(data.signedUrl, '_blank', 'noopener');
}
function brochureUpload(p, after) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.pdf,.png,.jpg,.jpeg,.pptx,.docx';
  inp.onchange = () => { const f = inp.files[0]; if (f) brochureUploadFile(p, f, after); };
  inp.click();
}
async function brochureUploadFile(p, f, after) {
  {
    if (f.size > 50 * 1024 * 1024) { toast('حجم الملف أكبر من 50 ميجا', true); return false; }
    const ext = (f.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${p.id}/${Date.now()}.${ext}`;
    toast('جارٍ رفع الكتيّب…');
    const { error } = await sb.storage.from('brochures').upload(path, f, { contentType: f.type || 'application/octet-stream' });
    if (fail(error)) return false;
    const old = p.brochure_path;
    const upd = { brochure_path: path, brochure_name: f.name, brochure_updated_at: new Date().toISOString() };
    const { error: e2 } = await sb.rpc('set_brochure', { p_program: p.id, p_path: path, p_name: f.name });
    if (fail(e2)) { await sb.storage.from('brochures').remove([path]); return false; }
    if (old) await sb.storage.from('brochures').remove([old]);
    Object.assign(p, upd);
    toast('تم رفع الكتيّب');
    after && after();
  }
}
async function brochureRemove(p, after) {
  if (!confirm(`حذف كتيّب «${p.name_ar}»؟`)) return;
  const { error } = await sb.storage.from('brochures').remove([p.brochure_path]);
  if (fail(error)) return;
  const upd = { brochure_path: null, brochure_name: null, brochure_updated_at: null };
  const { error: e2 } = await sb.rpc('set_brochure', { p_program: p.id, p_path: null, p_name: null });
  if (fail(e2)) return;
  Object.assign(p, upd);
  toast('تم حذف الكتيّب');
  after && after();
}
async function viewBrochures(main) {
  const F = JSON.parse(sessionStorage.getItem('brFilters2') || JSON.stringify({ has: canBrochure() ? '' : '1' }));
  main.innerHTML = `<div class="head"><h1>📘 كتيبات الدورات</h1>${canBrochure() ? '<button class="btn primary" id="brAdd">⬆️ رفع كتيّب</button>' : ''}</div>
    <p class="muted">${canBrochure() ? 'ارفع كتيّبًا واحدًا لكل برنامج. عند رفع نسخة جديدة تُستبدل القديمة تلقائيًا.' : 'ابحث عن البرنامج واضغط «تحميل» في أي وقت. الكتيبات هنا هي النسخة الأحدث دائمًا.'}</p>
    <div class="filters"><input id="q" placeholder="بحث باسم البرنامج" value="${esc(F.q)}">
      <select id="fk">${opts(L.kind, F.kind, 'كل الأنواع')}</select>
      <select id="fd"><option value="">كل الأقسام</option>${[...new Set(S.programs.map(p => p.department))].map(d => `<option ${d === F.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      <select id="fh"><option value="1">التي لها كتيّب</option><option value="0">بدون كتيّب</option><option value="">الكل</option></select></div>
    <div class="grid k4" id="kp"></div><div id="list"></div>`;
  $('#fh').value = F.has ?? '';
  const draw = () => {
    const f = { q: $('#q').value.trim(), kind: $('#fk').value, dept: $('#fd').value, has: $('#fh').value };
    sessionStorage.setItem('brFilters2', JSON.stringify(f));
    const act = S.programs.filter(p => p.active);
    const withB = act.filter(p => p.brochure_path).length;
    $('#kp').innerHTML = `<div class="kpi"><div class="n">${withB}</div><div class="l">برامج لها كتيّب</div></div>
      <div class="kpi orange"><div class="n">${act.length - withB}</div><div class="l">برامج نشطة بدون كتيّب</div></div>`;
    const rows = S.programs.filter(p => (p.active || p.brochure_path) && (!f.kind || p.kind === f.kind) && (!f.dept || p.department === f.dept) &&
      (f.has === '' || (f.has === '1' ? !!p.brochure_path : !p.brochure_path)) &&
      (!f.q || (p.name_ar + ' ' + (p.name_en || '') + ' ' + (p.aliases || '')).toLowerCase().includes(f.q.toLowerCase())));
    $('#list').innerHTML = `<p class="muted">عدد النتائج: ${rows.length}</p>` + table([
      { t: 'البرنامج', f: r => esc(r.name_ar) + (r.name_en ? `<br><span class="muted" dir="ltr">${esc(r.name_en)}</span>` : '') },
      { t: 'النوع', f: r => esc(L.kind[r.kind]) },
      { t: 'القسم', f: r => esc(r.department) },
      { t: 'آخر تحديث', f: r => r.brochure_updated_at ? esc(fdt(r.brochure_updated_at)) : '<span class="muted">لا يوجد كتيّب</span>' },
      { t: '', f: r => (r.brochure_path ? `<button class="btn sm green" data-dl="${r.id}">⬇️ تحميل</button> <button class="btn sm" data-op="${r.id}">👁️ عرض</button>` : '') +
          (canBrochure() ? ` <button class="btn sm ${r.brochure_path ? '' : 'primary'}" data-up="${r.id}">${r.brochure_path ? '🔁 استبدال' : '⬆️ رفع كتيّب'}</button>${r.brochure_path ? ` <button class="btn sm danger" data-rm="${r.id}">حذف</button>` : ''}` : '') }
    ], rows);
    const P = id => S.programs.find(p => p.id === id);
    $$('[data-dl]', main).forEach(b => b.onclick = () => brochureDownload(P(b.dataset.dl)));
    $$('[data-op]', main).forEach(b => b.onclick = () => brochureOpen(P(b.dataset.op)));
    $$('[data-up]', main).forEach(b => b.onclick = () => brochureUpload(P(b.dataset.up), draw));
    $$('[data-rm]', main).forEach(b => b.onclick = () => brochureRemove(P(b.dataset.rm), draw));
  };
  $('#q').addEventListener('input', draw);
  $$('.filters select', main).forEach(el => el.addEventListener('change', draw));
  draw();
  if ($('#brAdd')) $('#brAdd').onclick = () => progPicker(modal('رفع كتيّب دورة أو دبلوم', `
    <label class="full">الدورة / الدبلوم *<select name="program_id" required>${programOpts(null, '— اختر البرنامج —')}</select></label>
    <label class="full">ملف الكتيّب * (PDF أو صورة أو Word أو PowerPoint، حتى 50 ميجا)<input type="file" name="br_file" accept=".pdf,.png,.jpg,.jpeg,.pptx,.docx" required></label>
    <p class="muted full">إذا كان للبرنامج كتيّب سابق فسيُستبدل بالجديد. بعد الرفع يستطيع كل الموظفين تحميله من هذه الصفحة.</p>`,
  async (f, form) => {
    const prog = S.programs.find(x => x.id === f.program_id);
    const file = $('input[name=br_file]', form).files[0];
    if (!prog || !file) { toast('اختر البرنامج والملف', true); return false; }
    const ok = await brochureUploadFile(prog, file, draw);
    if (ok === false) return false;
  }, 'رفع'));
}

async function viewPrograms(main) {
  const F = JSON.parse(sessionStorage.getItem('progFilters') || '{"active":"1"}');
  main.innerHTML = `<div class="head"><h1>البرامج (${S.programs.length})</h1>${canVerify() ? '<button class="btn primary" id="add">+ برنامج</button>' : ''}</div>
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
      { t: '', f: r => canVerify() ? `<button class="btn sm" data-edit="${r.id}">تعديل</button>` : '' }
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
      <div class="kpi"><div class="n">${r.leads}</div><div class="l">طلاب جدد</div></div>
      <div class="kpi"><div class="n">${r.enrollments}</div><div class="l">تسجيلات جديدة (${conv}% تحويل)</div></div>
      <div class="kpi green"><div class="n">${money(r.revenue)}</div><div class="l">الإيرادات (المؤكد منها ${money(r.revenue_verified)})</div></div>
      <div class="kpi red"><div class="n">${money(r.expenses)}</div><div class="l">المصاريف</div></div>
      <div class="kpi ${profit >= 0 ? 'green' : 'red'}"><div class="n">${money(profit)}</div><div class="l">صافي الربح</div></div></div>
      <h2>أداء فريق المبيعات</h2>${table([
        { t: 'البائع', f: x => esc(x.name) }, { t: 'طلاب جدد', num: true, f: x => x.leads },
        { t: 'تسجيلات', num: true, f: x => x.enrollments }, { t: 'التحصيل', num: true, f: x => money(x.revenue) }
      ], (r.by_seller || []).filter(x => x.leads || x.enrollments || Number(x.revenue)))}
      <h2>الربح حسب البرنامج</h2>${table([
        { t: 'البرنامج', f: x => esc(x.name) }, { t: 'طلاب', num: true, f: x => x.leads }, { t: 'تسجيلات', num: true, f: x => x.enrollments },
        { t: 'الإيراد', num: true, f: x => money(x.revenue) }, { t: 'المصاريف', num: true, f: x => money(x.expenses) },
        { t: 'الربح', num: true, f: x => money(Number(x.revenue) - Number(x.expenses)) }
      ], r.by_program || [])}
      <div class="grid c2"><div><h2>الاعتراضات</h2>${table([{ t: 'الاعتراض', f: x => esc(L.objection[x.objection] || x.objection) }, { t: 'العدد', num: true, f: x => x.n }], r.objections || [])}</div>
      <div><h2>مصادر الطلاب</h2>${table([{ t: 'المصدر', f: x => esc(L.source[x.source] || x.source) }, { t: 'طلاب', num: true, f: x => x.n }, { t: 'سجّلوا', num: true, f: x => x.enrolled }], r.sources || [])}</div></div>`;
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
    <label>المبلغ ($) *<input type="number" step="any" name="amount" required></label>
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
    <div class="card" style="margin-bottom:12px"><label>↪️ مستلم تحويلات المسنجر (زر «تحويل لـ…» في صفحة الطالب)
      <select id="hoUser">${staffOpts(handoffTarget(), '— لا أحد (يختفي زر التحويل) —')}</select></label></div>
    ${table([
      { t: 'الاسم', f: r => esc(r.full_name) }, { t: 'البريد', f: r => `<span dir="ltr">${esc(r.email)}</span>` },
      { t: 'الدور', f: r => esc(L.role[r.role]) },
      { t: 'واتساب العمل', f: r => `<span dir="ltr">${esc(waWork(r.id) || '—')}</span>` },
      { t: 'الحالة', f: r => r.active ? '<span class="badge b-ok">مفعّل</span>' : '<span class="badge b-bad">موقوف</span>' },
      { t: 'الاستشارات', f: r => r.role === 'admin' || r.can_consult ? '✓' : '' },
      { t: '', f: r => `<button class="btn sm" data-edit="${r.id}">تعديل</button>` }
    ], S.staff)}`;
  $('#hoUser').onchange = async e => {
    const { error } = await sb.from('settings').upsert({ key: 'handoff_user', value: e.target.value || '' });
    if (fail(error)) return;
    S.settings.handoff_user = e.target.value || '';
    toast(e.target.value ? 'صار التحويل إلى ' + staffName(e.target.value) : 'أُلغي زر التحويل');
  };
  $$('[data-edit]', main).forEach(b => b.onclick = () => {
    const u = S.staff.find(x => x.id === b.dataset.edit);
    modal('تعديل ' + u.full_name, `
      <label>الاسم<input name="full_name" required value="${esc(u.full_name)}"></label>
      <label>الهاتف<input name="phone" dir="ltr" value="${esc(u.phone)}"></label>
      <label>رقم واتساب العمل (يظهر آخره على أزرار واتساب عند الموظف)<input name="wa_work" dir="ltr" placeholder="+44 ..." value="${esc(waWork(u.id))}"></label>
      <label>الدور<select name="role">${opts(L.role, u.role)}</select></label>
      <label class="chk"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> الحساب مفعّل</label>
      <label class="chk"><input type="checkbox" name="can_consult" ${u.can_consult ? 'checked' : ''}> يرى قسم الاستشارات للشركات</label>
      <div class="muted full" style="line-height:1.9">
        <b>مبيعات:</b> كل صفحات الفريق (الطلاب، المتابعات، التسجيلات، الدفعات، التقرير اليومي، البرامج، الكتيبات)، ويدخل في التوزيع التلقائي لطلاب الإعلانات ويمكن اختياره مستلمًا لتحويلات المسنجر.<br>
        <b>متابعة وشهادات:</b> كل ما تراه المبيعات <u>بالإضافة إلى</u> صفحة الشهادات وتأكيد الدفعات، لكنه لا يأخذ طلاب الإعلانات تلقائيًا.<br>
        <b>إدارة:</b> كل شيء، ومنها المال والرواتب والإعدادات.<br>
        <b>تصميم:</b> صفحة «كتيبات الدورات» فقط (رفع وتحميل)، ولا يرى أي طالب أو رقم.<br>
        وعلامة «الاستشارات» تضيف قسم الاستشارات للشركات لأي دور.</div>`,
    async f => {
      if (u.id === S.me.id && (f.role !== 'admin' || !f.active)) { toast('لا يمكنك إزالة صلاحية الإدارة عن نفسك', true); return false; }
      const work = f.wa_work || ''; delete f.wa_work;
      const { error } = await sb.from('profiles').update(f).eq('id', u.id);
      if (fail(error)) return false;
      if (work !== waWork(u.id)) {
        const { error: e2 } = await sb.from('settings').upsert({ key: 'wa_work:' + u.id, value: work });
        if (fail(e2)) return false;
      }
      toast('تم الحفظ'); route();
    });
  });
  $('#add').onclick = () => modal('إنشاء حساب موظف', `
    <label>الاسم الكامل *<input name="full_name" required></label>
    <label>البريد الإلكتروني *<input type="email" name="email" required dir="ltr"></label>
    <label>كلمة مرور مؤقتة * (8 أحرف على الأقل)<input name="password" required minlength="8" dir="ltr"></label>
    <label>الدور<select name="role">${opts(L.role, 'sales')}</select></label>
    <label class="chk"><input type="checkbox" name="can_consult"> يرى قسم الاستشارات للشركات</label>
    <div class="muted full" style="line-height:1.9">
        <b>مبيعات:</b> كل صفحات الفريق (الطلاب، المتابعات، التسجيلات، الدفعات، التقرير اليومي، البرامج، الكتيبات)، ويدخل في التوزيع التلقائي لطلاب الإعلانات ويمكن اختياره مستلمًا لتحويلات المسنجر.<br>
        <b>متابعة وشهادات:</b> كل ما تراه المبيعات <u>بالإضافة إلى</u> صفحة الشهادات وتأكيد الدفعات، لكنه لا يأخذ طلاب الإعلانات تلقائيًا.<br>
        <b>إدارة:</b> كل شيء، ومنها المال والرواتب والإعدادات.<br>
        <b>تصميم:</b> صفحة «كتيبات الدورات» فقط (رفع وتحميل)، ولا يرى أي طالب أو رقم.<br>
        وعلامة «الاستشارات» تضيف قسم الاستشارات للشركات لأي دور.</div>
    <p class="muted full">بعد الإنشاء أعطِ الموظف بريده وكلمة المرور المؤقتة، ويمكنه تغييرها لاحقًا.</p>`,
  async f => {
    // طالب منفصل حتى لا يتم تسجيل خروج المدير
    const tmp = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'osia-tmp' } });
    const { data, error } = await tmp.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.full_name } } });
    if (fail(error)) return false;
    if (!data.user) { toast('لم يتم إنشاء الحساب', true); return false; }
    await new Promise(r => setTimeout(r, 800));
    const { error: e2 } = await sb.from('profiles').update({ full_name: f.full_name, role: f.role, active: true, can_consult: !!f.can_consult }).eq('id', data.user.id);
    if (fail(e2)) return false;
    toast('تم إنشاء الحساب وتفعيله'); route();
  }, 'إنشاء');
}

async function viewSettings(main) {
  const { data, error } = await sb.from('settings').select('*').order('key');
  if (fail(error)) return;
  const names = {
    academy_name: 'اسم الأكاديمية على الفاتورة', academy_name_ar: 'اسم الأكاديمية بالعربية (رأس الفاتورة)', academy_contact: 'الهاتف والبريد في رأس الفاتورة (سطر لكل معلومة)', invoice_pay_bank: 'الفاتورة: بيانات الحوالة البنكية', invoice_pay_transfer: 'الفاتورة: بيانات الحوالات المالية (ويسترن يونيون وغيرها)', invoice_payment_info: 'طرق الدفع (قديم، غير مستخدم)', invoice_footer: 'سطر أسفل الفاتورة',
    wa_first_contact: 'رسالة واتساب: الترحيب', wa_follow_up: 'رسالة واتساب: المتابعة', wa_payment_reminder: 'رسالة واتساب: تذكير بالدفع', wa_cohort_start: 'رسالة واتساب: موعد بدء الدفعة', wa_installment_soon: 'رسالة واتساب: تذكير قبل موعد القسط', group_min_deposit: 'العربون المطلوب قبل إضافة الطالب لجروب الواتساب (بالدولار، 0 = أي دفعة)'
  };
  main.innerHTML = `<div class="head"><h1>الإعدادات</h1></div>
    <p class="muted">في الرسائل يمكن استخدام: {name} اسم الطالب، {program} البرنامج، {seller} البائع، {amount} المبلغ، {due} تاريخ الاستحقاق، {date} تاريخ البدء.</p>
    <form class="f card" id="sf">${data.filter(r => r.key !== 'handoff_user' && !r.key.startsWith('wa_work:')).map(r => `<label class="full">${esc(names[r.key] || r.key)}<textarea name="${esc(r.key)}" rows="${/pay|contact/.test(r.key) ? 7 : 3}">${esc(r.value)}</textarea></label>`).join('')}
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

/* =====================================================================
   قسم الاستشارات للشركات — OSIA International Consultancy
   مبني على خطة تأسيس قطاع الاستشارات (القسم 11: CRM وتأهيل العملاء)
   يُحمَّل بعد app.js ويستخدم دواله المشتركة.
   ===================================================================== */
const canConsult = () => S.me && S.me.active !== false && (S.me.role === 'admin' || S.me.can_consult);

const CS = {
  sector: {
    labs: 'المختبرات الطبية والتخصصية', pharma: 'الصناعات الدوائية', healthcare: 'المستشفيات والرعاية الصحية',
    early_childhood: 'الحضانات والروضات والمونتيسوري', schools: 'التعليم والمدارس', special_ed: 'التربية الخاصة والتأهيل',
    quality: 'الجودة والتطوير المؤسسي', food_cosmetic: 'الغذاء والتجميل', other: 'أخرى'
  },
  status: {
    new: 'جديد', verified: 'متحقق', qualified: 'مؤهل', first_contact: 'تواصل أول', interested: 'مهتم',
    meeting: 'اجتماع محجوز', proposal: 'تقييم / عرض سعر', negotiation: 'تفاوض', contract: 'عقد', delivery: 'تنفيذ',
    renewal: 'متابعة / تجديد', not_fit: 'غير مناسب', no_reply: 'لم يرد', postponed: 'مؤجل', do_not_contact: 'لا يريد التواصل'
  },
  contract: { diagnostic: 'تقييم تشخيصي مدفوع', project: 'مشروع', retainer: 'دعم شهري (Retainer)', hourly: 'استشارة بالساعة', training: 'تدريب مؤسسي' },
  channel: { email: 'بريد إلكتروني', phone: 'هاتف', whatsapp: 'واتساب', linkedin: 'لينكدإن', meeting: 'اجتماع', other: 'أخرى' },
  closed: ['not_fit', 'do_not_contact'],
  // ترتيب مسار البيع لحساب مؤشرات أول 90 يومًا
  flow: ['new', 'verified', 'qualified', 'first_contact', 'interested', 'meeting', 'proposal', 'negotiation', 'contract', 'delivery', 'renewal'],
  products: {
    labs: ['Laboratory Health Check', 'ISO Readiness Program', 'Laboratory Startup', 'Mock Assessment', 'دعم الجودة الشهري', 'تدريب مؤسسي متخصص'],
    pharma: ['GMP Readiness Assessment', 'Pharma Quality System Package', 'PV System Setup & Maintenance', 'Regulatory Intelligence', 'In-house Training'],
    healthcare: ['Hospital Quality Health Check', 'Infection Control Development', 'Patient Safety Improvement', 'In-house Staff Development', 'Monthly Quality Support'],
    early_childhood: ['Nursery Startup Package', 'Kindergarten Development', 'Montessori Setup/Transformation', 'Curriculum Design', 'Teacher Training and Mentoring', 'Monthly Educational Quality Support'],
    schools: ['بناء المناهج', 'School Improvement Plan', 'Teachers Training Academy', 'Academic Quality Audit', 'EdTech Readiness', 'سياسات التعليم والدمج'],
    special_ed: ['Special Education Center Startup', 'Center Quality Assessment', 'IEP System Development', 'Early Intervention Service Design', 'Inclusion Readiness', 'Staff Competency Development', 'Monthly Supervision & Quality Support'],
    quality: ['بناء نظام إدارة الجودة', 'التدقيق الداخلي', 'Institutional Development', 'Corporate Training'],
    food_cosmetic: ['تقييم نظام الجودة', 'HACCP / ISO 22000', 'GMP للتجميل', 'تدريب الكادر'],
    other: []
  },
  roles: {
    labs: 'Lab Director، Quality Manager، Operations Manager، Owner',
    pharma: 'QA Head، Site Head، RA/PV Manager، HR/L&D، GM',
    healthcare: 'Quality Director، IPC Head، Hospital Administration، HR',
    early_childhood: 'Owner، Principal، Nursery Manager، Academic Director',
    schools: 'Owner، Principal، Academic Director',
    special_ed: 'Center Owner، Director، Clinical/Educational Supervisor',
    quality: 'GM، Quality Manager، HR', food_cosmetic: 'Plant Manager، QA Head، Owner', other: '—'
  },
  // رسائل أولى (من الخطة) — {org} اسم المؤسسة
  msg: {
    labs: 'مرحبًا، نتواصل معكم من قسم الاستشارات الدولية في OSIA. نعمل على تقييم وتطوير أنظمة جودة المختبرات ودعم جاهزيتها للاعتماد. يسعدنا مشاركة قائمة تقييم أولية تساعد فريق الجودة على ترتيب أولوياته، وإن كان مناسبًا ننسق لقاءً تعريفيًا قصيرًا مع مدير المختبر أو مسؤول الجودة.',
    early_childhood: 'مرحبًا، نقدم في OSIA خدمات تأسيس وتطوير الحضانات والروضات، وتصميم المناهج والبيئات التعليمية وتدريب الكادر. لدينا إطار أولي يساعد الإدارة على تقييم احتياجات التطوير، ويسعدنا إرساله أو ترتيب لقاء للتعرف على احتياجات المؤسسة.',
    pharma: 'مرحبًا، نتواصل معكم من قسم الاستشارات الدولية في OSIA. ندعم المصانع وشركات الأدوية في الجاهزية لـ GMP وبناء أنظمة الجودة واليقظة الدوائية. يسعدنا مشاركة أداة تقييم ذاتي أولية لفريق الجودة، وإن كان مناسبًا ننسق لقاءً تعريفيًا قصيرًا مع مسؤول ضمان الجودة.',
    healthcare: 'مرحبًا، نتواصل معكم من قسم الاستشارات في OSIA. ندعم المستشفيات والمراكز الصحية في تطوير الجودة وسلامة المرضى ومكافحة العدوى بمخرجات قابلة للمتابعة. يسعدنا مشاركة أداة تقييم أولية، أو ترتيب لقاء قصير مع مسؤول الجودة.',
    schools: 'مرحبًا، نقدم في OSIA خدمات بناء المناهج وتطوير الأداء المدرسي وتدريب المعلمين. لدينا أداة فحص أولية لجودة المنهج والمدرسة، ويسعدنا إرسالها أو ترتيب لقاء للتعرف على احتياجاتكم.',
    special_ed: 'مرحبًا، نقدم في OSIA خدمات تأسيس وتطوير مراكز التربية الخاصة والتدخل المبكر وأنظمة الخطط الفردية IEP. لدينا قائمة تأسيس وجودة أولية، ويسعدنا إرسالها أو ترتيب لقاء قصير مع إدارة المركز.',
    quality: 'مرحبًا، نتواصل معكم من قسم الاستشارات في OSIA. ندعم المؤسسات في بناء أنظمة الجودة والأدوار والمؤشرات الواضحة. يسعدنا ترتيب لقاء تعريفي قصير للتعرف على احتياجاتكم.',
    food_cosmetic: 'مرحبًا، نتواصل معكم من قسم الاستشارات في OSIA. ندعم مصانع الغذاء والتجميل في تقييم أنظمة الجودة وسلامة الغذاء وتدريب الكادر. يسعدنا ترتيب لقاء تعريفي قصير.',
    other: 'مرحبًا، نتواصل معكم من قسم الاستشارات في OSIA. يسعدنا ترتيب لقاء تعريفي قصير للتعرف على احتياجات مؤسستكم.'
  },
  // مصادر الداتا الرسمية (القسم 9 من الخطة) — روابط بحث للوصول للدليل الرسمي
  sources: [
    { c: 'الأردن', n: 'JAPM — دليل أعضاء اتحاد منتجي الأدوية', s: 'pharma', q: 'JAPM Jordanian Association of Pharmaceutical Manufacturers members' },
    { c: 'الأردن', n: 'JAS-AU — دليل الجهات المعتمدة (مختبرات طبية، فحص، معايرة)', s: 'labs', q: 'JAS-AU Jordan accreditation accredited laboratories directory' },
    { c: 'الأردن', n: 'HCAC — المؤسسات المعتمدة (مستشفيات ومختبرات)', s: 'healthcare', q: 'HCAC Jordan accredited organizations list' },
    { c: 'الأردن', n: 'وزارة التربية والتعليم — بيانات المدارس الخاصة', s: 'schools', q: 'وزارة التربية والتعليم الأردن المدارس الخاصة استعلام' },
    { c: 'الأردن', n: 'بوابة البيانات المفتوحة — بيانات المدارس (قديم 2018، للتحقق فقط)', s: 'schools', q: 'Jordan open data portal schools dataset' },
    { c: 'الأردن', n: 'المجلس الأعلى لحقوق الأشخاص ذوي الإعاقة — خارطة الجهات', s: 'special_ed', q: 'المجلس الأعلى لحقوق الأشخاص ذوي الإعاقة خارطة الجهات' },
    { c: 'السعودية', n: 'SFDA — قائمة المنشآت المرخصة', s: 'pharma', q: 'SFDA licensed establishments list' },
    { c: 'السعودية', n: 'SAAC — الجهات المعتمدة', s: 'labs', q: 'SAAC Saudi accreditation center accredited bodies' },
    { c: 'الإمارات', n: 'EIAC — دليل الاعتماد', s: 'labs', q: 'EIAC accreditation directory UAE' },
    { c: 'الإمارات', n: 'KHDA — مراكز الطفولة المبكرة في دبي', s: 'early_childhood', q: 'KHDA early childhood centres Dubai directory' },
    { c: 'الإمارات', n: 'KHDA — دليل المدارس في دبي', s: 'schools', q: 'KHDA Dubai schools directory' },
    { c: 'الإمارات', n: 'DHA — سجل المنشآت الطبية في دبي', s: 'healthcare', q: 'DHA Sheryan medical facilities directory Dubai' },
    { c: 'مصر', n: 'EDA — البحث في تراخيص المنشآت', s: 'pharma', q: 'هيئة الدواء المصرية البحث عن المنشآت المرخصة' }
  ],
  // البحث المنظم (القسم 10-أ)
  searches: {
    labs: ['Medical Laboratory', 'IVF Center', 'مختبر طبي', 'توسع مختبر'],
    pharma: ['Pharmaceutical Manufacturer', 'مصنع أدوية جديد', 'Quality Manager vacancy pharma'],
    healthcare: ['Hospital', 'Day Surgery Center', 'مستشفى خاص'],
    early_childhood: ['Montessori Nursery', 'تأسيس حضانة', 'روضة أطفال'],
    schools: ['International School', 'مدرسة خاصة جديدة'],
    special_ed: ['Special Education Center', 'Autism Center', 'افتتاح مركز تأهيل'],
    quality: ['ISO 9001 consultancy need', 'Quality Manager vacancy'],
    food_cosmetic: ['Food Factory', 'Cosmetics Manufacturer', 'مصنع أغذية'], other: []
  }
};
const csSector = k => CS.sector[k] || k || '—';
const csDomain = u => (u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[\/?#]/)[0].trim();
const csKey = r => (String(r.name || '').trim().toLowerCase().replace(/\s+/g, ' ') + '|' + String(r.country || '').trim().toLowerCase());
const csGrade = g => g ? `<span class="badge ${g === 'A' ? 'b-ok' : g === 'B' ? 'b-orange' : ''}">${g}</span>` : '—';
const csNoAccess = main => { main.innerHTML = '<div class="warn">قسم الاستشارات متاح للإدارة ولمن تُفعَّل له صلاحية الاستشارات من صفحة الموظفين.</div>'; };
const csStage = s => CS.flow.indexOf(s);

function consultForm(acc = {}, after) {
  const isNew = !acc.id;
  const prodList = Object.values(CS.products).flat();
  modal(isNew ? 'مؤسسة جديدة' : 'تعديل بيانات المؤسسة', `
    <label>اسم المؤسسة *<input name="name" required value="${esc(acc.name)}"></label>
    <label>القطاع<select name="sector">${opts(CS.sector, acc.sector || 'labs')}</select></label>
    <label>نوع المؤسسة<input name="org_type" placeholder="مختبر خاص، مصنع، روضة…" value="${esc(acc.org_type)}"></label>
    <label>الدولة<input name="country" value="${esc(acc.country || 'الأردن')}"></label>
    <label>المدينة<input name="city" value="${esc(acc.city)}"></label>
    <label>الموقع الرسمي<input name="website" dir="ltr" placeholder="https://" value="${esc(acc.website)}"></label>
    <label>رقم العمل العام<input name="phone" dir="ltr" value="${esc(acc.phone)}"></label>
    <label>البريد المؤسسي<input name="email" type="email" dir="ltr" value="${esc(acc.email)}"></label>
    <label>المسؤول / القسم (المنشور مهنيًا)<input name="contact_name" value="${esc(acc.contact_name)}"></label>
    <label>المسمى الوظيفي<input name="contact_title" list="csRoles" value="${esc(acc.contact_title)}"></label>
    <label>مصدر البيانات<input name="source" placeholder="JAS-AU، خرائط Google، موقع المؤسسة…" value="${esc(acc.source)}"></label>
    <label>رابط المصدر<input name="source_url" dir="ltr" value="${esc(acc.source_url)}"></label>
    <label>تاريخ التحقق<input type="date" name="verified_at" value="${esc(acc.verified_at || '')}"></label>
    <label>المنتج المناسب<input name="product" list="csProducts" value="${esc(acc.product)}"></label>
    <label class="full">إشارة الحاجة<input name="need_signal" placeholder="توسع، مشروع معلن، وظيفة Quality Manager شاغرة…" value="${esc(acc.need_signal)}"></label>
    <label>المسؤول الداخلي<select name="owner_id">${staffOpts(acc.owner_id || S.me.id)}</select></label>
    <label>موعد المتابعة<input type="date" name="next_follow_up" value="${esc(acc.next_follow_up || '')}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(acc.notes)}</textarea></label>
    <datalist id="csProducts">${prodList.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <datalist id="csRoles">${[...new Set(Object.values(CS.roles).join('،').split('،').map(x => x.trim()).filter(x => x && x !== '—'))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>`,
  async f => {
    if (f.website && !/^https?:\/\//i.test(f.website)) f.website = 'https://' + f.website;
    if (isNew) {
      const dom = csDomain(f.website);
      const { data: ex } = await sb.from('consult_accounts').select('id,name,country,website').ilike('name', f.name).limit(20);
      const dup = (ex || []).find(r => csKey(r) === csKey(f) || (dom && csDomain(r.website) === dom));
      let dup2 = null;
      if (!dup && dom) { const { data } = await sb.from('consult_accounts').select('id,name').ilike('website', `%${dom}%`).limit(1); dup2 = (data || [])[0]; }
      const d = dup || dup2;
      if (d && !confirm(`هذه المؤسسة موجودة مسبقًا: «${d.name}». هل تريد إضافتها مرة أخرى؟`)) return false;
      if (f.verified_at) f.status = 'verified';
      const { data, error } = await sb.from('consult_accounts').insert(f).select('id').single();
      if (fail(error)) return false;
      toast('تمت إضافة المؤسسة');
      location.hash = '#/consult/' + data.id;
    } else {
      f.updated_at = new Date().toISOString();
      const { error } = await sb.from('consult_accounts').update(f).eq('id', acc.id);
      if (fail(error)) return false;
      toast('تم الحفظ');
      after ? after() : route();
    }
  });
}

async function viewConsult(main) {
  if (!canConsult()) return csNoAccess(main);
  const F = JSON.parse(sessionStorage.getItem('csFilters') || '{}');
  const { data: all, error } = await sb.from('consult_accounts')
    .select('id,code,name,country,city,sector,org_type,website,phone,email,contact_name,contact_title,source,source_url,verified_at,product,need_signal,score,grade,status,contract_type,deal_value_usd,last_contact_at,next_follow_up,owner_id,notes,created_at')
    .order('created_at', { ascending: false }).limit(5000);
  if (fail(error)) return;
  const rows0 = all || [];
  const t = today();
  const reached = s => rows0.filter(r => csStage(r.status) >= csStage(s)).length;
  const kp = [
    ['مؤسسات متحققة', reached('verified'), 300], ['فرص مؤهلة', reached('qualified'), 100],
    ['اجتماعات', reached('meeting'), 20], ['عروض فنية ومالية', reached('proposal'), 8], ['عقود / تقييمات مدفوعة', reached('contract'), 2]
  ];
  const due = rows0.filter(r => r.next_follow_up && r.next_follow_up <= t && !CS.closed.includes(r.status)).length;
  const countries = [...new Set(rows0.map(r => r.country).filter(Boolean))].sort();
  main.innerHTML = `<div class="head"><h1>🏢 الاستشارات — المؤسسات</h1>
    <div class="actions"><a class="btn" href="#/consult/sources">📚 مصادر الداتا</a><button class="btn" id="tpl">⬇️ نموذج Excel</button><button class="btn" id="imp">⬆️ استيراد Excel</button><button class="btn" id="csv">تصدير</button><button class="btn primary" id="add">+ مؤسسة</button></div></div>
    <h3 class="muted" style="margin:6px 0">مؤشرات أول 90 يومًا (مستهدفات تجريبية من الخطة)</h3>
    <div class="grid k4">${kp.map(([l, n, g]) => `<div class="kpi"><div class="n">${n} <small class="muted">/ ${g}</small></div><div class="l">${l}</div><div class="bar"><span class="${n >= g ? 'full' : ''}" style="width:${Math.min(100, Math.round(100 * n / g))}%"></span></div></div>`).join('')}
      <div class="kpi ${due ? 'red' : ''}"><div class="n">${due}</div><div class="l">متابعات مستحقة اليوم</div></div></div>
    <div class="filters">
      <input id="q" placeholder="بحث بالاسم أو الموقع أو الرقم" value="${esc(F.q)}">
      <select id="fs">${opts(CS.sector, F.sector, 'كل القطاعات')}</select>
      <select id="fc"><option value="">كل الدول</option>${countries.map(c => `<option ${c === F.country ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="fst">${opts(CS.status, F.status, 'كل الحالات')}<option value="open" ${F.status === 'open' ? 'selected' : ''}>المفتوحة فقط</option></select>
      <select id="fg"><option value="">كل التقييمات</option>${['A', 'B', 'C'].map(g => `<option ${g === F.grade ? 'selected' : ''}>${g}</option>`).join('')}</select>
      <select id="fo">${staffOpts(F.owner, 'كل المسؤولين')}</select>
      <label class="chk"><input type="checkbox" id="fdue" ${F.due ? 'checked' : ''}> مستحقة المتابعة</label>
    </div><div id="list"></div>`;
  let rows = [];
  const draw = () => {
    const f = { q: $('#q').value.trim().toLowerCase(), sector: $('#fs').value, country: $('#fc').value, status: $('#fst').value, grade: $('#fg').value, owner: $('#fo').value, due: $('#fdue').checked };
    sessionStorage.setItem('csFilters', JSON.stringify(f));
    rows = rows0.filter(r => (!f.sector || r.sector === f.sector) && (!f.country || r.country === f.country) &&
      (!f.status || (f.status === 'open' ? !CS.closed.includes(r.status) && r.status !== 'postponed' : r.status === f.status)) &&
      (!f.grade || r.grade === f.grade) && (!f.owner || r.owner_id === f.owner) &&
      (!f.due || (r.next_follow_up && r.next_follow_up <= t && !CS.closed.includes(r.status))) &&
      (!f.q || [r.name, r.website, r.phone, r.email, r.code, r.city].join(' ').toLowerCase().includes(f.q)));
    $('#list').innerHTML = `<p class="muted">عدد النتائج: ${rows.length}</p>` + table([
      { t: 'المؤسسة', f: r => `<a href="#/consult/${r.id}">${esc(r.name)}</a><br><span class="muted">${esc(r.code)}${r.org_type ? ' — ' + esc(r.org_type) : ''}</span>` },
      { t: 'القطاع', f: r => esc(csSector(r.sector)) },
      { t: 'الدولة', f: r => esc([r.country, r.city].filter(Boolean).join(' — ') || '—') },
      { t: 'التقييم', f: r => csGrade(r.grade) + ` <span class="muted">${r.score}/10</span>` },
      { t: 'الحالة', f: r => badge(CS.status, r.status) },
      { t: 'المنتج المناسب', f: r => esc(r.product || '—') },
      { t: 'المتابعة', f: r => r.next_follow_up ? `<span class="${r.next_follow_up < t && !CS.closed.includes(r.status) ? 'badge b-bad' : ''}">${esc(r.next_follow_up)}</span>` : '—' },
      { t: 'المسؤول', f: r => esc(staffName(r.owner_id)) }
    ], rows, r => '#/consult/' + r.id);
    bindRowLinks($('#list'));
  };
  $('#q').addEventListener('input', draw);
  $$('.filters select, #fdue', main).forEach(el => el.addEventListener('change', draw));
  $('#add').onclick = () => consultForm();
  $('#tpl').onclick = () => csvDownload('OSIA-consult-template.csv', CS_IMPORT_COLS.map(c => c[0]), [
    ['مختبر المثال الطبي', 'الأردن', 'عمّان', 'المختبرات الطبية والتخصصية', 'مختبر خاص', 'https://example.com', '+96260000000', 'info@example.com', 'قسم الجودة', 'Quality Manager', 'JAS-AU', 'https://…', 'ISO Readiness Program', 'توسع بفرع جديد', '']
  ]);
  $('#imp').onclick = () => consultImport(rows0);
  $('#csv').onclick = () => csvDownload(`osia-consult-${t}.csv`,
    ['الرمز', ...CS_IMPORT_COLS.map(c => c[0]), 'التقييم', 'النقاط', 'الحالة', 'نوع التعاقد', 'القيمة $', 'تاريخ التحقق', 'آخر تواصل', 'المتابعة القادمة', 'المسؤول'],
    rows.map(r => [r.code, ...CS_IMPORT_COLS.map(c => c[1] === 'sector' ? csSector(r.sector) : r[c[1]]), r.grade, r.score, CS.status[r.status], CS.contract[r.contract_type] || '', r.deal_value_usd, r.verified_at, fdt(r.last_contact_at), r.next_follow_up, staffName(r.owner_id)]));
  draw();
}

// أعمدة الاستيراد: [عنوان عربي، الحقل، أسماء بديلة]
const CS_IMPORT_COLS = [
  ['اسم المؤسسة', 'name', ['name', 'organization', 'company', 'الاسم', 'المؤسسة', 'الشركة']],
  ['الدولة', 'country', ['country', 'البلد']],
  ['المدينة', 'city', ['city']],
  ['القطاع', 'sector', ['sector']],
  ['نوع المؤسسة', 'org_type', ['type', 'org type', 'النوع']],
  ['الموقع الرسمي', 'website', ['website', 'site', 'url', 'الموقع']],
  ['رقم العمل', 'phone', ['phone', 'tel', 'الهاتف', 'رقم الهاتف']],
  ['البريد المؤسسي', 'email', ['email', 'e-mail', 'البريد', 'الايميل', 'الإيميل']],
  ['المسؤول / القسم', 'contact_name', ['contact', 'contact name', 'المسؤول']],
  ['المسمى الوظيفي', 'contact_title', ['title', 'job title', 'المسمى']],
  ['المصدر', 'source', ['source', 'مصدر البيانات']],
  ['رابط المصدر', 'source_url', ['source url', 'source link']],
  ['المنتج المناسب', 'product', ['product', 'المنتج', 'الخدمة']],
  ['إشارة الحاجة', 'need_signal', ['need', 'signal', 'الحاجة']],
  ['ملاحظات', 'notes', ['notes', 'note', 'ملاحظة']]
];
const csNorm = s => String(s || '').trim().toLowerCase().replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ');

function consultImport(existing) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    toast('جارٍ قراءة الملف…');
    try { await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'); }
    catch { toast('تعذر تحميل قارئ Excel', true); return; }
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const raw = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    if (!raw.length) { toast('الملف فارغ', true); return; }
    // ربط عناوين الأعمدة بالحقول
    const heads = Object.keys(raw[0]);
    const map = {};
    heads.forEach(h => {
      const n = csNorm(h);
      const c = CS_IMPORT_COLS.find(([ar, key, alts]) => csNorm(ar) === n || key === n || alts.some(a => csNorm(a) === n));
      if (c && !Object.values(map).includes(c[1])) map[h] = c[1];
    });
    if (!Object.values(map).includes('name')) { toast('لم أجد عمود «اسم المؤسسة» في الملف. نزّل النموذج واستخدم نفس العناوين.', true); return; }
    const secByLabel = {}; Object.entries(CS.sector).forEach(([k, v]) => { secByLabel[csNorm(v)] = k; secByLabel[k] = k; });
    const keys = new Set(existing.map(csKey)), doms = new Set(existing.map(r => csDomain(r.website)).filter(Boolean));
    const add = [], dups = [];
    raw.forEach(r => {
      const o = {};
      Object.entries(map).forEach(([h, k]) => { const v = String(r[h] ?? '').trim(); if (v) o[k] = v; });
      if (!o.name) return;
      if (o.sector) { const n = csNorm(o.sector); o.sector = secByLabel[n] || Object.entries(secByLabel).find(([l]) => l && n && (l.includes(n) || n.includes(l)))?.[1] || 'other'; }
      if (o.website && !/^https?:\/\//i.test(o.website)) o.website = 'https://' + o.website;
      const d = csDomain(o.website);
      if (keys.has(csKey(o)) || (d && doms.has(d))) { dups.push(o.name); return; }
      keys.add(csKey(o)); if (d) doms.add(d);
      o.owner_id = S.me.id;
      add.push(o);
    });
    const unmapped = heads.filter(h => !map[h]);
    if (!confirm(`الملف فيه ${raw.length} صفًا:\n• ${add.length} مؤسسة جديدة ستُضاف\n• ${dups.length} مكررة ستُتجاهل${unmapped.length ? `\n• أعمدة غير معروفة تُتجاهل: ${unmapped.join('، ')}` : ''}\n\nمتابعة؟`)) return;
    let done = 0;
    for (let i = 0; i < add.length; i += 200) {
      const { error } = await sb.from('consult_accounts').insert(add.slice(i, i + 200));
      if (fail(error)) break;
      done += Math.min(200, add.length - i);
    }
    toast(`تم استيراد ${done} مؤسسة`);
    route();
  };
  inp.click();
}

async function viewConsultAccount(main, id) {
  if (!canConsult()) return csNoAccess(main);
  const [{ data: a, error }, { data: acts }] = await Promise.all([
    sb.from('consult_accounts').select('*').eq('id', id).single(),
    sb.from('consult_activities').select('*').eq('account_id', id).order('created_at', { ascending: false })
  ]);
  if (fail(error)) return;
  const dnc = a.status === 'do_not_contact';
  const msg = (CS.msg[a.sector] || CS.msg.other);
  const phoneDigits = String(a.phone || '').replace(/[^\d]/g, '');
  const scoreSel = (name, max, v) => `<select data-score="${name}">${Array.from({ length: max + 1 }, (_, i) => `<option ${i === v ? 'selected' : ''}>${i}</option>`).join('')}</select>`;
  main.innerHTML = `<div class="head"><h1>${esc(a.name)} ${badge(CS.status, a.status)} ${csGrade(a.grade)}</h1>
    <div class="actions"><a class="btn" href="#/consult">← المؤسسات</a><button class="btn" id="edit">تعديل</button>${canVerify() ? '<button class="btn danger" id="del">حذف</button>' : ''}</div></div>
    ${dnc ? '<div class="warn"><b>لا يريد التواصل.</b> احترم الطلب: لا رسائل ولا اتصالات.</div>' : ''}
  <div class="grid c2">
    <div class="card"><dl class="dl">
      <dt>الرمز</dt><dd>${esc(a.code)}</dd>
      <dt>القطاع</dt><dd>${esc(csSector(a.sector))}${a.org_type ? ' — ' + esc(a.org_type) : ''}</dd>
      <dt>الدولة / المدينة</dt><dd>${esc([a.country, a.city].filter(Boolean).join(' — ') || '—')}</dd>
      <dt>الموقع</dt><dd>${a.website ? `<a href="${esc(a.website)}" target="_blank" rel="noopener" dir="ltr">${esc(csDomain(a.website))}</a>` : '—'}</dd>
      <dt>رقم العمل</dt><dd dir="ltr" style="text-align:right">${esc(a.phone || '—')}</dd>
      <dt>البريد</dt><dd dir="ltr" style="text-align:right">${esc(a.email || '—')}</dd>
      <dt>المسؤول</dt><dd>${esc([a.contact_name, a.contact_title].filter(Boolean).join(' — ') || '—')}<br><span class="muted">أصحاب القرار عادة: ${esc(CS.roles[a.sector] || '—')}</span></dd>
      <dt>المصدر</dt><dd>${esc(a.source || '—')} ${a.source_url ? `<a href="${esc(a.source_url)}" target="_blank" rel="noopener">رابط</a>` : ''} ${a.verified_at ? `<span class="badge b-ok">تحقق ${esc(a.verified_at)}</span>` : '<span class="badge b-orange">لم يُتحقق</span>'}</dd>
      <dt>المنتج المناسب</dt><dd>${esc(a.product || '—')}</dd>
      <dt>إشارة الحاجة</dt><dd>${esc(a.need_signal || '—')}</dd>
      <dt>التعاقد</dt><dd>${esc(CS.contract[a.contract_type] || '—')}${a.deal_value_usd ? ' — ' + money(a.deal_value_usd) : ''}</dd>
      <dt>المسؤول الداخلي</dt><dd>${esc(staffName(a.owner_id))}</dd>
      <dt>آخر تواصل</dt><dd>${esc(fdt(a.last_contact_at))}</dd>
      <dt>المتابعة القادمة</dt><dd>${esc(a.next_follow_up || '—')}</dd>
      <dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(a.notes || '—')}</dd></dl>
    </div>
    <div>
      <div class="card"><h3>تقييم الفرصة: ${a.score}/10 ${csGrade(a.grade)}</h3>
        <div class="f" style="grid-template-columns:1fr 1fr">
          <label>ملاءمة القطاع والخدمة (0–3)${scoreSel('score_fit', 3, a.score_fit)}</label>
          <label>إشارة احتياج حقيقية (0–3)${scoreSel('score_need', 3, a.score_need)}</label>
          <label>الوصول عبر قناة مؤسسية (0–2)${scoreSel('score_access', 2, a.score_access)}</label>
          <label>جاهزية واهتمام بعد التواصل (0–2)${scoreSel('score_interest', 2, a.score_interest)}</label>
        </div><p class="muted">8–10 = A، 5–7 = B، 0–4 = C. لا تُقيّم حالة منشأة تنظيمية دون أدلة.</p></div>
      <div class="card"><h3>تسجيل تواصل / تحديث</h3>
        <form class="f" id="actForm">
          <label>القناة<select name="channel">${opts(CS.channel, 'email')}</select></label>
          <label>الحالة بعده<select name="new_status">${opts(CS.status, a.status === 'new' || a.status === 'verified' || a.status === 'qualified' ? 'first_contact' : a.status)}</select></label>
          <label>المتابعة القادمة<input type="date" name="next_follow_up" value="${esc(addDays(today(), 6))}"></label>
          <label>نوع التعاقد<select name="contract_type">${opts(CS.contract, a.contract_type, '—')}</select></label>
          <label>قيمة العرض/العقد $<input type="number" step="any" name="deal_value_usd" value="${esc(a.deal_value_usd ?? '')}"></label>
          <label class="full">ماذا حدث؟<input name="result" placeholder="أُرسلت قائمة التقييم، طلبوا لقاء الأسبوع القادم…"></label>
          <label class="full">ملاحظات<textarea name="notes"></textarea></label>
          <div class="full"><button class="btn primary">حفظ</button></div>
        </form><p class="muted">القاعدة: رسالة واحدة مخصصة ثم متابعة محدودة خلال 5–7 أيام عمل، والتوقف فور الرفض.</p></div>
    </div>
  </div>
  ${dnc ? '' : `<div class="card"><h3>الرسالة الأولى (${esc(csSector(a.sector))})</h3>
    <p style="white-space:pre-wrap" id="msgTxt">${esc(msg)}</p>
    <div class="actions"><button class="btn" id="cpy">📋 نسخ</button>
      ${a.email ? `<a class="btn" href="mailto:${esc(a.email)}?subject=${encodeURIComponent('OSIA International Consultancy')}&body=${encodeURIComponent(msg)}">✉️ بريد</a>` : ''}
      ${phoneDigits ? `<a class="btn green" ${waTarget()} href="${esc(waLink('+' + phoneDigits, msg))}">واتساب</a>` : ''}</div></div>`}
  <h2>سجل التواصل (${(acts || []).length})</h2>
  ${table([
    { t: 'التاريخ', f: r => esc(fdt(r.created_at)) },
    { t: 'القناة', f: r => esc(CS.channel[r.channel] || r.channel) },
    { t: 'ماذا حدث', f: r => esc(r.result || '') + (r.notes ? `<br><span class="muted">${esc(r.notes)}</span>` : '') },
    { t: 'الحالة', f: r => r.new_status ? badge(CS.status, r.new_status) : '—' },
    { t: 'المتابعة', f: r => esc(r.next_follow_up || '—') },
    { t: 'بواسطة', f: r => esc(staffName(r.by_id)) }
  ], acts || [])}`;
  $('#edit').onclick = () => consultForm(a);
  if ($('#del')) $('#del').onclick = async () => {
    if (!confirm(`حذف «${a.name}» وكل سجل التواصل معها؟`)) return;
    const { error: e } = await sb.from('consult_accounts').delete().eq('id', id);
    if (fail(e)) return;
    toast('تم الحذف'); location.hash = '#/consult';
  };
  $$('[data-score]', main).forEach(s => s.onchange = async () => {
    const { error: e } = await sb.from('consult_accounts').update({ [s.dataset.score]: Number(s.value), updated_at: new Date().toISOString() }).eq('id', id);
    if (!fail(e)) route();
  });
  if ($('#cpy')) $('#cpy').onclick = async () => { try { await navigator.clipboard.writeText(msg); toast('تم النسخ'); } catch { toast('تعذر النسخ', true); } };
  $('#actForm').onsubmit = async e => {
    e.preventDefault();
    const f = formData(e.target);
    const ct = f.contract_type, dv = f.deal_value_usd;
    delete f.contract_type; delete f.deal_value_usd;
    f.account_id = id;
    if (f.new_status === a.status) f.new_status = null;
    const { error: e1 } = await sb.from('consult_activities').insert(f);
    if (fail(e1)) return;
    if ((ct || null) !== (a.contract_type || null) || (dv == null ? null : Number(dv)) !== (a.deal_value_usd == null ? null : Number(a.deal_value_usd))) {
      const { error: e2 } = await sb.from('consult_accounts').update({ contract_type: ct || null, deal_value_usd: dv == null ? null : Number(dv) }).eq('id', id);
      if (fail(e2)) return;
    }
    toast('تم الحفظ'); route();
  };
}

function viewConsultSources(main) {
  if (!canConsult()) return csNoAccess(main);
  const g = q => 'https://www.google.com/search?q=' + encodeURIComponent(q);
  const m = q => 'https://www.google.com/maps/search/' + encodeURIComponent(q);
  main.innerHTML = `<div class="head"><h1>📚 مصادر الداتا المجانية</h1><a class="btn" href="#/consult">← المؤسسات</a></div>
    <div class="ok-box">الهدف بناء قاعدة مؤسسات موثقة ومصنفة، لا شراء قوائم أرقام. سجّل لكل مؤسسة <b>مصدرها وتاريخ التحقق</b>، واستخدم قنوات العمل العامة فقط. لا أرقام شخصية، ولا أرقام أسر أو أطفال أو مرضى.</div>
    <h2>1) الأدلة الرسمية</h2>
    ${table([
      { t: 'الدولة', f: r => esc(r.c) }, { t: 'الدليل', f: r => esc(r.n) }, { t: 'القطاع', f: r => esc(csSector(r.s)) },
      { t: '', f: r => `<a class="btn sm" target="_blank" rel="noopener" href="${g(r.q)}">🔎 افتح</a>` }
    ], CS.sources)}
    <p class="muted">الدليل يفيد في معرفة السوق والمجال؛ لا نستنتج من غياب جهة عن دليلٍ أنها مخالفة.</p>
    <h2>2) البحث المنظم في خرائط Google ولينكدإن</h2>
    <div class="filters"><select id="ss">${opts(CS.sector, 'labs')}</select><input id="city" placeholder="المدينة، مثل: عمّان، الرياض، دبي" value="عمّان"></div>
    <div id="sq"></div>
    <p class="muted">خرائط Google: سجّل قنوات العمل العامة يدويًا (الاسم، رقم العمل، الموقع) بعد التحقق من موقع المؤسسة الرسمي، وفق شروط المنصة. لينكدإن: تتبّع صفحات المؤسسات وإعلانات التوظيف والتوسع كإشارة حاجة، دون كشط بيانات شخصية.</p>
    <h2>3) أصحاب القرار حسب القطاع</h2>
    ${table([{ t: 'القطاع', f: r => esc(csSector(r[0])) }, { t: 'صاحب القرار الوظيفي', f: r => esc(r[1]) }, { t: 'منتجات مقترحة', f: r => esc((CS.products[r[0]] || []).join('، ')) }],
      Object.entries(CS.roles).filter(([k]) => k !== 'other'))}`;
  const drawQ = () => {
    const s = $('#ss').value, c = $('#city').value.trim();
    $('#sq').innerHTML = (CS.searches[s] || []).map(q => `<div style="margin:4px 0"><b>${esc(q)}${c ? ' — ' + esc(c) : ''}</b>
      <a class="btn sm" target="_blank" rel="noopener" href="${m(q + (c ? ' ' + c : ''))}">🗺️ خرائط Google</a>
      <a class="btn sm" target="_blank" rel="noopener" href="${g(q + (c ? ' ' + c : ''))}">🔎 Google</a>
      <a class="btn sm" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(q + (c ? ' ' + c : ''))}">in لينكدإن</a></div>`).join('') || '<p class="muted">لا اقتراحات لهذا القطاع.</p>';
  };
  $('#ss').onchange = drawQ; $('#city').oninput = drawQ; drawQ();
}

/* ---------------------------------------------------------------------
   📌 المهام المطلوبة: الإدارة تكلّف الموظف، والموظف يشطب عند الإنجاز
   --------------------------------------------------------------------- */
const TT = { repeat: { none: 'مرة واحدة', daily: 'كل يوم', weekly: 'كل أسبوع', monthly: 'كل شهر' } };
const ttDue = t => {
  if (!t.due_date) return '<span class="muted">بدون موعد</span>';
  const d = Math.round((new Date(t.due_date + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
  const txt = d === 0 ? 'اليوم' : d === 1 ? 'غدًا' : d === -1 ? 'أمس' : d < 0 ? `متأخرة ${-d} يوم` : `بعد ${d} يوم`;
  const cls = d < 0 ? 'b-bad' : d === 0 ? 'b-waiting' : 'b-ok';
  return `<span class="badge ${cls}">${txt} · ${esc(t.due_date)}</span>`;
};
const ttSort = (a, b) => (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
function ttCard(t, showWho) {
  const late = t.due_date && t.due_date < today() && t.status === 'open';
  return `<div class="tt-card ${t.status === 'done' ? 'done' : ''} ${late ? 'late' : ''} ${t.priority === 'high' ? 'high' : ''}">
    <button class="tt-check" data-ttdone="${t.id}" title="${t.status === 'done' ? 'إرجاعها مفتوحة' : 'تمّت'}">${t.status === 'done' ? '✓' : ''}</button>
    <div class="tt-body">
      <div class="tt-title">${t.priority === 'high' ? '🔴 ' : ''}${esc(t.title)}</div>
      ${t.details ? `<div class="tt-det">${esc(t.details).replace(/\n/g, '<br>')}</div>` : ''}
      <div class="tt-meta">${ttDue(t)}${t.repeat !== 'none' ? ` <span class="badge">🔁 ${TT.repeat[t.repeat]}</span>` : ''}
        ${showWho ? ` <span class="muted">· ${esc(staffName(t.assigned_to))}</span>` : ''}
        ${(t.requested_by || t.created_by) && (t.requested_by || t.created_by) !== t.assigned_to ? ` <span class="badge">طلبها: ${esc(staffName(t.requested_by || t.created_by))}</span>` : ''}
        ${t.status === 'done' && t.done_at ? ` <span class="muted">· أُنجزت ${esc(fdt(t.done_at))}</span>` : ''}</div>
      ${t.done_note ? `<div class="tt-det">📝 ${esc(t.done_note)}</div>` : ''}
    </div>
    ${isAdmin() || t.created_by === S.me.id ? `<div class="tt-act"><button class="btn sm" data-ttedit="${t.id}">تعديل</button></div>` : ''}
  </div>`;
}
function ttForm(t = {}, after) {
  const admin = isAdmin();
  const people = S.staff.filter(p => p.active);
  modal(t.id ? 'تعديل المهمة' : 'مهمة جديدة', `
    <label class="full">المهمة *<input name="title" required value="${esc(t.title)}" placeholder="مثال: إصدار شهادات دفعة دبلوم التوحد"></label>
    <label class="full">التفاصيل<textarea name="details" rows="3" placeholder="أي معلومة تحتاجها لإنجاز المهمة">${esc(t.details)}</textarea></label>
    ${!admin ? `<label>من طلبها؟<select name="requested_by"><option value="">أنا (تذكير لنفسي)</option>${S.staff.filter(p => p.active && p.role === 'admin').map(p => `<option value="${p.id}" ${t.requested_by === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></label>` : ''}
    ${admin ? `<label>لمن؟ *<select name="assigned_to" required>${people.map(p => `<option value="${p.id}" ${(t.assigned_to || S.ttFor) === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></label>` : ''}
    <label>آخر موعد<input type="date" name="due_date" value="${esc(t.due_date || today())}"></label>
    <label>الأهمية<select name="priority"><option value="normal">عادية</option><option value="high" ${t.priority === 'high' ? 'selected' : ''}>🔴 مهمة جدًا</option></select></label>
    <label>التكرار<select name="repeat">${opts(TT.repeat, t.repeat || 'none')}</select></label>
    ${t.id ? '<div class="full"><button type="button" class="btn sm danger" id="ttDel">حذف المهمة</button></div>' : ''}`,
  async f => {
    if (!admin) f.assigned_to = t.assigned_to || S.me.id;
    else f.requested_by = t.requested_by || S.me.id;
    const { error } = t.id ? await sb.from('team_tasks').update(f).eq('id', t.id) : await sb.from('team_tasks').insert(f);
    if (fail(error)) return false;
    toast(t.id ? 'تم الحفظ' : 'أُضيفت المهمة'); after ? after() : route();
  }, t.id ? 'حفظ' : 'إضافة');
  if ($('#ttDel')) $('#ttDel').onclick = async () => {
    if (!confirm('حذف هذه المهمة؟')) return;
    const { error } = await sb.from('team_tasks').delete().eq('id', t.id);
    if (fail(error)) return;
    $('.modal-bg').remove(); toast('حُذفت المهمة'); after ? after() : route();
  };
}
async function ttToggle(t, after) {
  if (t.status === 'open') {
    modal('✓ تمّت المهمة', `<p class="full"><b>${esc(t.title)}</b></p>
      <label class="full">ملاحظة (اختياري)<textarea name="done_note" rows="2" placeholder="مثال: أرسلت الشهادات على الجروب"></textarea></label>
      ${t.repeat !== 'none' ? `<p class="muted full">هذه مهمة متكررة (${TT.repeat[t.repeat]})، وستظهر نسختها التالية تلقائيًا.</p>` : ''}`,
    async f => {
      const { error } = await sb.from('team_tasks').update({ status: 'done', done_note: f.done_note }).eq('id', t.id);
      if (fail(error)) return false;
      toast('أحسنت! 👏'); after ? after() : route();
    }, 'تمّت ✓');
  } else {
    const { error } = await sb.from('team_tasks').update({ status: 'open' }).eq('id', t.id);
    if (!fail(error)) { after ? after() : route(); }
  }
}
function ttBind(root, list, after) {
  $$('[data-ttdone]', root).forEach(b => b.onclick = e => { e.stopPropagation(); ttToggle(list.find(x => x.id === b.dataset.ttdone), after); });
  $$('[data-ttedit]', root).forEach(b => b.onclick = e => { e.stopPropagation(); ttForm(list.find(x => x.id === b.dataset.ttedit), after); });
}
// في «مهامي اليوم»: مهامي المطلوبة أولًا
async function myTasksBanner(main) {
  const { data, error } = await sb.from('team_tasks').select('*').eq('assigned_to', S.me.id).eq('status', 'open');
  if (error || !data || !data.length) return;
  const list = data.sort(ttSort);
  const late = list.filter(t => t.due_date && t.due_date <= today()).length;
  const box = document.createElement('div');
  box.className = 'tt-banner';
  box.innerHTML = `<div class="tt-bh"><b>📌 مهامك المطلوبة (${list.length})</b>${late ? ` <span class="badge b-bad">${late} موعدها اليوم أو فات</span>` : ''} <a class="btn sm" href="#/tasks">عرض الكل</a></div>
    ${list.slice(0, 5).map(t => ttCard(t, false)).join('')}`;
  main.prepend(box);
  ttBind(box, list);
}
async function viewTasks(main) {
  const admin = isAdmin();
  const show = S.ttShow || 'open';
  if (admin && S.ttFor === undefined) S.ttFor = '';
  let q = sb.from('team_tasks').select('*').order('due_date', { ascending: true, nullsFirst: false });
  if (!admin) q = q.eq('assigned_to', S.me.id);
  else if (S.ttFor) q = q.eq('assigned_to', S.ttFor);
  if (show === 'open') q = q.eq('status', 'open');
  else q = q.eq('status', 'done').gte('done_at', addDays(today(), -30));
  const { data, error } = await q;
  if (error) { main.innerHTML = `<div class="warn">جدول المهام غير موجود بعد. شغّل ملف supabase/22_team_tasks.sql<br><small>${esc(error.message)}</small></div>`; return; }
  const list = (data || []).sort(show === 'open' ? ttSort : (a, b) => String(b.done_at).localeCompare(String(a.done_at)));
  const people = S.staff.filter(p => p.active);
  let body = '';
  if (!list.length) body = `<div class="empty">${show === 'open' ? '🎉 لا توجد مهام مفتوحة' : 'لم تُنجز مهام خلال آخر 30 يومًا'}</div>`;
  else if (admin && !S.ttFor) {
    const by = {}; list.forEach(t => (by[t.assigned_to] ||= []).push(t));
    body = Object.entries(by).map(([uid, ts]) => `<h2 style="margin-top:16px">${esc(staffName(uid))} <span class="muted" style="font-size:14px">(${ts.length})</span></h2>${ts.map(t => ttCard(t, false)).join('')}`).join('');
  } else body = list.map(t => ttCard(t, false)).join('');
  const open = show === 'open' ? list : [];
  const late = open.filter(t => t.due_date && t.due_date < today()).length;
  const todayN = open.filter(t => t.due_date === today()).length;
  main.innerHTML = `<div class="head"><h1>📌 المهام المطلوبة</h1>
    <div class="actions"><button class="btn primary" id="ttAdd">+ ${admin ? 'مهمة جديدة' : 'إضافة مهمة'}</button></div></div>
    <p class="muted">${admin ? 'أضف مهمة لأي موظف بموعدها. تظهر له في أعلى «مهامي اليوم» حتى يشطبها، وتعرف هنا متى أنجزها.' : 'هذه المهام المطلوبة منك. إذا طلبت منك الإدارة شيئًا بالهاتف فأضفه من «+ إضافة مهمة» واختر من طلبها. اضغط الدائرة ⭕ عند الإنجاز، والمهام الحمراء موعدها فات.'}</p>
    <div class="filters">
      ${admin ? `<select id="ttFor"><option value="">كل الموظفين</option>${people.map(p => `<option value="${p.id}" ${S.ttFor === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select>` : ''}
      <select id="ttShow"><option value="open">المفتوحة</option><option value="done" ${show === 'done' ? 'selected' : ''}>المُنجزة (آخر 30 يومًا)</option></select></div>
    ${show === 'open' ? `<div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${open.length}</div><div class="l">مهام مفتوحة</div></div>
      <div class="kpi orange"><div class="n">${todayN}</div><div class="l">موعدها اليوم</div></div>
      <div class="kpi ${late ? 'red' : 'green'}"><div class="n">${late}</div><div class="l">متأخرة</div></div></div>` : ''}
    <div id="ttList">${body}</div>`;
  if ($('#ttFor')) $('#ttFor').onchange = e => { S.ttFor = e.target.value; route(); };
  $('#ttShow').onchange = e => { S.ttShow = e.target.value; route(); };
  $('#ttAdd').onclick = () => ttForm({});
  ttBind(main, list);
}

/* ---------------------------------------------------------------------
   ↪️ الطلاب المحوّلون (للإدارة فقط): كل طالب حوّله موظف لآخر، ومن اتصل به
   --------------------------------------------------------------------- */
async function handedBadge() {
  if (!isAdmin()) return;
  const { data } = await sb.from('leads').select('id,status,handed_at,last_contact_at').not('handed_at', 'is', null).gte('handed_at', addDays(today(), -60));
  const n = (data || []).filter(handoffPending).length;
  const a = $('.sidebar nav a[href="#/admin/handed"]');
  if (a) { const old = $('.nb', a); if (old) old.remove(); if (n) a.insertAdjacentHTML('beforeend', ` <span class="nb">${n}</span>`); }
}
async function viewHanded(main) {
  const F = S.handF || (S.handF = { st: 'pending', to: '', days: '30' });
  let q = sb.from('leads').select('id,full_name,phone,program_id,status,owner_id,referred_by,handed_at,last_contact_at,handoff_note,next_follow_up')
    .not('handed_at', 'is', null).order('handed_at', { ascending: false }).limit(1000);
  if (F.days) q = q.gte('handed_at', addDays(today(), -Number(F.days)));
  if (F.to) q = q.eq('owner_id', F.to);
  const { data, error } = await q;
  if (fail(error)) return;
  const all = data || [];
  const pend = all.filter(handoffPending);
  const rows = F.st === 'pending' ? pend : all;
  const enrolled = all.filter(r => r.status === 'enrolled').length;
  const toIds = [...new Set([...S.staff.filter(p => p.active && (p.role === 'sales' || p.id === handoffTarget())).map(p => p.id)])];
  main.innerHTML = `<div class="head"><h1>↪️ الطلاب المحوّلون</h1></div>
    <p class="muted">كل طالب حوّله موظف (مثل نور أو فرح من المسنجر) إلى موظف آخر. الصفحة تظهر للإدارة فقط. الطالب يبقى «لم يُتصل به» حتى يسجّل المستلم متابعة على صفحته.</p>
    <div class="filters">
      <select id="hSt"><option value="pending">لم يُتصل بهم بعد</option><option value="all" ${F.st === 'all' ? 'selected' : ''}>كل المحوّلين</option></select>
      <select id="hTo"><option value="">محوّلون إلى أي موظف</option>${toIds.map(id => `<option value="${id}" ${F.to === id ? 'selected' : ''}>محوّلون إلى ${esc(staffName(id))}${id === S.me.id ? ' (أنا)' : ''}</option>`).join('')}</select>
      <select id="hDays"><option value="7" ${F.days === '7' ? 'selected' : ''}>آخر 7 أيام</option><option value="30" ${F.days === '30' ? 'selected' : ''}>آخر 30 يومًا</option><option value="90" ${F.days === '90' ? 'selected' : ''}>آخر 90 يومًا</option><option value="" ${!F.days ? 'selected' : ''}>كل الفترات</option></select></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${all.length}</div><div class="l">طلاب محوّلون</div></div>
      <div class="kpi ${pend.length ? 'red' : 'green'}"><div class="n">${pend.length}</div><div class="l">لم يُتصل بهم بعد</div></div>
      <div class="kpi"><div class="n">${all.length - pend.length}</div><div class="l">تم التواصل معهم</div></div>
      <div class="kpi green"><div class="n">${enrolled}</div><div class="l">سجّلوا</div></div></div>
    ${table([
      { t: 'الطالب', f: r => `<a href="#/lead/${r.id}"><b>${esc(leadName(r))}</b></a>` },
      { t: 'الهاتف', f: r => `<span dir="ltr">${esc(r.phone || '')}</span> ${r.phone ? waBtn(r.phone, '', 'واتساب') : ''}` },
      { t: 'البرنامج', f: r => esc(r.program_id ? progName(r.program_id) : '—') },
      { t: 'من حوّله', f: r => esc(r.referred_by ? staffName(r.referred_by) : '—') },
      { t: 'إلى', f: r => `<b>${esc(staffName(r.owner_id))}</b>` },
      { t: 'متى', f: r => `${esc(fdt(r.handed_at))}<br>${handoffPending(r) ? `<span class="badge ${Date.now() - new Date(r.handed_at) > 3600e3 ? 'b-bad' : 'b-orange'}">لم يُتصل منذ ${ago(r.handed_at)}</span>` : '<span class="badge b-ok">تم التواصل</span>'}` },
      { t: 'الحالة', f: r => badge(L.status, r.status) },
      { t: 'ملاحظة التحويل', f: r => esc(r.handoff_note || '') }
    ], rows, r => '#/lead/' + r.id)}`;
  $('#hSt').onchange = e => { F.st = e.target.value; route(); };
  $('#hTo').onchange = e => { F.to = e.target.value; route(); };
  $('#hDays').onchange = e => { F.days = e.target.value; route(); };
  handedBadge();
}

/* ---------------------------------------------------------------------
   🏭 الموردون (للإدارة فقط): مطابع وكل من تأخذ منه الأكاديمية منتجات أو خدمات
   --------------------------------------------------------------------- */
const SUP_CAT = { print: '🖨️ مطبعة', design: '🎨 تصميم وتصوير', ads: '📣 إعلانات وتسويق', gifts: '🎁 هدايا ودروع وشهادات', stationery: '📎 قرطاسية ومستلزمات', tech: '💻 أجهزة وبرمجيات واشتراكات', hospitality: '☕ ضيافة', shipping: '🚚 شحن وتوصيل', venue: '🏢 قاعات وأماكن', maintenance: '🔧 صيانة', other: '📦 أخرى' };
const SUP_ST = { quote: 'عرض سعر', ordered: 'تم الطلب', received: 'تم الاستلام', paid: 'تم الدفع' };
const stars = n => n ? '★'.repeat(n) + '<span class="muted">' + '★'.repeat(5 - n) + '</span>' : '<span class="muted">—</span>';
function supplierForm(x = {}, after) {
  modal(x.id ? 'تعديل المورد' : 'إضافة مورد', `
    <label>اسم المورد / الشركة *<input name="name" required value="${esc(x.name || '')}" placeholder="مثال: مطبعة الأمل"></label>
    <label>النوع<select name="category">${Object.entries(SUP_CAT).map(([k, v]) => `<option value="${k}" ${(x.category || 'print') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>الشخص المسؤول<input name="contact_name" value="${esc(x.contact_name || '')}"></label>
    <label>الهاتف / واتساب<input name="phone" dir="ltr" value="${esc(x.phone || '')}" placeholder="0790000000"></label>
    <label>هاتف آخر<input name="phone2" dir="ltr" value="${esc(x.phone2 || '')}"></label>
    <label>الإيميل<input name="email" type="email" dir="ltr" value="${esc(x.email || '')}"></label>
    <label>المدينة<input name="city" value="${esc(x.city || '')}" placeholder="عمّان"></label>
    <label>العنوان / الموقع<input name="address" value="${esc(x.address || '')}" placeholder="الشارع أو رابط خرائط جوجل"></label>
    <label class="full">ماذا نأخذ منه؟ (المنتجات والخدمات)<textarea name="services" placeholder="مثال: طباعة شهادات A4 على كرتون، رول أب، بروشورات">${esc(x.services || '')}</textarea></label>
    <label class="full">الأسعار<textarea name="price_notes" placeholder="مثال: الشهادة 0.35 دينار، الرول أب 25 دينار">${esc(x.price_notes || '')}</textarea></label>
    <label>طريقة الدفع<input name="payment_terms" value="${esc(x.payment_terms || '')}" placeholder="كاش / تحويل / آجل شهري"></label>
    <label>التقييم<select name="rating"><option value="">بدون</option>${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${x.rating === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(x.notes || '')}</textarea></label>
    ${x.id ? `<label class="full"><span><input type="checkbox" name="active" ${x.active !== false ? 'checked' : ''}> نتعامل معه حاليًا</span></label>` : ''}`,
  async f => {
    if (f.rating) f.rating = Number(f.rating);
    f.updated_at = new Date().toISOString();
    const q = x.id ? sb.from('suppliers').update(f).eq('id', x.id) : sb.from('suppliers').insert(f).select('id').single();
    const { data, error } = await q;
    if (fail(error)) return false;
    toast(x.id ? 'تم حفظ التعديل' : 'تمت إضافة المورد');
    after ? after(data) : route();
  });
}
async function viewSuppliers(main) {
  const F = S.supF || (S.supF = { q: '', cat: '', act: '1' });
  const [{ data, error }, o] = await Promise.all([
    sb.from('suppliers').select('*').order('name'),
    sb.from('supplier_orders').select('supplier_id,amount_jod,status,order_date')
  ]);
  if (error) { main.innerHTML = `<div class="warn">جدول الموردين غير موجود بعد. شغّل ملف supabase/24_suppliers.sql<br><small>${esc(error.message)}</small></div>`; return; }
  const all = data || [], ords = o.data || [];
  const spent = {}, unpaid = {}, last = {};
  ords.forEach(r => { spent[r.supplier_id] = (spent[r.supplier_id] || 0) + (r.status === 'paid' ? Number(r.amount_jod || 0) : 0);
    if (r.status === 'received' || r.status === 'ordered') unpaid[r.supplier_id] = (unpaid[r.supplier_id] || 0) + Number(r.amount_jod || 0);
    if (!last[r.supplier_id] || r.order_date > last[r.supplier_id]) last[r.supplier_id] = r.order_date; });
  const qq = F.q.trim().toLowerCase();
  const rows = all.filter(x => (!F.cat || x.category === F.cat) && (F.act !== '1' || x.active) &&
    (!qq || [x.name, x.contact_name, x.phone, x.services, x.city, x.notes].some(v => String(v || '').toLowerCase().includes(qq))));
  const totUnpaid = Object.values(unpaid).reduce((a, b) => a + b, 0);
  main.innerHTML = `<div class="head"><h1>🏭 الموردون</h1><button class="btn primary" id="addSup">+ إضافة مورد</button></div>
    <p class="muted">مطابع وكل من تأخذ منه الأكاديمية منتجات أو خدمات. الصفحة تظهر للإدارة فقط.</p>
    <div class="filters"><input id="supQ" placeholder="🔍 ابحث بالاسم أو الهاتف أو الخدمة (مثل: شهادات، رول أب)" value="${esc(F.q)}" style="flex:1;min-width:220px">
      <select id="supCat"><option value="">كل الأنواع</option>${Object.entries(SUP_CAT).map(([k, v]) => `<option value="${k}" ${F.cat === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select id="supAct"><option value="1">نتعامل معهم حاليًا</option><option value="" ${F.act !== '1' ? 'selected' : ''}>الكل (مع المتوقفين)</option></select></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${all.filter(x => x.active).length}</div><div class="l">موردون حاليون</div></div>
      <div class="kpi"><div class="n">${new Set(all.filter(x => x.active).map(x => x.category)).size}</div><div class="l">أنواع خدمات</div></div>
      <div class="kpi ${totUnpaid ? 'red' : ''}"><div class="n">${jodN(totUnpaid)}</div><div class="l">طلبات لم تُدفع بعد</div></div>
      <div class="kpi"><div class="n">${ords.length}</div><div class="l">طلبات مسجّلة</div></div></div>
    ${rows.length ? table([
      { t: 'المورد', f: x => `<a href="#/admin/supplier/${x.id}"><b>${esc(x.name)}</b></a>${x.active ? '' : ' <span class="badge">متوقف</span>'}<br><span class="muted">${esc(SUP_CAT[x.category] || x.category)}</span>` },
      { t: 'المسؤول والهاتف', f: x => `${esc(x.contact_name || '')}<br><span dir="ltr">${esc(x.phone || '')}</span> ${x.phone ? waBtn(x.phone, '', 'واتساب') : ''}` },
      { t: 'ماذا نأخذ منه', f: x => esc((x.services || '').slice(0, 120)) },
      { t: 'التقييم', f: x => stars(x.rating) },
      { t: 'آخر طلب', f: x => esc(last[x.id] || '—') },
      { t: 'غير مدفوع', num: true, f: x => unpaid[x.id] ? `<b style="color:#dc2626">${jodN(unpaid[x.id])}</b>` : '—' }
    ], rows, x => '#/admin/supplier/' + x.id) : `<div class="empty">${all.length ? 'لا نتائج لهذا البحث' : 'لا يوجد موردون بعد. اضغط «+ إضافة مورد».'}</div>`}`;
  $('#addSup').onclick = () => supplierForm({}, d => { location.hash = d && d.id ? '#/admin/supplier/' + d.id : '#/admin/suppliers'; });
  let tm; $('#supQ').oninput = e => { F.q = e.target.value; clearTimeout(tm); tm = setTimeout(() => { route(); setTimeout(() => { const i = $('#supQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 350); };
  $('#supCat').onchange = e => { F.cat = e.target.value; route(); };
  $('#supAct').onchange = e => { F.act = e.target.value; route(); };
}
function supOrderForm(sup, r = {}) {
  modal(r.id ? 'تعديل الطلب' : 'تسجيل طلب / تعامل', `
    <label>التاريخ<input type="date" name="order_date" value="${esc(r.order_date || today())}"></label>
    <label>الحالة<select name="status">${Object.entries(SUP_ST).map(([k, v]) => `<option value="${k}" ${(r.status || 'ordered') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="full">ماذا طلبنا؟ *<input name="description" required value="${esc(r.description || '')}" placeholder="مثال: 200 شهادة لدبلوم التوحد"></label>
    <label>المبلغ (دينار)<input type="number" step="any" name="amount_jod" value="${esc(r.amount_jod ?? '')}"></label>
    <label class="full">ملاحظات<textarea name="notes">${esc(r.notes || '')}</textarea></label>`,
  async f => {
    f.amount_jod = f.amount_jod != null ? Number(f.amount_jod) : null;
    const { error } = r.id ? await sb.from('supplier_orders').update(f).eq('id', r.id) : await sb.from('supplier_orders').insert({ ...f, supplier_id: sup.id });
    if (fail(error)) return false;
    toast('تم الحفظ'); route();
  });
}
async function viewSupplier(main, id) {
  const [{ data: x, error }, { data: ords }] = await Promise.all([
    sb.from('suppliers').select('*').eq('id', id).single(),
    sb.from('supplier_orders').select('*').eq('supplier_id', id).order('order_date', { ascending: false })
  ]);
  if (fail(error) || !x) { main.innerHTML = '<div class="empty">المورد غير موجود</div>'; return; }
  const list = ords || [];
  const sum = st => list.filter(r => st.includes(r.status)).reduce((a, r) => a + Number(r.amount_jod || 0), 0);
  const mapLink = /^https?:\/\//.test(x.address || '') ? `<a href="${esc(x.address)}" target="_blank" rel="noopener">فتح الموقع على الخريطة</a>` : esc(x.address || '—');
  main.innerHTML = `<div class="head"><h1>🏭 ${esc(x.name)}</h1><div><a class="btn" href="#/admin/suppliers">→ كل الموردين</a> <button class="btn" id="edSup">تعديل</button> <button class="btn danger" id="delSup">حذف</button></div></div>
    <div class="grid c2">
      <div class="card"><dl class="dl">
        <dt>النوع</dt><dd>${esc(SUP_CAT[x.category] || x.category)}${x.active ? '' : ' <span class="badge">متوقف</span>'}</dd>
        <dt>المسؤول</dt><dd>${esc(x.contact_name || '—')}</dd>
        <dt>الهاتف</dt><dd><span dir="ltr">${esc(x.phone || '—')}</span> ${x.phone ? waBtn(x.phone, '', 'واتساب') + ` <a class="btn sm" href="tel:${esc(x.phone)}">اتصال</a>` : ''}${x.phone2 ? `<br><span dir="ltr">${esc(x.phone2)}</span>` : ''}</dd>
        <dt>الإيميل</dt><dd dir="ltr" style="text-align:right">${x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : '—'}</dd>
        <dt>المدينة / العنوان</dt><dd>${esc(x.city || '')} ${mapLink}</dd>
        <dt>طريقة الدفع</dt><dd>${esc(x.payment_terms || '—')}</dd>
        <dt>التقييم</dt><dd>${stars(x.rating)}</dd></dl></div>
      <div class="card"><h3>ماذا نأخذ منه</h3><p style="white-space:pre-wrap">${esc(x.services || '—')}</p>
        <h3>الأسعار</h3><p style="white-space:pre-wrap">${esc(x.price_notes || '—')}</p>
        ${x.notes ? `<h3>ملاحظات</h3><p style="white-space:pre-wrap">${esc(x.notes)}</p>` : ''}</div></div>
    <div class="head" style="margin-top:16px"><h2>سجل الطلبات والتعامل</h2><button class="btn primary" id="addOrd">+ تسجيل طلب</button></div>
    <div class="grid k4" style="margin-bottom:10px">
      <div class="kpi green"><div class="n">${jodN(sum(['paid']))}</div><div class="l">مدفوع</div></div>
      <div class="kpi ${sum(['ordered', 'received']) ? 'red' : ''}"><div class="n">${jodN(sum(['ordered', 'received']))}</div><div class="l">لم يُدفع بعد</div></div>
      <div class="kpi"><div class="n">${list.length}</div><div class="l">عدد الطلبات</div></div></div>
    ${list.length ? table([
      { t: 'التاريخ', f: r => esc(r.order_date) },
      { t: 'الطلب', f: r => esc(r.description) + (r.notes ? `<br><span class="muted">${esc(r.notes)}</span>` : '') },
      { t: 'المبلغ', num: true, f: r => r.amount_jod != null ? jodN(r.amount_jod) : '—' },
      { t: 'الحالة', f: r => `<span class="badge ${r.status === 'paid' ? 'b-ok' : r.status === 'quote' ? '' : 'b-orange'}">${SUP_ST[r.status]}</span>` },
      { t: '', f: r => `<button class="btn sm" data-oed="${r.id}">تعديل</button> <button class="btn sm danger" data-odel="${r.id}">حذف</button>` }
    ], list) : '<div class="empty">لا توجد طلبات مسجّلة بعد</div>'}`;
  $('#edSup').onclick = () => supplierForm(x);
  $('#delSup').onclick = async () => {
    if (!confirm('حذف المورد «' + x.name + '» وكل سجل طلباته نهائيًا؟ (إذا توقفتم عن التعامل معه، الأفضل «تعديل» وإلغاء «نتعامل معه حاليًا»)')) return;
    const { error: e } = await sb.from('suppliers').delete().eq('id', x.id);
    if (fail(e)) return; toast('تم حذف المورد'); location.hash = '#/admin/suppliers';
  };
  $('#addOrd').onclick = () => supOrderForm(x);
  $$('[data-oed]', main).forEach(b => b.onclick = () => supOrderForm(x, list.find(r => r.id === b.dataset.oed)));
  $$('[data-odel]', main).forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذا الطلب؟')) return;
    const { error: e } = await sb.from('supplier_orders').delete().eq('id', b.dataset.odel);
    if (fail(e)) return; toast('تم الحذف'); route();
  });
}

/* ---------------------------------------------------------------------
   🗞️ تقرير الأسبوع (للإدارة): كل أرقام الأسبوع في صفحة واحدة مع المقارنة بالأسبوع السابق
   --------------------------------------------------------------------- */
function weeklyNudge(main) {
  if (!isAdmin()) return;
  const wd = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: CFG.TIMEZONE || 'Asia/Amman' });
  if (!['Sun', 'Mon'].includes(wd) || sessionStorage.getItem('wkNudge') === today()) return;
  const d = document.createElement('div');
  d.className = 'ok-box';
  d.innerHTML = `🗞️ <b>تقرير الأسبوع الماضي جاهز</b> — المبيعات والتحصيل وسرعة الرد والأقساط المتأخرة. <a class="btn sm primary" href="#/admin/weekly">افتح التقرير</a> <button class="btn sm" id="wkX">إخفاء</button>`;
  main.prepend(d);
  $('#wkX', d).onclick = () => { sessionStorage.setItem('wkNudge', today()); d.remove(); };
}
const wkRange = end => ({ from: addDays(end, -6), to: end });
const tsFrom = d => d + 'T00:00:00+03:00', tsTo = d => d + 'T23:59:59+03:00';
async function weekData(from, to) {
  const [ld, en, py, fuAll, ch, iq] = await Promise.all([
    sb.from('leads').select('id,owner_id,source,program_id,status,objection,created_at,handed_at,last_contact_at').gte('created_at', tsFrom(from)).lte('created_at', tsTo(to)).limit(5000),
    sb.from('enrollments').select('id,seller_id,program_id,agreed_price,invoice_no,created_at,status').gte('created_at', tsFrom(from)).lte('created_at', tsTo(to)).limit(5000),
    sb.from('payments').select('id,amount,verified,paid_at,enrollment_id').gte('paid_at', from).lte('paid_at', to).limit(5000),
    sb.from('follow_ups').select('lead_id,created_at').gte('created_at', tsFrom(from)).lte('created_at', tsTo(addDays(to, 7))).limit(20000),
    sb.from('chat_logs').select('staff_id,result').gte('log_date', from).lte('log_date', to).limit(20000),
    sb.from('inquiry_counts').select('staff_id,n').gte('log_date', from).lte('log_date', to).limit(20000)
  ]);
  const leads = ld.data || [], ens = (en.data || []).filter(e => !String(e.invoice_no || '').startsWith('OLD-')), pays = py.data || [];
  const first = {}; (fuAll.data || []).forEach(f => { if (!first[f.lead_id] || f.created_at < first[f.lead_id]) first[f.lead_id] = f.created_at; });
  const resp = leads.map(l => { const t = first[l.id] || l.last_contact_at; return t && t >= l.created_at ? (new Date(t) - new Date(l.created_at)) / 60000 : null; });
  const answered = resp.filter(x => x != null);
  answered.sort((a, b) => a - b);
  return {
    leads, ens, pays, chats: ch.data || [], asks: iq.data || [],
    nLeads: leads.length, nEns: ens.length,
    sales: ens.reduce((a, e) => a + Number(e.agreed_price || 0), 0),
    collected: pays.reduce((a, p) => a + Number(p.amount || 0), 0),
    unverified: pays.filter(p => !p.verified).length,
    noContact: leads.filter((l, i) => resp[i] == null && !['enrolled', 'not_interested', 'lost'].includes(l.status)).length,
    within1h: answered.filter(x => x <= 60).length,
    medianResp: answered.length ? answered[Math.floor(answered.length / 2)] : null,
    conv: leads.length ? Math.round(leads.filter(l => l.status === 'enrolled').length / leads.length * 1000) / 10 : 0
  };
}
async function viewWeekly(main) {
  const end = S.wkEnd || addDays(today(), -((new Date(today() + 'T12:00:00').getDay() + 1) % 7)); // آخر سبت
  const cur = wkRange(end), prev = wkRange(addDays(end, -7));
  main.innerHTML = '<div class="empty">جارٍ تجهيز التقرير…</div>';
  const [W, P, bal, tasks] = await Promise.all([
    weekData(cur.from, cur.to), weekData(prev.from, prev.to),
    sb.from('enrollment_balances').select('enrollment_id,lead_id,seller_id,overdue,next_due_date,status').gt('overdue', 0).not('status', 'in', '(withdrawn,refunded)').limit(2000),
    sb.from('team_tasks').select('assigned_to,due_date,status').eq('status', 'open').limit(2000)
  ]);
  const overdue = bal.data || [], overSum = overdue.reduce((a, r) => a + Number(r.overdue || 0), 0);
  const lateTasks = (tasks.data || []).filter(t => t.due_date && t.due_date < today());
  const fmtMin = m => m == null ? '—' : m < 60 ? Math.round(m) + ' دقيقة' : m < 1440 ? Math.round(m / 6) / 10 + ' ساعة' : Math.round(m / 144) / 10 + ' يوم';
  const delta = (a, b, better = 'up', fmt = x => x) => { if (a == null || b == null) return ''; if (a === b) return '<span class="muted">= كالأسبوع السابق</span>'; const up = a > b; const good = better === 'up' ? up : !up; return `<span style="color:${good ? '#16a34a' : '#dc2626'}">${up ? '▲' : '▼'} الأسبوع السابق ${fmt(b)}</span>`; };
  const kpi = (n, l, d, cls = '') => `<div class="kpi ${cls}"><div class="n">${n}</div><div class="l">${l}</div><div style="font-size:12px;margin-top:4px">${d}</div></div>`;
  // حسب البائع
  const people = S.staff.filter(p => p.active && ['sales', 'operations', 'admin'].includes(p.role));
  const bySeller = people.map(p => ({ p, leads: W.leads.filter(l => l.owner_id === p.id).length, ens: W.ens.filter(e => e.seller_id === p.id).length,
    sales: W.ens.filter(e => e.seller_id === p.id).reduce((a, e) => a + Number(e.agreed_price || 0), 0),
    chats: W.chats.filter(c => c.staff_id === p.id).length, over: overdue.filter(r => r.seller_id === p.id).length,
    asked: sumN(W.asks.filter(c => c.staff_id === p.id)), late: lateTasks.filter(t => t.assigned_to === p.id).length })).filter(x => x.leads || x.ens || x.chats || x.asked || x.over || x.late);
  // حسب البرنامج
  const progs = {}; W.leads.forEach(l => { const k = l.program_id || '-'; (progs[k] ||= { leads: 0, ens: 0, sales: 0 }).leads++; });
  W.ens.forEach(e => { const k = e.program_id || '-'; (progs[k] ||= { leads: 0, ens: 0, sales: 0 }); progs[k].ens++; progs[k].sales += Number(e.agreed_price || 0); });
  const progRows = Object.entries(progs).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.sales - a.sales || b.leads - a.leads).slice(0, 15);
  // المصادر والاعتراضات
  const src = {}; W.leads.forEach(l => src[l.source] = (src[l.source] || 0) + 1);
  const obj = {}; W.leads.filter(l => l.objection).forEach(l => obj[l.objection] = (obj[l.objection] || 0) + 1);
  // ملاحظات تلقائية
  const notes = [];
  if (W.noContact) notes.push(`🔴 ${W.noContact} من الطلاب الجدد لم يُسجَّل معهم أي تواصل حتى الآن.`);
  if (W.medianResp != null && W.medianResp > 60) notes.push(`⏱️ متوسط أول رد ${fmtMin(W.medianResp)}. الهدف أقل من ساعة، لأن الطالب يبرد بسرعة.`);
  if (P.nLeads && W.nLeads < P.nLeads * 0.7) notes.push(`📉 الطلاب الجدد أقل من الأسبوع السابق بوضوح (${W.nLeads} مقابل ${P.nLeads}). راجع الإعلانات والحسابات الموقوفة.`);
  if (W.nLeads >= 10 && W.conv < 5) notes.push(`🎯 نسبة التحويل ${W.conv}% منخفضة: الطلاب يأتون لكن لا يسجّلون. راجع أسباب الرفض أدناه.`);
  if (overdue.length) notes.push(`💸 ${overdue.length} طالب عليهم أقساط متأخرة بمجموع ${money(overSum)}.`);
  if (W.unverified) notes.push(`🧾 ${W.unverified} دفعة هذا الأسبوع لم تُؤكَّد بعد.`);
  if (lateTasks.length) notes.push(`📌 ${lateTasks.length} مهمة فات موعدها ولم تُشطب.`);
  const topObj = Object.entries(obj).sort((a, b) => b[1] - a[1])[0];
  if (topObj) notes.push(`🗣️ أكثر سبب رفض هذا الأسبوع: «${L.objection[topObj[0]] || topObj[0]}» (${topObj[1]}).`);
  if (!notes.length) notes.push('✅ لا توجد مشاكل واضحة هذا الأسبوع.');
  const summary = `تقرير أوسيا الأسبوعي (${cur.from} إلى ${cur.to})\n` +
    `• طلاب جدد: ${W.nLeads} (السابق ${P.nLeads})\n• سألوا عن التفاصيل أو السعر واختفوا: ${sumN(W.asks)} (السابق ${sumN(P.asks)})\n• تسجيلات: ${W.nEns} (السابق ${P.nEns})\n• قيمة التسجيلات: ${money(W.sales)}\n• المحصّل: ${money(W.collected)} (≈ ${jodTxt(W.collected)})\n` +
    `• أول رد (الوسيط): ${fmtMin(W.medianResp)}\n• نسبة التحويل: ${W.conv}%\n• أقساط متأخرة: ${overdue.length} طالب بمجموع ${money(overSum)}\n\n` + notes.join('\n');
  main.innerHTML = `<div class="head"><h1>🗞️ تقرير الأسبوع</h1><div>
      <button class="btn" id="wkPrev">→ الأسبوع السابق</button> <button class="btn" id="wkNext" ${end >= today() ? 'disabled' : ''}>الأسبوع التالي ←</button>
      <button class="btn primary" id="wkCopy">📋 نسخ الملخص للواتساب</button></div></div>
    <p class="muted">من ${esc(cur.from)} إلى ${esc(cur.to)} (الأحد إلى السبت)، مقارنة بالأسبوع السابق. يظهر للإدارة فقط.</p>
    <div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">ما الذي يحتاج انتباهك</h3>${notes.map(n => `<div style="margin:4px 0">${esc(n)}</div>`).join('')}</div>
    <div class="grid k4" style="margin-bottom:12px">
      ${kpi(W.nLeads, 'طلاب جدد', delta(W.nLeads, P.nLeads))}
      ${kpi(W.nEns, 'تسجيلات جديدة', delta(W.nEns, P.nEns), 'green')}
      ${kpi(money(W.sales), 'قيمة التسجيلات', delta(W.sales, P.sales, 'up', money))}
      ${kpi(money(W.collected), 'المحصّل فعليًا<br><small>≈ ' + jodTxt(W.collected) + '</small>', delta(W.collected, P.collected, 'up', money), 'green')}
      ${kpi(fmtMin(W.medianResp), 'سرعة أول رد (الوسيط)', delta(W.medianResp ?? null, P.medianResp ?? null, 'down', fmtMin))}
      ${kpi(W.nLeads ? Math.round(W.within1h / W.nLeads * 100) + '%' : '—', 'رُدّ عليهم خلال ساعة', '')}
      ${kpi(W.conv + '%', 'نسبة التحويل (طلاب ← تسجيل)', delta(W.conv, P.conv, 'up', x => x + '%'))}
      ${kpi(money(overSum), 'أقساط متأخرة الآن (' + overdue.length + ' طالب)', '<a href="#/today">عرض في مهامي اليوم</a>', overdue.length ? 'red' : '')}</div>
    <h2>أداء الفريق هذا الأسبوع</h2>
    ${bySeller.length ? table([
      { t: 'الموظف', f: x => `<b>${esc(x.p.full_name)}</b>` },
      { t: 'طلاب جدد', num: true, f: x => x.leads },
      { t: 'تسجيلات', num: true, f: x => x.ens },
      { t: 'قيمة التسجيلات', num: true, f: x => money(x.sales) },
      { t: 'محادثات في التقرير اليومي', num: true, f: x => x.chats },
      { t: 'سألوا واختفوا', num: true, f: x => x.asked || '—' },
      { t: 'طلاب عليهم أقساط متأخرة', num: true, f: x => x.over || '—' },
      { t: 'مهام متأخرة', num: true, f: x => x.late ? `<b style="color:#dc2626">${x.late}</b>` : '—' }
    ], bySeller) : '<div class="empty">لا نشاط مسجّل هذا الأسبوع</div>'}
    <div class="grid c2" style="margin-top:12px">
      <div><h2>البرامج هذا الأسبوع</h2>${progRows.length ? table([
        { t: 'البرنامج', f: r => esc(r.k === '-' ? 'غير محدد' : progName(r.k)) },
        { t: 'طلاب', num: true, f: r => r.leads }, { t: 'تسجيلات', num: true, f: r => r.ens }, { t: 'القيمة', num: true, f: r => money(r.sales) }
      ], progRows) : '<div class="empty">—</div>'}</div>
      <div><h2>من أين جاء الطلاب</h2>${Object.keys(src).length ? table([{ t: 'المصدر', f: r => esc(L.source ? (L.source[r[0]] || r[0]) : r[0]) }, { t: 'العدد', num: true, f: r => r[1] }], Object.entries(src).sort((a, b) => b[1] - a[1])) : '<div class="empty">—</div>'}
        <h2>أسباب الرفض</h2>${Object.keys(obj).length ? table([{ t: 'السبب', f: r => esc(L.objection[r[0]] || r[0]) }, { t: 'العدد', num: true, f: r => r[1] }], Object.entries(obj).sort((a, b) => b[1] - a[1])) : '<div class="empty">لم يُسجَّل سبب رفض هذا الأسبوع</div>'}</div></div>`;
  $('#wkPrev').onclick = () => { S.wkEnd = addDays(end, -7); route(); };
  $('#wkNext').onclick = () => { S.wkEnd = addDays(end, 7); route(); };
  $('#wkCopy').onclick = async () => { try { await navigator.clipboard.writeText(summary); toast('تم نسخ الملخص. الصقه في واتساب لسالي'); } catch (e) { prompt('انسخ الملخص:', summary); } };
}

/* ---------------------------------------------------------------------
   🗣️ تحليل الاعتراضات (للإدارة): ماذا يقول الطلاب، لتعديل الإعلانات حتى تجيب عنه
   المصادر: اعتراض الطالب في ملفه + نتيجة المحادثة في التقرير اليومي + كلمات في الملاحظات
   --------------------------------------------------------------------- */
const OBJ = {
  price: { t: '💰 السعر / التكلفة', kw: ['غالي', 'غاليه', 'غالية', 'السعر', 'سعر', 'تكلفة', 'التكلفه', 'مكلف', 'خصم', 'ارخص', 'أرخص', 'المبلغ', 'ميزانية', 'مصاري', 'فلوس'],
    ad: 'اذكر التقسيط على دفعتين، والمنح والخصومات المتاحة، وقيمة الشهادة مقارنة بسعرها. جرّب جملة: «ابدأ بدفعة أولى فقط».' },
  time: { t: '⏰ الوقت / الموعد', kw: ['وقت', 'الوقت', 'موعد', 'الموعد', 'دوام', 'مشغول', 'مشغوله', 'ما عندي وقت', 'ساعات', 'الساعة', 'مسائي', 'صباحي'],
    ad: 'وضّح أن الجلسات مسجّلة ويمكن مشاهدتها لاحقًا، واذكر المواعيد المسائية ومدة الجلسة الحقيقية.' },
  trust: { t: '🏅 الثقة / الاعتماد', kw: ['اعتماد', 'معتمد', 'معتمده', 'معترف', 'الشهادة', 'شهادة', 'البورد', 'نصب', 'ثقة', 'موثوق', 'توثيق'],
    ad: 'اعرض جهة الشهادة (البورد البريطاني، West Bridge، جامعة العقبة)، ورابط التحقق من الشهادة، وآراء خريجين بالفيديو.' },
  payment_method: { t: '💳 طريقة الدفع', kw: ['تحويل', 'فيزا', 'بطاقة', 'ويسترن', 'باي بال', 'paypal', 'طريقة الدفع', 'كيف ادفع', 'كيف أدفع', 'من برا', 'خارج الاردن'],
    ad: 'اذكر كل طرق الدفع (تحويل بنكي، ويسترن يونيون، PayPal) وأنها متاحة من أي دولة.' },
  content: { t: '📚 المحتوى / المنهاج', kw: ['محتوى', 'المحتوى', 'منهاج', 'المنهاج', 'مواد', 'محاور', 'تفاصيل', 'شو بتعلم', 'المدرب', 'مين المدرب', 'عملي'],
    ad: 'ضع محاور البرنامج في الإعلان أو رابط الكتيب، واسم المدرب وخبرته، وما سيستطيع الطالب فعله بعد البرنامج.' },
  later: { t: '🤔 يفكر / لاحقًا', kw: ['بفكر', 'بفكّر', 'بعدين', 'لاحقا', 'لاحقًا', 'الشهر الجاي', 'مش هلأ', 'مش هلا', 'برجعلك', 'بشاور'],
    ad: 'أضف موعد إغلاق التسجيل وعدد المقاعد، وخصم التسجيل المبكر حتى يكون هناك سبب للقرار الآن.' },
  no_reply: { t: '📵 لا يرد', kw: ['ما رد', 'مارد', 'لم يرد', 'لا يرد', 'مغلق', 'ما بيرد'], ad: 'راجع جودة الجمهور في الإعلان: عملاء لا يردون يعني استهدافًا ضعيفًا أو نموذجًا سهلًا جدًا.' },
  other: { t: '❓ أخرى', kw: [], ad: '' }
};
const objOfLead = { price: 'price', time: 'time', trust: 'trust', payment_method: 'payment_method', content: 'content', later: 'later', other: 'other' };
const objOfChat = { price: 'price', time: 'time', no_reply: 'no_reply' };
const objKw = txt => { const t = String(txt || '').toLowerCase(); return Object.entries(OBJ).filter(([k, o]) => o.kw.some(w => t.includes(w.toLowerCase()))).map(([k]) => k); };
async function viewObjections(main) {
  const F = S.objF || (S.objF = { days: '30', prog: '', who: '' });
  const from = F.days ? addDays(today(), -Number(F.days)) : '2020-01-01';
  let lq = sb.from('leads').select('id,full_name,program_id,owner_id,status,temperature,objection,objection_details,notes,created_at,updated_at').gte('updated_at', tsFrom(from)).limit(5000);
  let cq = sb.from('chat_logs').select('id,staff_id,program_id,result,notes,log_date,contact_name').gte('log_date', from).limit(10000);
  if (F.prog) { lq = lq.eq('program_id', F.prog); cq = cq.eq('program_id', F.prog); }
  if (F.who) { lq = lq.eq('owner_id', F.who); cq = cq.eq('staff_id', F.who); }
  const [{ data: leads, error }, { data: chats }] = await Promise.all([lq, cq]);
  if (fail(error)) return;
  const fq = (leads || []).length ? await sb.from('follow_ups').select('lead_id,notes,result').in('lead_id', leads.map(l => l.id).slice(0, 800)).gte('created_at', tsFrom(from)) : { data: [] };
  const fuTxt = {}; (fq.data || []).forEach(f => { fuTxt[f.lead_id] = (fuTxt[f.lead_id] || '') + ' ' + (f.notes || '') + ' ' + (f.result || ''); });
  // كل سجل (طالب أو محادثة) يُحسب مرة واحدة لكل نوع اعتراض
  const recs = [];
  (leads || []).forEach(l => { const k = new Set(); if (l.objection) k.add(objOfLead[l.objection] || 'other');
    objKw([l.objection_details, l.notes, fuTxt[l.id]].join(' ')).forEach(x => k.add(x));
    recs.push({ src: 'lead', id: l.id, name: l.full_name, prog: l.program_id, who: l.owner_id, keys: [...k], quote: l.objection_details || '', interested: ['interested', 'waiting', 'reserved', 'enrolled'].includes(l.status), enrolled: l.status === 'enrolled', lost: ['not_interested', 'lost'].includes(l.status), temp: l.temperature }); });
  (chats || []).forEach(c => { const k = new Set(); if (objOfChat[c.result]) k.add(objOfChat[c.result]); objKw(c.notes).forEach(x => k.add(x));
    recs.push({ src: 'chat', id: c.id, name: c.contact_name, prog: c.program_id, who: c.staff_id, keys: [...k], quote: c.notes || '', interested: ['registered', 'reserved', 'interested'].includes(c.result), enrolled: c.result === 'registered', lost: c.result === 'not_interested' }); });
  const withObj = recs.filter(r => r.keys.length);
  const cnt = {}, quotes = {}, byProg = {};
  withObj.forEach(r => r.keys.forEach(k => { cnt[k] = (cnt[k] || 0) + 1; if (r.quote && (quotes[k] ||= []).length < 4 && !quotes[k].includes(r.quote)) quotes[k].push(r.quote);
    const pk = r.prog || '-'; ((byProg[pk] ||= {})[k] = (byProg[pk][k] || 0) + 1); }));
  const ranked = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
  const keysShown = ranked.map(x => x[0]).filter(k => k !== 'other').slice(0, 6);
  const progRows = Object.entries(byProg).map(([pk, o]) => ({ pk, o, tot: Object.values(o).reduce((a, b) => a + b, 0) })).sort((a, b) => b.tot - a.tot).slice(0, 15);
  const interested = recs.filter(r => r.interested).length, lost = recs.filter(r => r.lost).length;
  const pct = n => withObj.length ? Math.round(n / withObj.length * 100) + '%' : '—';
  const people = S.staff.filter(p => p.active && ['sales', 'operations', 'admin'].includes(p.role));
  const report = `تحليل اعتراضات طلاب أوسيا (${F.days ? 'آخر ' + F.days + ' يومًا' : 'كل الفترات'}${F.prog ? ' — ' + progName(F.prog) : ''})\n` +
    `حُلِّل ${recs.length} طالب/محادثة، منهم ${withObj.length} فيهم اعتراض واضح.\n\n` +
    ranked.filter(([k]) => k !== 'other').map(([k, n], i) => `${i + 1}. ${OBJ[k].t}: ${n} (${pct(n)})\n   ماذا نقول في الإعلان: ${OBJ[k].ad}`).join('\n');
  main.innerHTML = `<div class="head"><h1>🗣️ تحليل الاعتراضات</h1><button class="btn primary" id="objCopy">📋 نسخ التقرير</button></div>
    <p class="muted">يجمع ما تسجّله موظفات المبيعات: الاعتراض في ملف الطالب، ونتيجة المحادثة في التقرير اليومي، وكلمات في الملاحظات (مثل «غالي» أو «ما عندي وقت»). الهدف: تعرف أكثر ما يمنع الطلاب من التسجيل، وتجيب عنه في الإعلان قبل أن يسأل الطالب.</p>
    <div class="filters">
      <select id="obDays"><option value="7" ${F.days === '7' ? 'selected' : ''}>آخر 7 أيام</option><option value="30" ${F.days === '30' ? 'selected' : ''}>آخر 30 يومًا</option><option value="90" ${F.days === '90' ? 'selected' : ''}>آخر 90 يومًا</option><option value="" ${!F.days ? 'selected' : ''}>كل الفترات</option></select>
      <select id="obProg">${programOpts(F.prog, 'كل البرامج')}</select>
      <select id="obWho"><option value="">كل الموظفين</option>${people.map(p => `<option value="${p.id}" ${F.who === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${recs.length}</div><div class="l">طلاب ومحادثات حُلِّلت</div></div>
      <div class="kpi orange"><div class="n">${withObj.length}</div><div class="l">فيهم اعتراض واضح</div></div>
      <div class="kpi green"><div class="n">${recs.length ? Math.round(interested / recs.length * 100) : 0}%</div><div class="l">مهتمون أو حجزوا أو سجّلوا</div></div>
      <div class="kpi red"><div class="n">${recs.length ? Math.round(lost / recs.length * 100) : 0}%</div><div class="l">غير مهتمين / فُقدوا</div></div></div>
    ${ranked.length ? `<h2>أكثر الاعتراضات تكرارًا، وماذا نقول في الإعلان</h2>
    ${table([
      { t: 'الاعتراض', f: r => `<b>${esc(OBJ[r[0]].t)}</b>` },
      { t: 'العدد', num: true, f: r => r[1] },
      { t: 'النسبة', num: true, f: r => `<div style="display:flex;align-items:center;gap:6px;justify-content:flex-end"><span>${pct(r[1])}</span><span style="display:inline-block;height:8px;width:${Math.round(r[1] / ranked[0][1] * 80)}px;background:#f97316;border-radius:4px"></span></div>` },
      { t: 'ماذا قال الطلاب', f: r => (quotes[r[0]] || []).map(q => `<div class="muted">«${esc(q.slice(0, 90))}»</div>`).join('') || '—' },
      { t: 'ماذا نقول في الإعلان', f: r => esc(OBJ[r[0]].ad || '—') }
    ], ranked)}` : '<div class="empty">لا توجد اعتراضات مسجّلة في هذه الفترة. اطلب من الموظفات اختيار «الاعتراض» في ملف الطالب، ونتيجة المحادثة في التقرير اليومي.</div>'}
    ${progRows.length && keysShown.length ? `<h2>الاعتراضات حسب البرنامج</h2>
    ${table([
      { t: 'البرنامج', f: r => esc(r.pk === '-' ? 'غير محدد' : progName(r.pk)) },
      ...keysShown.map(k => ({ t: OBJ[k].t, num: true, f: r => { const n = r.o[k] || 0; const top = n && n === Math.max(...Object.values(r.o)); return n ? (top ? `<b style="color:#dc2626">${n}</b>` : n) : '—'; } })),
      { t: 'المجموع', num: true, f: r => r.tot }
    ], progRows)}
    <p class="muted">الرقم الأحمر = أكبر اعتراض لهذا البرنامج. عدّل إعلان البرنامج ليجيب عنه أولًا.</p>` : ''}`;
  $('#obDays').onchange = e => { F.days = e.target.value; route(); };
  $('#obProg').onchange = e => { F.prog = e.target.value; route(); };
  $('#obWho').onchange = e => { F.who = e.target.value; route(); };
  $('#objCopy').onclick = async () => { try { await navigator.clipboard.writeText(report); toast('تم نسخ التقرير'); } catch (e) { prompt('انسخ التقرير:', report); } };
}

/* ---------------------------------------------------------------------
   🎨 تصاميم الدورات (للإدارة): لكل دورة في الشهر، علامة صح عند جاهزية البوست والستوري والريلز
   الدورات التي لها موعد بدء في «جدول الدورات الشهري» تظهر وحدها، وغيرها يُضاف يدويًا
   --------------------------------------------------------------------- */
const DZ = { post: { t: 'البوست', i: '🖼️' }, story: { t: 'الستوري', i: '📱' }, reel: { t: 'الريلز', i: '🎬' } };
const DZ_WHO = { eman: 'إيمان', alaa: 'آلاء' };   // مع من العمل ما دام قيد التجهيز
const DZ_MARK = { published: 'تم النشر', promoted: 'تم الترويج' };   // علامات بعد التجهيز، ومعها تاريخها
const dzMonthAdd = (m, n) => { const [y, mo] = m.split('-').map(Number); const x = y * 12 + mo - 1 + n; return `${Math.floor(x / 12)}-${String(x % 12 + 1).padStart(2, '0')}`; };
async function viewDesigns(main) {
  // من منتصف الشهر نفتح على الشهر القادم لأن التصاميم تُجهَّز قبله
  const now = today(), cur = now.slice(0, 7);
  const F = JSON.parse(sessionStorage.getItem('dzF') || 'null') || { m: Number(now.slice(8)) >= 15 ? dzMonthAdd(cur, 1) : cur, show: '' };
  const save = () => sessionStorage.setItem('dzF', JSON.stringify(F));
  const first = F.m + '-01', next = dzMonthAdd(F.m, 1) + '-01';
  const [d, c] = await Promise.all([
    sb.from('course_designs').select('*').eq('month', first).order('created_at'),
    sb.from('cohorts').select('id,program_id,start_date').gte('start_date', first).lt('start_date', next).neq('status', 'cancelled').order('start_date')
  ]);
  const err = d.error || c.error;
  if (err) throw err;
  const rows = d.data || [];
  (c.data || []).forEach(x => {
    let r = rows.find(y => y.program_id === x.program_id);
    if (!r) rows.push(r = { id: null, program_id: x.program_id });
    if (!r.start) r.start = x.start_date;
  });
  rows.sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
  const kinds = Object.keys(DZ);
  const nReady = r => kinds.filter(k => r[k + '_ready']).length;
  const missing = k => rows.filter(r => !r[k + '_ready']).length;
  const withW = (r, k, w) => !r[k + '_ready'] && r[k + '_by'] === w;
  const unpub = (r, k) => r[k + '_ready'] && !r[k + '_published'];   // جاهز وينتظر النشر
  const unprom = (r, k) => r[k + '_published'] && !r[k + '_promoted'];   // نُشر وينتظر الترويج
  const list = rows.filter(r => !F.show || (F.show === 'done' ? nReady(r) === 3 : F.show === 'open' ? nReady(r) < 3 : DZ_WHO[F.show] ? kinds.some(k => withW(r, k, F.show)) : F.show === 'unpub' ? kinds.some(k => unpub(r, k)) : F.show === 'unprom' ? kinds.some(k => unprom(r, k)) : !r[F.show + '_ready']));
  const cell = (r, k) => { const ok = !!r[k + '_ready'], by = r[k + '_by'], key = `${r.program_id}|${k}`;
    return `<button type="button" role="checkbox" aria-checked="${ok}" class="dz-st ${ok ? 'ok' : by ? 'wip' : ''}" data-dzt="${key}"><span class="dz-c">${ok ? '✓' : ''}</span>${ok ? 'جاهز' : by ? 'قيد التجهيز' : 'غير جاهز'}</button>
      <div class="dz-w" role="group" aria-label="مع من؟">${Object.entries(DZ_WHO).map(([w, n]) => `<button type="button" aria-pressed="${by === w}" class="${by === w ? 'on ' + w : ''}" data-dzw="${key}|${w}">${n}</button>`).join('')}</div>
      ${Object.entries(DZ_MARK).map(([m, t]) => { const d = r[`${k}_${m}`]; return `<button type="button" role="checkbox" aria-checked="${!!d}" class="dz-p ${m} ${d ? 'on' : ''}" data-dzp="${key}|${m}"><span class="dz-c">${d ? '✓' : ''}</span>${t}${d ? ` <small>${esc(d.slice(8, 10) + '/' + d.slice(5, 7))}</small>` : '؟'}</button>`; }).join('')}`; };
  main.innerHTML = `<div class="head"><h1>🎨 تصاميم الدورات</h1><button class="btn primary" id="dzAdd">+ إضافة دورة</button></div>
    <p class="muted">لكل دورة تُطرح في الشهر: اضغط على الخانة لتضع علامة صح عندما يجهز البوست أو الستوري أو الريلز، واضغط مرة ثانية لإزالتها. وتحت كل خانة اختر مع من العمل: إيمان أو آلاء، ثم ضع علامة «تم النشر» بعد أن تنشره، و«تم الترويج» بعد أن تروّجه. الدورات التي لها تاريخ بدء في «جدول الدورات الشهري» تظهر هنا وحدها.</p>
    <div class="filters dz-bar"><button class="btn" id="dzPrev">الشهر السابق</button><input type="month" id="dzM" value="${esc(F.m)}"><button class="btn" id="dzNext">الشهر التالي</button>
      <select id="dzS">${opts({ open: 'الناقصة فقط', done: 'المكتملة فقط', post: 'ينقصها البوست', story: 'ينقصها الستوري', reel: 'ينقصها الريلز', eman: 'قيد التجهيز مع إيمان', alaa: 'قيد التجهيز مع آلاء', unpub: 'جاهز ولم يُنشر', unprom: 'نُشر ولم يُروَّج' }, F.show, 'كل الدورات')}</select></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi green"><div class="n">${rows.filter(r => nReady(r) === 3).length} من ${rows.length}</div><div class="l">دورات مكتملة التصاميم</div></div>
      ${kinds.map(k => `<div class="kpi ${missing(k) ? 'orange' : 'green'}"><div class="n">${missing(k)}</div><div class="l">${DZ[k].i} ينقصها ${DZ[k].t}</div></div>`).join('')}</div>
    <p>${Object.entries(DZ_WHO).map(([w, n]) => `<span class="dz-t ${w}">مع ${n} الآن: <b>${rows.reduce((t, r) => t + kinds.filter(k => withW(r, k, w)).length, 0)}</b></span>`).join(' ')} <span class="dz-t unpub">جاهز ولم يُنشر: <b>${rows.reduce((t, r) => t + kinds.filter(k => unpub(r, k)).length, 0)}</b></span> <span class="dz-t unprom">نُشر ولم يُروَّج: <b>${rows.reduce((t, r) => t + kinds.filter(k => unprom(r, k)).length, 0)}</b></span></p>
    ${rows.length ? table([
      { t: 'الدورة', f: r => `<b>${esc(progName(r.program_id))}</b><br><span class="muted">${r.start ? 'تبدأ ' + esc(r.start) : 'أُضيفت يدويًا'}</span>${r.notes ? `<br><span class="muted">📝 ${esc(r.notes)}</span>` : ''}` },
      ...kinds.map(k => ({ t: DZ[k].i + ' ' + DZ[k].t, f: r => cell(r, k) })),
      { t: 'الاكتمال', f: r => `<span class="badge ${nReady(r) === 3 ? 'b-ok' : 'b-orange'}">${nReady(r)} من 3</span>` },
      { t: '', f: r => `<button class="btn sm" data-dzn="${r.program_id}">📝 ملاحظة</button>${r.id && !r.start ? ` <button class="btn sm danger" data-dzd="${r.program_id}">حذف</button>` : ''}` }
    ], list) : '<div class="table-wrap"><div class="empty">لا توجد دورات لهذا الشهر بعد. اضغط «+ إضافة دورة».</div></div>'}`;

  const by = id => rows.find(r => r.program_id === id);
  const split = v => { const [id, k] = v.split('|'); return [by(id), k]; };
  // الدورة القادمة من الجدول ليس لها سطر بعد، فننشئه عند أول تعديل
  const patch = async (r, upd) => {
    const { data, error } = await sb.from('course_designs').upsert({ month: first, program_id: r.program_id, ...upd }, { onConflict: 'month,program_id' }).select('id').single();
    if (fail(error)) return false;
    r.id = data.id; Object.assign(r, upd);
    return true;
  };
  const go = m => { if (/^\d{4}-\d{2}$/.test(m)) { F.m = m; save(); route(); } };
  $('#dzPrev').onclick = () => go(dzMonthAdd(F.m, -1));
  $('#dzNext').onclick = () => go(dzMonthAdd(F.m, 1));
  $('#dzM').onchange = e => go(e.target.value);
  $('#dzS').onchange = e => { F.show = e.target.value; save(); route(); };
  $('#dzAdd').onclick = () => progPicker(modal('إضافة دورة إلى تصاميم شهر ' + F.m, `
    <label class="full">الدورة / الدبلوم *<select name="program_id" required>${programOpts(null, '— اختر الدورة —')}</select></label>
    <label class="full">ملاحظة<textarea name="notes" placeholder="مثال: نركز في الإعلان على الشهادة"></textarea></label>`,
  async f => {
    if (by(f.program_id)) { toast('هذه الدورة موجودة في هذا الشهر', true); return false; }
    if (!(await patch({ program_id: f.program_id }, { notes: f.notes }))) return false;
    toast('تمت إضافة الدورة'); route();
  }, 'إضافة'));
  $$('[data-dzt]', main).forEach(b => b.onclick = async () => {
    const [r, k] = split(b.dataset.dzt);
    b.disabled = true;
    if (await patch(r, r[k + '_ready'] ? { [k + '_ready']: false, [k + '_published']: null, [k + '_promoted']: null } : { [k + '_ready']: true })) route(); else b.disabled = false;
  });
  $$('[data-dzp]', main).forEach(b => b.onclick = async () => {
    const [id, k, m] = b.dataset.dzp.split('|'), r = by(id), f = `${k}_${m}`;
    b.disabled = true;   // ما نُشر أو رُوّج فهو جاهز، فنضع علامة «جاهز» معه
    if (await patch(r, r[f] ? { [f]: null } : { [f]: today(), [k + '_ready']: true })) route(); else b.disabled = false;
  });
  $$('[data-dzw]', main).forEach(b => b.onclick = async () => {
    const [id, k, w] = b.dataset.dzw.split('|'), r = by(id);
    b.disabled = true;   // الضغط على الاسم المختار يلغي الاختيار
    if (await patch(r, { [k + '_by']: r[k + '_by'] === w ? null : w })) route(); else b.disabled = false;
  });
  $$('[data-dzn]', main).forEach(b => b.onclick = () => {
    const r = by(b.dataset.dzn);
    modal('ملاحظة — ' + progName(r.program_id), `<label class="full">الملاحظة<textarea name="notes">${esc(r.notes || '')}</textarea></label>`,
      async f => { if (!(await patch(r, { notes: f.notes }))) return false; toast('تم الحفظ'); route(); });
  });
  $$('[data-dzd]', main).forEach(b => b.onclick = async () => {
    const r = by(b.dataset.dzd);
    if (!confirm(`حذف «${progName(r.program_id)}» من تصاميم هذا الشهر؟`)) return;
    if (!fail((await sb.from('course_designs').delete().eq('id', r.id)).error)) { toast('تم الحذف'); route(); }
  });
}

/* ---------------------------------------------------------------------
   🧾 متابعة الدافعين (للإدارة): من بينكم وبينه اتفاق دفع، ومتى موعده، ومن استلم كل دفعة
   --------------------------------------------------------------------- */
const PLAN = { monthly: 'شهري', every_n: 'كل عدة أشهر', once: 'دفعة واحدة' };
const PAY_CUR = ['JOD', 'USD', 'SAR', 'AED', 'OMR', 'KWD', 'QAR', 'BHD', 'ILS', 'EGP', 'IQD', 'EUR'];
const RECV = ['حوالة', 'حساب البنك', 'كاش في الأكاديمية', 'سالي', 'معتصم'];
const addMonths = (d, n) => { const x = new Date((d || today()) + 'T12:00:00'); const day = x.getDate(); x.setMonth(x.getMonth() + n); if (x.getDate() < day) x.setDate(0); return x.toISOString().slice(0, 10); };
const planTxt = p => { if (p.plan !== 'every_n') return PLAN[p.plan]; const n = Number(p.every_months) || 1; return n === 1 ? 'شهري' : n === 2 ? 'كل شهرين' : n <= 10 ? `كل ${n} أشهر` : `كل ${n} شهرًا`; };
const payAmt = (n, c) => n == null ? '—' : `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${c === 'JOD' ? 'د.أ' : c === 'USD' ? '$' : c}`;
const payerState = p => { if (!p.active) return ['', 'متوقف']; if (!p.next_due) return ['b-ok', p.plan === 'once' ? 'مكتمل' : 'بلا موعد'];
  const t = today(); if (p.next_due < t) return ['b-bad', 'متأخر']; if (p.next_due <= addDays(t, 3)) return ['b-orange', 'قريب']; return ['b-ok', 'في موعده']; };
async function payersBanner(main) {
  if (isDesigner()) return;
  const { data, error } = await sb.from('payers').select('id,name,next_due,amount,currency').eq('active', true).not('next_due', 'is', null).lte('next_due', addDays(today(), 3)).order('next_due');
  if (error || !data || !data.length) return;
  const late = data.filter(p => p.next_due < today()).length;
  const d = document.createElement('div'); d.className = late ? 'warn' : 'ok-box';
  d.innerHTML = `🧾 <b>دفعات طلاب متفق عليها مستحقة${late ? ` (${late} متأخرة)` : ''}:</b> ${data.slice(0, 6).map(p => `<a href="#/payer/${p.id}">${esc(p.name)}</a> (${esc(p.next_due)} — ${payAmt(p.amount, p.currency)})`).join('، ')} <a class="btn sm" href="#/payers">متابعة دفعات الطلاب</a>`;
  main.prepend(d);
}
function payerForm(x = {}) {
  modal(x.id ? 'تعديل بيانات الطالب' : 'إضافة طالب للمتابعة', `
    <label>اسم الطالب *<input name="name" required value="${esc(x.name || '')}"></label>
    <label>الرقم / واتساب<input name="phone" dir="ltr" value="${esc(x.phone || '')}" placeholder="+9627..."></label>
    <label>الدولة<input name="country" value="${esc(x.country || '')}" placeholder="الأردن، فلسطين، السعودية..."></label>
    <label>البرنامج / مقابل ماذا؟<input name="purpose" list="progList" value="${esc(x.purpose || '')}" placeholder="مثال: دبلوم التوحد"></label>
    <datalist id="progList">${S.programs.map(pr => `<option value="${esc(pr.name_ar)}">`).join('')}</datalist>
    <label>طريقة الاتفاق<select name="plan">${Object.entries(PLAN).map(([k, v]) => `<option value="${k}" ${(x.plan || 'monthly') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>كل كم شهر؟<input type="number" min="1" max="24" name="every_months" value="${esc(x.every_months || 1)}"></label>
    <label>المبلغ المتفق عليه كل مرة<input type="number" step="any" name="amount" value="${esc(x.amount ?? '')}"></label>
    <label>العملة<select name="currency">${PAY_CUR.map(c => `<option ${(x.currency || 'JOD') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>تاريخ الدفعة القادمة<input type="date" name="next_due" value="${esc(x.next_due || x.start_date || today())}"></label>
    <label>عادةً يستلم الدفعة (اختياري)<input name="default_receiver" list="recvList" value="${esc(x.default_receiver || '')}" placeholder="مثال: حوالة / البنك / اسم الموظف"></label>
    <datalist id="recvList">${RECV.map(r => `<option value="${esc(r)}">`).join('')}</datalist>
    <label class="full">ملاحظات<textarea name="notes">${esc(x.notes || '')}</textarea></label>
    ${x.id ? `<label class="full"><span><input type="checkbox" name="active" ${x.active !== false ? 'checked' : ''}> الاتفاق ما زال قائمًا</span></label>` : ''}`,
  async f => {
    f.every_months = f.plan === 'monthly' ? 1 : Math.max(1, Number(f.every_months) || 1);
    if (f.amount != null) f.amount = Number(f.amount);
    if (!x.id) f.start_date = f.next_due || today();
    const { data, error } = x.id ? await sb.from('payers').update(f).eq('id', x.id).select('id').single() : await sb.from('payers').insert(f).select('id').single();
    if (fail(error)) return false;
    toast('تم الحفظ'); location.hash = '#/payer/' + data.id; route();
  });
}
function payerReceiptForm(p, r = {}) {
  modal(r.id ? 'تعديل الدفعة' : 'تسجيل دفعة وصلت من ' + p.name, `
    <label>التاريخ<input type="date" name="paid_at" value="${esc(r.paid_at || today())}"></label>
    <label>المبلغ *<input type="number" step="any" min="0.01" name="amount" required value="${esc(r.amount ?? p.amount ?? '')}"></label>
    <label>العملة<select name="currency">${PAY_CUR.map(c => `<option ${(r.currency || p.currency || 'JOD') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>مين استلمها؟ (اختياري)<input name="received_by" list="recvList2" value="${esc(r.received_by || p.default_receiver || '')}" placeholder="حوالة / البنك / اسم الموظف"></label>
    <datalist id="recvList2">${RECV.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label class="full">ملاحظة<input name="note" value="${esc(r.note || '')}"></label>
    ${!r.id && p.plan !== 'once' && p.next_due ? `<label class="full"><span><input type="checkbox" name="advance" checked> انقل موعد الدفعة القادمة إلى ${esc(addMonths(p.next_due, p.every_months || 1))}</span></label>` : ''}
    ${!r.id && p.plan === 'once' ? '<label class="full"><span><input type="checkbox" name="finish" checked> هذه آخر دفعة (أغلق الموعد)</span></label>' : ''}`,
  async f => {
    const adv = f.advance, fin = f.finish; delete f.advance; delete f.finish;
    f.amount = Number(f.amount);
    const { error } = r.id ? await sb.from('payer_receipts').update(f).eq('id', r.id) : await sb.from('payer_receipts').insert({ ...f, payer_id: p.id });
    if (fail(error)) return false;
    if (!r.id && (adv || fin)) await sb.from('payers').update({ next_due: fin ? null : addMonths(p.next_due, p.every_months || 1) }).eq('id', p.id);
    toast('تم تسجيل الدفعة'); route();
  });
}
async function viewPayers(main) {
  const F = S.payF || (S.payF = { q: '', st: '', act: '1' });
  const [{ data, error }, { data: rc }] = await Promise.all([
    sb.from('payers').select('*').order('next_due', { ascending: true, nullsFirst: false }),
    sb.from('payer_receipts').select('payer_id,paid_at,amount,currency,received_by').gte('paid_at', today().slice(0, 8) + '01')
  ]);
  if (error) { main.innerHTML = `<div class="warn">جدول الدافعين غير موجود بعد. شغّل ملف supabase/28_payers.sql<br><small>${esc(error.message)}</small></div>`; return; }
  const all = data || [], month = rc || [];
  const lastRc = {}; const { data: lr } = all.length ? await sb.from('payer_receipts').select('payer_id,paid_at,received_by').in('payer_id', all.map(p => p.id)).order('paid_at', { ascending: false }) : { data: [] };
  (lr || []).forEach(r => { if (!lastRc[r.payer_id]) lastRc[r.payer_id] = r; });
  const qn = F.q.trim().toLowerCase();
  const rows = all.filter(p => (F.act !== '1' || p.active) && (!F.st || payerState(p)[1] === F.st) && (!qn || [p.name, p.phone, p.country, p.purpose, p.notes].join(' ').toLowerCase().includes(qn)));
  const late = all.filter(p => payerState(p)[1] === 'متأخر'), soon = all.filter(p => payerState(p)[1] === 'قريب');
  const byRecv = {}; month.forEach(r => { const k = (r.received_by || 'غير محدد') + '|' + r.currency; byRecv[k] = (byRecv[k] || 0) + Number(r.amount); });
  main.innerHTML = `<div class="head"><h1>🧾 متابعة دفعات الطلاب</h1><button class="btn primary" id="addPayer">+ إضافة طالب</button></div>
    <p class="muted">كل طالب بينكم وبينه اتفاق دفع: شهري، أو كل عدة أشهر، أو دفعة واحدة. سجّل كل دفعة تصل، فينتقل الموعد القادم وحده. المتأخر يظهر بالأحمر، ويظهر تنبيه في «مهامي اليوم» قبل الموعد بثلاثة أيام. الصفحة لكل الفريق.</p>
    <div class="filters"><input id="pyQ" placeholder="🔍 ابحث بالاسم أو الرقم أو الدولة" value="${esc(F.q)}" style="flex:1;min-width:220px">
      <select id="pySt"><option value="">كل الحالات</option>${['متأخر', 'قريب', 'في موعده', 'مكتمل'].map(x => `<option ${F.st === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select id="pyAct"><option value="1">الاتفاقات القائمة</option><option value="" ${F.act !== '1' ? 'selected' : ''}>الكل (مع المتوقفة)</option></select></div>
    <div class="grid k4" style="margin-bottom:12px">
      <div class="kpi"><div class="n">${all.filter(p => p.active).length}</div><div class="l">طلاب باتفاق قائم</div></div>
      <div class="kpi ${late.length ? 'red' : 'green'}"><div class="n">${late.length}</div><div class="l">متأخرون عن موعدهم</div></div>
      <div class="kpi ${soon.length ? 'orange' : ''}"><div class="n">${soon.length}</div><div class="l">موعدهم خلال 3 أيام</div></div>
      <div class="kpi green"><div class="n">${month.length}</div><div class="l">دفعات وصلت هذا الشهر</div></div></div>
    ${Object.keys(byRecv).length ? `<h2>من استلم هذا الشهر</h2>${table([{ t: 'المستلم', f: r => `<b>${esc(r[0].split('|')[0])}</b>` }, { t: 'المجموع', num: true, f: r => payAmt(r[1], r[0].split('|')[1]) }], Object.entries(byRecv))}` : ''}
    <h2>الطلاب (${rows.length})</h2>
    ${rows.length ? table([
      { t: 'الطالب', f: p => `<a href="#/payer/${p.id}"><b>${esc(p.name)}</b></a>${p.purpose ? `<br><span class="muted">${esc(p.purpose)}</span>` : ''}` },
      { t: 'الرقم', f: p => `<span dir="ltr">${esc(p.phone || '')}</span> ${p.phone ? waBtn(p.phone, `مرحبًا ${p.name}، نذكّرك بلطف بموعد الدفعة ${p.next_due || ''} بقيمة ${payAmt(p.amount, p.currency)}. شكرًا لك — أكاديمية أوسيا`, 'تذكير') : ''}` },
      { t: 'الدولة', f: p => esc(p.country || '—') },
      { t: 'الاتفاق', f: p => `${esc(planTxt(p))}<br><b>${payAmt(p.amount, p.currency)}</b>` },
      { t: 'الدفعة القادمة', f: p => { const s2 = payerState(p); return `${esc(p.next_due || '—')}<br><span class="badge ${s2[0]}">${s2[1]}</span>`; } },
      { t: 'آخر دفعة', f: p => lastRc[p.id] ? `${esc(lastRc[p.id].paid_at)}<br><span class="muted">استلمها ${esc(lastRc[p.id].received_by || '—')}</span>` : '—' },
      { t: '', f: p => `<button class="btn sm green" data-prc="${p.id}">+ وصلت دفعة</button>` }
    ], rows, p => '#/payer/' + p.id) : `<div class="empty">${all.length ? 'لا نتائج' : 'لا يوجد طلاب بعد. اضغط «+ إضافة طالب».'}</div>`}`;
  $('#addPayer').onclick = () => payerForm();
  let tm; $('#pyQ').oninput = e => { F.q = e.target.value; clearTimeout(tm); tm = setTimeout(() => { route(); setTimeout(() => { const i = $('#pyQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 350); };
  $('#pySt').onchange = e => { F.st = e.target.value; route(); };
  $('#pyAct').onchange = e => { F.act = e.target.value; route(); };
  $$('[data-prc]', main).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); payerReceiptForm(all.find(p => p.id === b.dataset.prc)); });
}
async function viewPayer(main, id) {
  const [{ data: p, error }, { data: rc }] = await Promise.all([
    sb.from('payers').select('*').eq('id', id).single(),
    sb.from('payer_receipts').select('*').eq('payer_id', id).order('paid_at', { ascending: false })
  ]);
  if (fail(error) || !p) { main.innerHTML = '<div class="empty">غير موجود</div>'; return; }
  const list = rc || [], st = payerState(p);
  const tot = {}; list.forEach(r => tot[r.currency] = (tot[r.currency] || 0) + Number(r.amount));
  main.innerHTML = `<div class="head"><h1>🧾 ${esc(p.name)} <span class="badge ${st[0]}">${st[1]}</span></h1><div><a class="btn" href="#/payers">→ كل الطلاب</a> <button class="btn green" id="pRc">+ وصلت دفعة</button> <button class="btn" id="pEd">تعديل</button> ${isAdmin() ? '<button class="btn danger" id="pDel">حذف</button>' : ''}</div></div>
    <div class="grid c2"><div class="card"><dl class="dl">
      <dt>الرقم</dt><dd><span dir="ltr">${esc(p.phone || '—')}</span> ${p.phone ? waBtn(p.phone, `مرحبًا ${p.name}، نذكّرك بلطف بموعد الدفعة ${p.next_due || ''} بقيمة ${payAmt(p.amount, p.currency)}. شكرًا لك — أكاديمية أوسيا`, 'تذكير بالدفع') : ''}</dd>
      <dt>الدولة</dt><dd>${esc(p.country || '—')}</dd>
      <dt>البرنامج / مقابل</dt><dd>${esc(p.purpose || '—')}</dd>
      <dt>الاتفاق</dt><dd>${esc(planTxt(p))} — <b>${payAmt(p.amount, p.currency)}</b></dd>
      <dt>الدفعة القادمة</dt><dd><b>${esc(p.next_due || '—')}</b></dd>
      <dt>يستلم عادةً</dt><dd>${esc(p.default_receiver || '—')}</dd>
      <dt>بدأ الاتفاق</dt><dd>${esc(p.start_date || '—')}</dd></dl>
      ${p.notes ? `<p style="white-space:pre-wrap">${esc(p.notes)}</p>` : ''}</div>
      <div class="card"><h3>مجموع ما وصل منه</h3>${Object.keys(tot).length ? Object.entries(tot).map(([c, n]) => `<div class="kpi green" style="margin-bottom:6px"><div class="n">${payAmt(n, c)}</div><div class="l">${list.filter(r => r.currency === c).length} دفعة</div></div>`).join('') : '<div class="empty">لم تصل أي دفعة بعد</div>'}</div></div>
    <h2>سجل الدفعات</h2>
    ${list.length ? table([
      { t: 'التاريخ', f: r => esc(r.paid_at) },
      { t: 'المبلغ', num: true, f: r => `<b>${payAmt(r.amount, r.currency)}</b>` },
      { t: 'مين استلمها', f: r => `<b>${esc(r.received_by || '—')}</b>` },
      { t: 'ملاحظة', f: r => esc(r.note || '') },
      { t: '', f: r => `<button class="btn sm" data-re="${r.id}">تعديل</button>${isAdmin() ? ` <button class="btn sm danger" data-rd="${r.id}">حذف</button>` : ''}` }
    ], list) : '<div class="empty">لا توجد دفعات مسجّلة</div>'}`;
  $('#pRc').onclick = () => payerReceiptForm(p);
  $('#pEd').onclick = () => payerForm(p);
  if ($('#pDel')) $('#pDel').onclick = async () => { if (!confirm('حذف «' + p.name + '» وكل سجل دفعاته نهائيًا؟ (إذا انتهى الاتفاق، الأفضل «تعديل» وإلغاء «الاتفاق ما زال قائمًا»)')) return;
    const { error: e } = await sb.from('payers').delete().eq('id', p.id); if (fail(e)) return; toast('تم الحذف'); location.hash = '#/payers'; };
  $$('[data-re]', main).forEach(b => b.onclick = () => payerReceiptForm(p, list.find(r => r.id === b.dataset.re)));
  $$('[data-rd]', main).forEach(b => b.onclick = async () => { if (!confirm('حذف هذه الدفعة؟')) return;
    const { error: e } = await sb.from('payer_receipts').delete().eq('id', b.dataset.rd); if (fail(e)) return; toast('تم الحذف'); route(); });
}

sb.auth.onAuthStateChange((ev) => {
  if (ev === 'SIGNED_OUT') { S.me = null; }
  if (ev === 'PASSWORD_RECOVERY') { PW_RECOVERY = true; if (S.me && $('#chpass')) { PW_RECOVERY = false; $('#chpass').click(); } }
});
boot();
})();
