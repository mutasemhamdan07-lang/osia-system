-- =====================================================================
-- نظام أوسيا OSIA — قاعدة البيانات (المرحلة الأولى)
-- شغّل هذا الملف مرة واحدة في Supabase: SQL Editor → New query → Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) الموظفون والأدوار
--    admin      = الإدارة (معتصم، سالي) — ترى كل شيء بما فيه المالية والتقارير
--    sales      = فريق المبيعات (سامر، بيان، نور، فرح)
--    operations = المتابعة والشهادات والجلسات (براءة)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  phone       text,
  role        text not null default 'sales' check (role in ('admin','sales','operations')),
  active      boolean not null default false,   -- أي حساب جديد يبقى موقوفًا حتى تفعّله الإدارة
  created_at  timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() is not null
$$;

-- عند إنشاء مستخدم جديد يُنشأ له ملف تلقائيًا بدور "مبيعات" لكنه موقوف حتى تفعّله الإدارة
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2) كتالوج البرامج (دبلومات، دورات، ورش)
-- ---------------------------------------------------------------------
create table if not exists public.programs (
  id              uuid primary key default gen_random_uuid(),
  name_ar         text not null unique,
  name_en         text,
  kind            text not null check (kind in ('diploma','course','workshop')),
  department      text not null,
  hours           text,
  list_price_usd  numeric(10,2),
  certificate_body text,
  aliases         text,           -- أسماء أخرى ظهر بها البرنامج، مفصولة بـ ؛
  active          boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3) الدفعات / الشُّعب (كل مرة يُطرح فيها البرنامج)
-- ---------------------------------------------------------------------
create table if not exists public.cohorts (
  id               uuid primary key default gen_random_uuid(),
  program_id       uuid not null references public.programs(id),
  title            text,                 -- مثال: دفعة يناير 2027
  start_date       date,
  schedule_text    text,                 -- مثال: السبت والثلاثاء 6-9 مساءً بتوقيت الأردن
  trainer_name     text,
  trainer_day_rate numeric(10,2),        -- أجر اليوم التدريبي بالدولار
  training_days    int,
  min_students     int not null default 5,
  target_students  int not null default 10,
  status           text not null default 'collecting'
                   check (status in ('collecting','scheduled','running','finished','cancelled')),
  whatsapp_group   text,
  notes            text,
  created_by       uuid references public.profiles(id) default auth.uid(),
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4) العملاء المحتملون (كل شخص يتواصل معنا)
-- ---------------------------------------------------------------------
create table if not exists public.leads (
  id               uuid primary key default gen_random_uuid(),
  full_name        text,
  phone            text not null,
  country          text,
  city             text,
  specialty        text,
  program_id       uuid references public.programs(id),
  cohort_id        uuid references public.cohorts(id),
  source           text not null default 'facebook'
                   check (source in ('facebook','instagram','whatsapp','messenger','referral','website','other')),
  campaign         text,
  owner_id         uuid references public.profiles(id) default auth.uid(),  -- البائع المسؤول
  status           text not null default 'new'
                   check (status in ('new','contacted','interested','waiting','reserved','enrolled','not_interested','lost')),
  temperature      text check (temperature in ('hot','warm','cold')),
  objection        text check (objection in ('price','time','content','trust','payment_method','other')),
  objection_details text,
  next_follow_up   date,
  follow_up_count  int not null default 0,
  last_contact_at  timestamptz,
  notes            text,
  created_by       uuid references public.profiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists leads_phone_idx on public.leads (phone);
create index if not exists leads_next_idx  on public.leads (next_follow_up);
create index if not exists leads_owner_idx on public.leads (owner_id);

-- ---------------------------------------------------------------------
-- 5) سجل المتابعات (كل تواصل مع العميل)
-- ---------------------------------------------------------------------
create table if not exists public.follow_ups (
  id             uuid primary key default gen_random_uuid(),
  lead_id        uuid not null references public.leads(id) on delete cascade,
  by_id          uuid references public.profiles(id) default auth.uid(),
  channel        text default 'whatsapp' check (channel in ('whatsapp','call','messenger','instagram','other')),
  result         text,
  notes          text,
  next_follow_up date,
  created_at     timestamptz not null default now()
);

