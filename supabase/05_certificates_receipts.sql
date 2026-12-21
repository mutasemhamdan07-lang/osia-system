-- =====================================================================
-- 05) الشهادات + ربط التقرير اليومي بالعملاء
-- يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

-- جهة الشهادة الافتراضية لكل برنامج، وجهة الشهادة المطلوبة لكل طالب
-- القيم: british_special | british_medical | west_bridge | aqaba | osia
alter table public.programs    add column if not exists cert_body text;
alter table public.enrollments add column if not exists cert_body text;
alter table public.enrollments add column if not exists attendance_ok boolean;

-- تعبئة أولية حسب القسم (تُعدَّل من صفحة البرامج)
update public.programs set cert_body = case
    when department in ('التربية الخاصة','النطق واللغة','علم النفس','علم النفس والإرشاد') then 'british_special'
    when department in ('الصيدلة والصناعات الدوائية','الصيدلة','الصناعات الدوائية','المختبرات الطبية والجودة الصحية','المختبرات','الجودة الصحية') then 'british_medical'
    when department in ('التربية والتعليم') then 'aqaba'
    else 'osia' end
 where cert_body is null;

-- ربط المحادثة في التقرير اليومي بملف العميل
alter table public.chat_logs add column if not exists lead_id uuid references public.leads(id) on delete set null;
alter table public.chat_logs add column if not exists next_follow_up date;
