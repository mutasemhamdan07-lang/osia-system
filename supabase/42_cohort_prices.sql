-- 42) سعر الدورة أو الدبلوم في جدول الدورات الشهري، قبل الخصم وبعده، بالدولار الأمريكي
--     الإدخال والتعديل: الإدارة (معتصم وسالي) + «متابعة وشهادات» (براءة)، عبر can_schedule() من الملف 21. المبيعات تقرأ فقط.
alter table public.cohorts add column if not exists price_before_usd numeric(10,2);
alter table public.cohorts add column if not exists price_after_usd  numeric(10,2);

alter table public.cohorts drop constraint if exists cohorts_prices_ok;
alter table public.cohorts add constraint cohorts_prices_ok
  check (price_before_usd >= 0 and price_after_usd >= 0 and price_after_usd <= price_before_usd);
select 'ok' as result;
