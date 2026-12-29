-- 32) تصاميم الدورات: لكل دورة في الشهر حالة البوست والستوري والريلز وملفاتها. للإدارة فقط (معتصم وسالي).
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
create table if not exists public.course_design_files (
  id          uuid primary key default gen_random_uuid(),
  design_id   uuid not null references public.course_designs(id) on delete cascade,
  kind        text not null check (kind in ('post','story','reel')),
  path        text,          -- ملف داخل حاوية designs
  link        text,          -- أو رابط خارجي للملفات الكبيرة
  name        text,
  size_bytes  bigint,
  created_at  timestamptz not null default now(),
  check (path is not null or link is not null)
);
create index if not exists course_design_files_design on public.course_design_files(design_id);

alter table public.course_designs      enable row level security;
alter table public.course_design_files enable row level security;
drop policy if exists p_cd_admin on public.course_designs;
create policy p_cd_admin on public.course_designs for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_cdf_admin on public.course_design_files;
create policy p_cdf_admin on public.course_design_files for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.course_designs, public.course_design_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('designs', 'designs', false, 52428800)
on conflict (id) do nothing;
drop policy if exists designs_admin on storage.objects;
create policy designs_admin on storage.objects for all to authenticated
  using (bucket_id = 'designs' and public.is_admin()) with check (bucket_id = 'designs' and public.is_admin());
select 'ok' as result;
