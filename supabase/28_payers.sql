-- 28) متابعة الدافعين: أشخاص أو جهات بينكم وبينهم اتفاق دفع (شهري / كل عدة أشهر / مرة واحدة)
-- مع سجل لكل دفعة: متى، كم، ومن استلمها (سالي، معتصم، البنك...). للإدارة فقط
create table if not exists public.payers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  phone         text,
  country       text,
  purpose       text,
  plan          text not null default 'monthly' check (plan in ('monthly','every_n','once')),
  every_months  int not null default 1 check (every_months between 1 and 24),
  amount        numeric(12,2),
  currency      text not null default 'JOD',
  start_date    date default current_date,
  next_due      date,
  default_receiver text,
  active        boolean not null default true,
  notes         text,
  created_by    uuid references public.profiles(id) default auth.uid(),
  created_at    timestamptz not null default now()
);
create table if not exists public.payer_receipts (
  id           uuid primary key default gen_random_uuid(),
  payer_id     uuid not null references public.payers(id) on delete cascade,
  paid_at      date not null default current_date,
  amount       numeric(12,2) not null check (amount > 0),
  currency     text not null default 'JOD',
  received_by  text,
  note         text,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists payer_receipts_p on public.payer_receipts(payer_id, paid_at desc);
alter table public.payers enable row level security;
alter table public.payer_receipts enable row level security;
drop policy if exists p_payers_admin on public.payers;
create policy p_payers_admin on public.payers for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_payrc_admin on public.payer_receipts;
create policy p_payrc_admin on public.payer_receipts for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.payers, public.payer_receipts to authenticated;
select 'ok' as result;
