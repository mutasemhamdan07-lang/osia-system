-- =====================================================================
-- 07) المحاسبة — المرحلة الأولى: الحسابات المالية والحوالات الواردة
-- كل حوالة تصل تُسجَّل هنا مرة واحدة، ثم تُربط بدفعات الطلاب (payments.transfer_id).
-- للإدارة فقط. يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

-- الحسابات التي تصل إليها الأموال (بنك، شركة حوالات، PayPal، صندوق نقدي...)
create table if not exists public.money_accounts (
  id               uuid primary key default gen_random_uuid(),
  name             text not null unique,
  kind             text not null default 'bank' check (kind in ('bank','transfer','paypal','cash','other')),
  currency         text not null default 'USD',
  holder           text,                       -- باسم من الحساب
  opening_balance  numeric(12,2) not null default 0,   -- بعملة الحساب
  opening_date     date not null default current_date,
  active           boolean not null default true,
  notes            text,
  created_at       timestamptz not null default now()
);

create sequence if not exists public.transfer_seq start 1001;

-- الحوالات الواردة
create table if not exists public.transfers (
  id               uuid primary key default gen_random_uuid(),
  ref_no           text unique not null default ('TR' || nextval('public.transfer_seq')),
  account_id       uuid references public.money_accounts(id),
  received_at      date not null default (now() at time zone 'Asia/Amman')::date,
  kind             text not null default 'student' check (kind in ('student','other')),  -- من طالب / دخل آخر
  sender_name      text,
  sender_country   text,
  method           text not null default 'bank'
                   check (method in ('bank','western_union','moneygram','paypal','exchange','cash','other')),
  amount           numeric(12,2) not null check (amount > 0),   -- المبلغ بعملة الحوالة
  currency         text not null default 'USD',
  rate_to_usd      numeric(12,6) not null default 1,            -- كم دولار يساوي 1 من عملة الحوالة
  amount_usd       numeric(12,2) generated always as (round(amount * rate_to_usd, 2)) stored,
  fee_usd          numeric(12,2) not null default 0,            -- عمولة الحوالة على الأكاديمية
  net_usd          numeric(12,2) generated always as (round(amount * rate_to_usd, 2) - fee_usd) stored,
  reference        text,                                        -- رقم الحوالة / MTCN / مرجع البنك
  notes            text,
  created_by       uuid references public.profiles(id) default auth.uid(),
  created_at       timestamptz not null default now()
);
create index if not exists transfers_date_idx on public.transfers(received_at);
create index if not exists transfers_acc_idx on public.transfers(account_id);

-- ربط دفعات الطلاب بالحوالة التي وصلت فيها
alter table public.payments add column if not exists transfer_id uuid references public.transfers(id) on delete set null;
create index if not exists payments_transfer_idx on public.payments(transfer_id);

-- الحوالة مع مجموع ما رُبط منها بدفعات الطلاب
create or replace view public.transfer_status with (security_invoker = true) as
select t.*,
       coalesce((select sum(p.amount) from public.payments p where p.transfer_id = t.id), 0)::numeric(12,2) as matched_usd,
       (select count(*) from public.payments p where p.transfer_id = t.id) as payments_count
  from public.transfers t;

alter table public.money_accounts enable row level security;
alter table public.transfers      enable row level security;

drop policy if exists p_money_accounts_admin on public.money_accounts;
create policy p_money_accounts_admin on public.money_accounts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_transfers_admin on public.transfers;
create policy p_transfers_admin on public.transfers for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.money_accounts, public.transfers, public.transfer_status from anon;
grant select, insert, update, delete on public.money_accounts, public.transfers to authenticated;
grant select on public.transfer_status to authenticated;
grant usage, select on sequence public.transfer_seq to authenticated;

-- حسابات مبدئية (تُعدَّل أرصدتها وأسماؤها من صفحة الحسابات المالية)
insert into public.money_accounts (name, kind, currency, holder) values
  ('بنك الاتحاد', 'bank', 'JOD', 'Sally Salem Khazer'),
  ('حوالات مالية (ويسترن يونيون / TransFast)', 'transfer', 'USD', null),
  ('PayPal', 'paypal', 'USD', null),
  ('الصندوق النقدي', 'cash', 'JOD', null)
on conflict (name) do nothing;
