-- 39) أكثر من مدرب في الدورة الواحدة: لكل مدرب يومه ومحاضراته، ومحاضرة واحدة في الأسبوع
--     trainer_plan = { "mode": "seq|alt", "trainers": [{ "id", "name", "day" }], "order": ["id", ...] }  (day: 0=الأحد ... 6=السبت)
--     لا يحتوي أي مبلغ، لأن كل الفريق يقرأ جدول الدورات. وإذا كان فارغًا فالدورة بمدرب واحد كما كانت.
alter table public.cohorts add column if not exists trainer_plan jsonb;

-- أجر كل مدرب ودفعه: الإدارة فقط
create table if not exists public.cohort_trainer_pay (
  id           uuid primary key default gen_random_uuid(),
  cohort_id    uuid not null references public.cohorts(id) on delete cascade,
  trainer_id   text not null,             -- رقم المدرب داخل trainer_plan
  trainer_name text,
  day_rate     numeric(10,2),             -- أجر المحاضرة (اليوم التدريبي) بالدولار
  paid         boolean not null default false,
  paid_at      date,
  paid_jod     numeric(10,2),
  expense_id   uuid references public.expenses(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (cohort_id, trainer_id)
);
alter table public.cohort_trainer_pay enable row level security;
drop policy if exists p_cohort_trainer_pay_admin on public.cohort_trainer_pay;
create policy p_cohort_trainer_pay_admin on public.cohort_trainer_pay for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.cohort_trainer_pay from anon;
grant select, insert, update, delete on public.cohort_trainer_pay to authenticated;
select 'ok' as result;
