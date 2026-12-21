-- =====================================================================
-- 03) الحسابات الإعلانية (للإدارة فقط)
-- كل حساب: البرنامج الذي يعلن عنه الآن، الصرف اليومي، الرصيد المتبقي.
-- كل تحديث يُحفظ في سجل يومي (سطر واحد لكل حساب في كل يوم).
-- يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

create table if not exists public.ad_accounts (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  program_id   uuid references public.programs(id),
  daily_spend  numeric(10,2) not null default 0,
  balance      numeric(10,2) not null default 0,
  active       boolean not null default true,
  notes        text,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now()
);

create table if not exists public.ad_account_log (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.ad_accounts(id) on delete cascade,
  log_date     date not null default current_date,
  program_id   uuid references public.programs(id),
  daily_spend  numeric(10,2) not null default 0,
  balance      numeric(10,2) not null default 0,
  notes        text,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (account_id, log_date)
);
create index if not exists ad_account_log_date on public.ad_account_log(log_date);

alter table public.ad_accounts    enable row level security;
alter table public.ad_account_log enable row level security;

drop policy if exists p_ad_accounts_admin on public.ad_accounts;
create policy p_ad_accounts_admin on public.ad_accounts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_ad_log_admin on public.ad_account_log;
create policy p_ad_log_admin on public.ad_account_log for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.ad_accounts, public.ad_account_log from anon;
grant select, insert, update, delete on public.ad_accounts, public.ad_account_log to authenticated;

insert into public.ad_accounts (name) values
  ('Osia 25'), ('Osia 24'), ('Osia 19'), ('Osia 15'), ('Osia 22'),
  ('Pharmacy'), ('Medical analysis 1'), ('Medical 2'), ('Medical 3'),
  ('Speech and language'), ('Autism 3'), ('Special education')
on conflict (name) do nothing;
