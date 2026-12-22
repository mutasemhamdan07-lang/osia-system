-- =====================================================================
-- (11) إغلاق دائرة المال:
--   أ) حركات النقد: سحب من صرافة/بنك، إيداع، تحويل بين الحسابات
--   ب) الرواتب: الموظفون، كشف الشهر، السلف، العمولات
--   ج) مستحقات المدربين: تاريخ نهاية الدورة + الدفع بعد أسبوع
-- آمن للتشغيل أكثر من مرة
-- =====================================================================

-- أ) حركات النقد (كل المبالغ بالدينار)
create table if not exists public.money_moves (
  id           uuid primary key default gen_random_uuid(),
  moved_at     date not null default (now() at time zone 'Asia/Amman')::date,
  from_account uuid not null references public.money_accounts(id),
  to_account   uuid not null references public.money_accounts(id),
  amount_jod   numeric(12,2) not null check (amount_jod > 0),
  fee_jod      numeric(12,2) not null default 0,       -- عمولة السحب/التحويل إن وجدت
  notes        text,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  check (from_account <> to_account)
);
create index if not exists money_moves_date_idx on public.money_moves(moved_at);

-- ب) الرواتب
create table if not exists public.staff_pay (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  fund_key   text not null default 'sal_staff' references public.funds(key),
  base_jod   numeric(10,2) not null default 0,
  profile_id uuid references public.profiles(id),
  active     boolean not null default true,
  notes      text,
  created_at timestamptz not null default now()
);

create table if not exists public.salary_advances (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff_pay(id) on delete cascade,
  given_at    date not null default (now() at time zone 'Asia/Amman')::date,
  deduct_month date not null,                          -- أول يوم من الشهر الذي تُخصم من راتبه
  amount_jod  numeric(10,2) not null check (amount_jod > 0),
  account_id  uuid references public.money_accounts(id),
  expense_id  uuid references public.expenses(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now()
);

create table if not exists public.payroll (
  id             uuid primary key default gen_random_uuid(),
  month          date not null,                        -- أول يوم من الشهر
  staff_id       uuid not null references public.staff_pay(id) on delete cascade,
  base_jod       numeric(10,2) not null default 0,
  commission_jod numeric(10,2) not null default 0,
  bonus_jod      numeric(10,2) not null default 0,
  deduction_jod  numeric(10,2) not null default 0,
  advance_jod    numeric(10,2) not null default 0,     -- السلف المخصومة هذا الشهر
  net_jod        numeric(10,2) generated always as (base_jod + commission_jod + bonus_jod - deduction_jod - advance_jod) stored,
  paid           boolean not null default false,
  paid_at        date,
  account_id     uuid references public.money_accounts(id),
  expense_id     uuid references public.expenses(id) on delete set null,
  notes          text,
  created_at     timestamptz not null default now(),
  unique (month, staff_id)
);

-- الموظفون مبدئيًا: موظف لكل صندوق رواتب، والراتب يُؤخذ من قيمة الصندوق في قاعدة البيانات
-- (لا توجد أرقام رواتب في هذا الملف لأن المستودع عام) — يمكن تعديلهم وتقسيم فريق المبيعات من الصفحة
insert into public.staff_pay (name, fund_key, base_jod, notes)
select f.name, f.key, f.value, 'عدّل الاسم والمبلغ من صفحة الرواتب'
  from public.funds f
 where f.key like 'sal\_%' and f.currency = 'JOD'
   and not exists (select 1 from public.staff_pay);

-- ج) المدربون
alter table public.cohorts add column if not exists end_date date;
alter table public.cohorts add column if not exists trainer_paid boolean not null default false;
alter table public.cohorts add column if not exists trainer_paid_at date;
alter table public.cohorts add column if not exists trainer_paid_jod numeric(10,2);
alter table public.cohorts add column if not exists trainer_expense_id uuid references public.expenses(id) on delete set null;

-- الصلاحيات: الإدارة فقط
alter table public.money_moves     enable row level security;
alter table public.staff_pay       enable row level security;
alter table public.salary_advances enable row level security;
alter table public.payroll         enable row level security;
drop policy if exists p_money_moves_admin on public.money_moves;
create policy p_money_moves_admin on public.money_moves for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_staff_pay_admin on public.staff_pay;
create policy p_staff_pay_admin on public.staff_pay for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_salary_adv_admin on public.salary_advances;
create policy p_salary_adv_admin on public.salary_advances for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_payroll_admin on public.payroll;
create policy p_payroll_admin on public.payroll for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.money_moves, public.staff_pay, public.salary_advances, public.payroll from anon;
grant select, insert, update, delete on public.money_moves, public.staff_pay, public.salary_advances, public.payroll to authenticated;