-- تحديث بيانات العميل تلقائيًا بعد كل متابعة
create or replace function public.after_follow_up() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.leads
     set follow_up_count = follow_up_count + 1,
         last_contact_at = new.created_at,
         next_follow_up  = new.next_follow_up,
         status = case when status = 'new' then 'contacted' else status end,
         updated_at = now()
   where id = new.lead_id;
  return new;
end $$;
drop trigger if exists trg_after_follow_up on public.follow_ups;
create trigger trg_after_follow_up after insert on public.follow_ups
for each row execute function public.after_follow_up();

-- ---------------------------------------------------------------------
-- 6) التسجيلات (الطالب الفعلي في دفعة معينة) والفواتير
-- ---------------------------------------------------------------------
create sequence if not exists public.invoice_seq start 241406;

create table if not exists public.enrollments (
  id             uuid primary key default gen_random_uuid(),
  invoice_no     text unique not null default ('INV' || nextval('public.invoice_seq')),
  lead_id        uuid not null references public.leads(id),
  program_id     uuid not null references public.programs(id),
  cohort_id      uuid references public.cohorts(id),
  seller_id      uuid references public.profiles(id) default auth.uid(),
  list_price     numeric(10,2) not null default 0,   -- السعر الأصلي
  agreed_price   numeric(10,2) not null,             -- السعر المتفق عليه بعد الخصم
  scholarship    text,                               -- نوع المنحة / الخصم
  status         text not null default 'reserved'
                 check (status in ('reserved','active','completed','withdrawn','refunded')),
  in_group       boolean not null default false,     -- هل أُضيف لجروب الواتساب
  left_group     boolean not null default false,
  certificate_no text unique,
  certificate_issued_at date,
  exam_passed    boolean,
  notes          text,
  created_at     timestamptz not null default now()
);

create table if not exists public.installments (
  id             uuid primary key default gen_random_uuid(),
  enrollment_id  uuid not null references public.enrollments(id) on delete cascade,
  due_date       date not null,
  amount         numeric(10,2) not null check (amount > 0),
  note           text
);

create sequence if not exists public.receipt_seq start 1001;

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  receipt_no     text unique not null default ('RC' || nextval('public.receipt_seq')),
  enrollment_id  uuid not null references public.enrollments(id) on delete cascade,
  amount         numeric(10,2) not null check (amount > 0),   -- بالدولار
  method         text not null default 'bank'
                 check (method in ('bank','western_union','moneygram','paypal','exchange','cash','other')),
  paid_at        date not null default current_date,
  reference      text,
  verified       boolean not null default false,
  verified_by    uuid references public.profiles(id),
  notes          text,
  created_by     uuid references public.profiles(id) default auth.uid(),
  created_at     timestamptz not null default now()
);

-- تأكيد الدفعة (verified) فقط للإدارة أو براءة
create or replace function public.guard_payment_verify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.verified is distinct from coalesce(old.verified,false) then
    if public.my_role() not in ('admin','operations') then
      raise exception 'تأكيد الدفعات مسموح للإدارة وقسم المتابعة فقط';
    end if;
    new.verified_by := case when new.verified then auth.uid() else null end;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_payment on public.payments;
create trigger trg_guard_payment before insert or update on public.payments
for each row execute function public.guard_payment_verify();

-- عند أول دفعة يصبح التسجيل "فعّال" والعميل "مسجّل"
create or replace function public.after_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.enrollments set status = 'active'
   where id = new.enrollment_id and status = 'reserved';
  update public.leads set status = 'enrolled', updated_at = now()
   where id = (select lead_id from public.enrollments where id = new.enrollment_id);
  return new;
end $$;
drop trigger if exists trg_after_payment on public.payments;
create trigger trg_after_payment after insert on public.payments
for each row execute function public.after_payment();

-- ---------------------------------------------------------------------
-- 7) المصاريف (للإدارة فقط)
-- ---------------------------------------------------------------------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid references public.cohorts(id),
  program_id  uuid references public.programs(id),
  category    text not null check (category in ('trainer','ads','salary','commission','tools','other')),
  amount      numeric(10,2) not null,
  spent_at    date not null default current_date,
  notes       text,
  created_by  uuid references public.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7ب) إعدادات النظام (معلومات الدفع على الفاتورة، قوالب الرسائل...)
