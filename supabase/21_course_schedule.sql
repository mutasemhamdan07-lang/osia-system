-- 21) جدول الدورات الشهري: أيام الأسبوع والساعات وعدد الجلسات لكل دفعة
--     الإنشاء والتعديل: الإدارة + «متابعة وشهادات» (براءة). المبيعات تقرأ فقط.
alter table public.cohorts add column if not exists days_of_week   int[];          -- 0=الأحد ... 6=السبت
alter table public.cohorts add column if not exists time_from      time;
alter table public.cohorts add column if not exists time_to        time;
alter table public.cohorts add column if not exists sessions_count int;
alter table public.cohorts add column if not exists total_hours    numeric(6,1);

create or replace function public.can_schedule() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','operations'), false)
$$;

drop policy if exists p_cohorts_ins on public.cohorts;
create policy p_cohorts_ins on public.cohorts for insert with check (public.can_schedule());
drop policy if exists p_cohorts_upd on public.cohorts;
create policy p_cohorts_upd on public.cohorts for update using (public.can_schedule()) with check (public.can_schedule());
