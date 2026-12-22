-- =====================================================================
-- 15) قسم الاستشارات للشركات (OSIA International Consultancy)
--   مبني على "خطة تأسيس وتطوير قطاع الاستشارات" — القسم 11 (CRM وتأهيل العملاء)
--   يراه: الإدارة + أي موظف تُفعَّل له صلاحية "الاستشارات" (profiles.can_consult)
-- =====================================================================
alter table public.profiles add column if not exists can_consult boolean not null default false;

create or replace function public.is_consult() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.active and (p.role = 'admin' or p.can_consult) from public.profiles p where p.id = auth.uid()), false)
$$;

create sequence if not exists public.consult_seq start 1001;

create table if not exists public.consult_accounts (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique default ('ORG' || nextval('public.consult_seq')),
  country          text,
  city             text,
  sector           text not null default 'labs'
                   check (sector in ('labs','pharma','healthcare','early_childhood','schools','special_ed','quality','food_cosmetic','other')),
  org_type         text,
  name             text not null,
  website          text,
  phone            text,              -- رقم العمل العام فقط
  email            text,              -- البريد المؤسسي
  contact_name     text,              -- اسم المسؤول أو القسم عند نشره مهنيًا
  contact_title    text,
  source           text,              -- مصدر البيانات
  source_url       text,
  verified_at      date,              -- تاريخ التحقق
  product          text,              -- المنتج/الخدمة المناسبة
  need_signal      text,              -- إشارة الحاجة (توسع، مشروع معلن، وظيفة شاغرة…)
  score_fit        int not null default 0 check (score_fit between 0 and 3),
  score_need       int not null default 0 check (score_need between 0 and 3),
  score_access     int not null default 0 check (score_access between 0 and 2),
  score_interest   int not null default 0 check (score_interest between 0 and 2),
  score            int generated always as (score_fit + score_need + score_access + score_interest) stored,
  grade            text generated always as (case when score_fit + score_need + score_access + score_interest >= 8 then 'A'
                                                  when score_fit + score_need + score_access + score_interest >= 5 then 'B' else 'C' end) stored,
  status           text not null default 'new'
                   check (status in ('new','verified','qualified','first_contact','interested','meeting','proposal','negotiation',
                                     'contract','delivery','renewal','not_fit','no_reply','postponed','do_not_contact')),
  contract_type    text check (contract_type in ('diagnostic','project','retainer','hourly','training')),
  deal_value_usd   numeric(12,2),
  last_contact_at  timestamptz,
  next_follow_up   date,
  owner_id         uuid references public.profiles(id) default auth.uid(),
  notes            text,
  created_by       uuid references public.profiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists consult_acc_status_idx on public.consult_accounts (status);
create index if not exists consult_acc_next_idx   on public.consult_accounts (next_follow_up);
create index if not exists consult_acc_sector_idx on public.consult_accounts (sector, country);

create table if not exists public.consult_activities (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.consult_accounts(id) on delete cascade,
  by_id          uuid references public.profiles(id) default auth.uid(),
  channel        text not null default 'email' check (channel in ('email','phone','whatsapp','linkedin','meeting','other')),
  result         text,
  notes          text,
  new_status     text,
  next_follow_up date,
  created_at     timestamptz not null default now()
);
create index if not exists consult_act_acc_idx on public.consult_activities (account_id, created_at desc);

create or replace function public.after_consult_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.consult_accounts
     set last_contact_at = new.created_at,
         next_follow_up  = new.next_follow_up,
         status          = coalesce(new.new_status, status),
         updated_at      = now()
   where id = new.account_id;
  return new;
end $$;
drop trigger if exists trg_after_consult_activity on public.consult_activities;
create trigger trg_after_consult_activity after insert on public.consult_activities
for each row execute function public.after_consult_activity();

alter table public.consult_accounts   enable row level security;
alter table public.consult_activities enable row level security;
drop policy if exists p_consult_acc_all on public.consult_accounts;
drop policy if exists p_consult_acc_del on public.consult_accounts;
drop policy if exists p_consult_act_all on public.consult_activities;
drop policy if exists p_consult_act_del on public.consult_activities;
drop policy if exists p_consult_acc_ins on public.consult_accounts;
drop policy if exists p_consult_acc_upd on public.consult_accounts;
drop policy if exists p_consult_act_ins on public.consult_activities;
create policy p_consult_acc_all on public.consult_accounts for select using (public.is_consult());
create policy p_consult_acc_ins on public.consult_accounts for insert with check (public.is_consult());
create policy p_consult_acc_upd on public.consult_accounts for update using (public.is_consult()) with check (public.is_consult());
create policy p_consult_acc_del on public.consult_accounts for delete using (public.is_admin());
create policy p_consult_act_all on public.consult_activities for select using (public.is_consult());
create policy p_consult_act_ins on public.consult_activities for insert with check (public.is_consult());
create policy p_consult_act_del on public.consult_activities for delete using (public.is_admin());
grant select, insert, update, delete on public.consult_accounts, public.consult_activities to authenticated;
grant usage on sequence public.consult_seq to authenticated;

-- منع موظف غير إداري من منح نفسه صلاحية الاستشارات
create or replace function public.guard_can_consult() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.can_consult is distinct from old.can_consult and not public.is_admin() then
    new.can_consult := old.can_consult;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_can_consult on public.profiles;
create trigger trg_guard_can_consult before update on public.profiles
for each row execute function public.guard_can_consult();