--      تُحفظ في قاعدة البيانات وليس في الكود، لأن الكود قد يكون عامًا على GitHub
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  key    text primary key,
  value  text not null default ''
);
insert into public.settings (key, value) values
  ('academy_name', 'OSIA- Open Skies International Academy'),
  ('invoice_payment_info', ''),
  ('academy_name_ar', 'أكاديمية أوسيا'),
  ('academy_contact', '00962792707020
info@osia-open.net'),
  ('invoice_pay_bank', 'اكتب هنا بيانات الحساب البنكي (الاسم، IBAN، SWIFT، العملة)'),
  ('invoice_pay_transfer', 'اكتب هنا بيانات الحوالات المالية (الجهة واسم المستلم)'),
  ('invoice_footer', 'شكرًا لاختياركم أكاديمية أوسيا'),
  ('wa_first_contact', 'مرحبًا {name} 🌷 معك {seller} من أكاديمية أوسيا بخصوص {program}. يسعدني أساعدك بأي استفسار.'),
  ('wa_follow_up', 'مرحبًا {name}، حابب أطمئن عليك وأعرف إذا عندك أي سؤال عن {program} 🙏'),
  ('wa_payment_reminder', 'مرحبًا {name}، نذكّرك بأن عليك دفعة مستحقة بقيمة {amount}$ لبرنامج {program} بتاريخ {due}. شكرًا لك 🌷'),
  ('wa_cohort_start', 'مرحبًا {name}، يسعدنا إبلاغك أن {program} سيبدأ بتاريخ {date}. يرجى إتمام الدفع لتأكيد مقعدك.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 8) واجهات جاهزة (Views) للحسابات
-- ---------------------------------------------------------------------
create or replace view public.enrollment_balances with (security_invoker = true) as
select e.id as enrollment_id,
       e.invoice_no, e.lead_id, e.program_id, e.cohort_id, e.seller_id, e.status,
       e.agreed_price,
       coalesce((select sum(p.amount) from public.payments p where p.enrollment_id = e.id), 0) as paid,
       e.agreed_price - coalesce((select sum(p.amount) from public.payments p where p.enrollment_id = e.id), 0) as balance,
       -- المبلغ المستحق حتى اليوم حسب الأقساط ناقص المدفوع
       greatest(0,
         coalesce((select sum(i.amount) from public.installments i where i.enrollment_id = e.id and i.due_date <= current_date), 0)
         - coalesce((select sum(p.amount) from public.payments p where p.enrollment_id = e.id), 0)) as overdue,
       (select min(i.due_date) from public.installments i
         where i.enrollment_id = e.id
           and (select coalesce(sum(i2.amount),0) from public.installments i2 where i2.enrollment_id = e.id and i2.due_date <= i.due_date)
               > coalesce((select sum(p.amount) from public.payments p where p.enrollment_id = e.id), 0)) as next_due_date
from public.enrollments e;

create or replace view public.cohort_stats with (security_invoker = true) as
select c.id as cohort_id,
       (select count(*) from public.leads l where l.cohort_id = c.id and l.status in ('interested','waiting','reserved')) as waiting,
       (select count(*) from public.enrollments e where e.cohort_id = c.id and e.status in ('reserved','active','completed')) as enrolled,
       (select count(*) from public.enrollments e where e.cohort_id = c.id and e.status in ('active','completed')) as paying,
       (select coalesce(sum(p.amount),0) from public.payments p join public.enrollments e on e.id = p.enrollment_id where e.cohort_id = c.id) as collected
from public.cohorts c;

-- ---------------------------------------------------------------------
-- 9) الصلاحيات (Row Level Security)
-- ---------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.programs     enable row level security;
alter table public.cohorts      enable row level security;
alter table public.leads        enable row level security;
alter table public.follow_ups   enable row level security;
alter table public.enrollments  enable row level security;
alter table public.installments enable row level security;
alter table public.payments     enable row level security;
alter table public.expenses     enable row level security;
alter table public.settings     enable row level security;
drop policy if exists p_settings_read on public.settings;
create policy p_settings_read on public.settings for select using (public.is_staff());
drop policy if exists p_settings_admin on public.settings;
create policy p_settings_admin on public.settings for all using (public.is_admin()) with check (public.is_admin());

-- profiles
drop policy if exists p_profiles_read on public.profiles;
create policy p_profiles_read on public.profiles for select using (public.is_staff() or id = auth.uid());
drop policy if exists p_profiles_admin on public.profiles;
create policy p_profiles_admin on public.profiles for all using (public.is_admin()) with check (public.is_admin());

-- programs: الكل يقرأ، الإدارة تعدّل
drop policy if exists p_programs_read on public.programs;
create policy p_programs_read on public.programs for select using (public.is_staff());
drop policy if exists p_programs_admin on public.programs;
create policy p_programs_admin on public.programs for all using (public.is_admin()) with check (public.is_admin());

-- cohorts / leads / follow_ups / enrollments / installments / payments: كل الفريق، والحذف للإدارة
do $$
declare t text;
begin
  foreach t in array array['cohorts','leads','follow_ups','enrollments','installments','payments'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_sel', t);
    execute format('create policy %I on public.%I for select using (public.is_staff())', 'p_'||t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_ins', t);
    execute format('create policy %I on public.%I for insert with check (public.is_staff())', 'p_'||t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_upd', t);
    execute format('create policy %I on public.%I for update using (public.is_staff()) with check (public.is_staff())', 'p_'||t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_del', t);
    execute format('create policy %I on public.%I for delete using (public.is_admin())', 'p_'||t||'_del', t);
  end loop;
end $$;

-- expenses: الإدارة فقط
drop policy if exists p_expenses_admin on public.expenses;
create policy p_expenses_admin on public.expenses for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 10) تقارير الإدارة (دوال لا يستطيع غير المدير تشغيلها)
-- ---------------------------------------------------------------------
create or replace function public.admin_report(p_from date, p_to date)
returns json language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select json_build_object(
    'leads',        (select count(*) from leads where created_at::date between p_from and p_to),
    'enrollments',  (select count(*) from enrollments where created_at::date between p_from and p_to),
    'revenue',      (select coalesce(sum(amount),0) from payments where paid_at between p_from and p_to),
    'revenue_verified', (select coalesce(sum(amount),0) from payments where verified and paid_at between p_from and p_to),
    'expenses',     (select coalesce(sum(amount),0) from expenses where spent_at between p_from and p_to),
    'by_seller',    (select coalesce(json_agg(x order by x.revenue desc),'[]') from (
                       select coalesce(pr.full_name,'—') as name,
                              (select count(*) from leads l where l.owner_id = pr.id and l.created_at::date between p_from and p_to) as leads,
                              (select count(*) from enrollments e where e.seller_id = pr.id and e.created_at::date between p_from and p_to) as enrollments,
                              (select coalesce(sum(p.amount),0) from payments p join enrollments e on e.id = p.enrollment_id
                                where e.seller_id = pr.id and p.paid_at between p_from and p_to) as revenue
                         from profiles pr) x),
    'by_program',   (select coalesce(json_agg(x order by x.revenue desc),'[]') from (
                       select pg.name_ar as name,
                              (select count(*) from leads l where l.program_id = pg.id and l.created_at::date between p_from and p_to) as leads,
                              (select count(*) from enrollments e where e.program_id = pg.id and e.created_at::date between p_from and p_to) as enrollments,
                              (select coalesce(sum(p.amount),0) from payments p join enrollments e on e.id = p.enrollment_id
                                where e.program_id = pg.id and p.paid_at between p_from and p_to) as revenue,
                              (select coalesce(sum(x.amount),0) from expenses x where x.program_id = pg.id and x.spent_at between p_from and p_to) as expenses
                         from programs pg) x where x.leads > 0 or x.revenue > 0 or x.expenses > 0),
    'objections',   (select coalesce(json_agg(x),'[]') from (
                       select objection, count(*) n from leads
                        where objection is not null and created_at::date between p_from and p_to
                        group by objection order by n desc) x),
    'sources',      (select coalesce(json_agg(x),'[]') from (
                       select source, count(*) n,
                              count(*) filter (where status = 'enrolled') as enrolled
                         from leads where created_at::date between p_from and p_to
                        group by source order by n desc) x)
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 11) منح الوصول عبر واجهة البيانات (الحماية الفعلية في قواعد RLS أعلاه)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke all on all tables in schema public from anon;
