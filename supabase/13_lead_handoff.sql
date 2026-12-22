-- =====================================================================
-- 13) تحويل العميل من موظفة المسنجر إلى البائع (مثلاً من نور/فرح إلى سامر)
--   referred_by : من جاب العميل (يبقى ثابتًا لحساب العمولة والأداء)
--   handed_at   : وقت التحويل — إذا لم يُسجَّل تواصل بعده يظهر تنبيه عند المستلم
--   handoff_note: ماذا قال الطالب في المسنجر
-- =====================================================================
alter table public.leads add column if not exists referred_by  uuid references public.profiles(id);
alter table public.leads add column if not exists handed_at    timestamptz;
alter table public.leads add column if not exists handoff_note text;
create index if not exists leads_referred_idx on public.leads (referred_by);
create index if not exists leads_handed_idx   on public.leads (handed_at);
