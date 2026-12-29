-- 32) تصاميم الدورات: لكل دورة في الشهر علامة صح للبوست والستوري والريلز (بلا رفع ملفات). للإدارة فقط (معتصم وسالي).
create table if not exists public.course_designs (
  id          uuid primary key default gen_random_uuid(),
  month       date not null check (extract(day from month) = 1),
  program_id  uuid not null references public.programs(id) on delete cascade,
  post_ready  boolean not null default false,
  story_ready boolean not null default false,
  reel_ready  boolean not null default false,
  notes       text,
  created_at  timestamptz not null default now(),
  unique (month, program_id)
);
alter table public.course_designs      enable row level security;
drop policy if exists p_cd_admin on public.course_designs;
create policy p_cd_admin on public.course_designs for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.course_designs to authenticated;
select 'ok' as result;
