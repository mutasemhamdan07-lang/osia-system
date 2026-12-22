-- =====================================================================
-- 08) المحاسبة — المرحلة الثانية: الصناديق (تقسيم كل حوالة تلقائيًا)
-- ترتيب التقسيم لكل حوالة:
--   1) رسوم الشهادة: مبلغ ثابت لكل طالب دبلوم (يُحجز مرة واحدة لكل تسجيل)
--   2) الصناديق بنسبة مئوية (المدربون)
--   3) الصناديق الشهرية بالترتيب حتى يكتمل مبلغ كل منها في الشهر (إعلانات، اشتراكات، رواتب)
--   4) الفائض يُقسم بالنسب (احتياطي / أرباح)
-- للإدارة فقط. يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

-- سعر الدولار بالدينار (يُعدَّل من الإعدادات)
insert into public.settings (key, value) values ('usd_to_jod', '0.709') on conflict (key) do nothing;

-- الحسابات التي تصل إليها الحوالات (كلها بالدولار)
delete from public.money_accounts m
 where m.name in ('حوالات مالية (ويسترن يونيون / TransFast)')
   and not exists (select 1 from public.transfers t where t.account_id = m.id);
update public.money_accounts set currency = 'USD'
 where name = 'بنك الاتحاد' and not exists (select 1 from public.transfers t where t.account_id = money_accounts.id);
insert into public.money_accounts (name, kind, currency) values
  ('البتراء للصرافة (حوالات العراق)', 'transfer', 'USD'),
  ('ويسترن يونيون', 'transfer', 'USD'),
  ('ترانسفاست', 'transfer', 'USD'),
  ('العلاونة للصرافة', 'transfer', 'USD'),
  ('أبو شيخة للصرافة', 'transfer', 'USD'),
  ('البنك العربي', 'bank', 'USD'),
  ('صرافات أخرى', 'transfer', 'USD')
on conflict (name) do nothing;
alter table public.transfers alter column currency set default 'USD';

-- إعداد الصناديق
create table if not exists public.funds (
  key        text primary key,
  name       text not null,
  kind       text not null check (kind in ('per_student','percent','monthly','overflow')),
  value      numeric(12,2) not null default 0,   -- المبلغ أو النسبة
  currency   text not null default 'USD',        -- لمبالغ per_student و monthly: USD أو JOD
  priority   int not null default 100,
  action     text not null default 'keep' check (action in ('keep','withdraw')),  -- يبقى في الحساب / يُسحب
  active     boolean not null default true,
  notes      text
);

insert into public.funds (key, name, kind, value, currency, priority, action, notes) values
  ('cert',      'رسوم الشهادات (الدبلومات)',          'per_student', 75,  'JOD', 10, 'keep',     '75 دينار للطالب مع تصديق الخارجية (70 بدونه)'),
  ('trainers',  'أجور المدربين',                     'percent',     20,  'USD', 20, 'keep',     'نسبة من كل حوالة، تُصرف بعد نهاية الدورة بأسبوع'),
  ('ads',       'الإعلانات',                          'monthly',     800, 'USD', 30, 'keep',     'ميزانية شهرية'),
  ('subs',      'الاشتراكات (Google Meet + الذكاء الاصطناعي)', 'monthly', 220, 'USD', 40, 'keep', '70$ + 150$ شهريًا'),
  ('sal_staff', 'رواتب فريق المبيعات',                'monthly',     612, 'JOD', 50, 'withdraw', 'سامر وبيان ونور وفرح'),
  ('sal_baraa', 'راتب براءة',                         'monthly',     200, 'JOD', 60, 'withdraw', null),
  ('sal_sally', 'راتب سالي',                          'monthly',     700, 'JOD', 70, 'withdraw', null),
  ('reserve',   'الاحتياطي',                          'overflow',    20,  'USD', 80, 'keep',     'نسبة من الفائض بعد اكتمال كل ما سبق'),
  ('profit',    'الأرباح',                            'overflow',    80,  'USD', 90, 'withdraw', 'نسبة من الفائض')
on conflict (key) do nothing;

-- نتيجة التقسيم لكل حوالة
create table if not exists public.fund_allocations (
  id            uuid primary key default gen_random_uuid(),
  transfer_id   uuid not null references public.transfers(id) on delete cascade,
  month         date not null,                 -- أول يوم في شهر الحوالة
  fund_key      text not null references public.funds(key) on update cascade,
  amount_usd    numeric(12,2) not null,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists fund_alloc_month_idx on public.fund_allocations(month);
create index if not exists fund_alloc_tr_idx on public.fund_allocations(transfer_id);

-- الصرف من الصناديق يُسجَّل في جدول المصاريف
alter table public.expenses add column if not exists fund_key text references public.funds(key) on update cascade;
alter table public.expenses add column if not exists account_id uuid references public.money_accounts(id);
alter table public.expenses add column if not exists amount_original numeric(12,2);
alter table public.expenses add column if not exists currency text default 'USD';

alter table public.funds            enable row level security;
alter table public.fund_allocations enable row level security;
drop policy if exists p_funds_admin on public.funds;
create policy p_funds_admin on public.funds for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_fund_alloc_admin on public.fund_allocations;
create policy p_fund_alloc_admin on public.fund_allocations for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.funds, public.fund_allocations from anon;
grant select, insert, update, delete on public.funds, public.fund_allocations to authenticated;

-- إعادة حساب تقسيم كل حوالات شهر معيّن (بترتيب وصولها)
create or replace function public._reallocate_month(p_month date) returns void
language plpgsql security definer set search_path = public as $$
declare
  m date := date_trunc('month', p_month)::date;
  rate numeric := coalesce((select nullif(value, '')::numeric from settings where key = 'usd_to_jod'), 0.709);
  t record; f record; p record;
  avail numeric; take numeric; need numeric; ov_total numeric; ov_base numeric;
begin
  delete from fund_allocations where month = m;
  create temp table if not exists _filled (fund_key text primary key, amt numeric) on commit drop;
  delete from _filled where true;

  for t in select * from transfers where date_trunc('month', received_at)::date = m order by received_at, created_at loop
    avail := t.net_usd;

    -- 1) رسوم الشهادة لطلاب الدبلومات المربوطين بهذه الحوالة
    for f in select * from funds where active and kind = 'per_student' order by priority loop
      for p in select pay.enrollment_id, sum(pay.amount) amt from payments pay
                 join enrollments e on e.id = pay.enrollment_id
                 join programs pr on pr.id = e.program_id
                where pay.transfer_id = t.id and pr.kind = 'diploma'
                group by pay.enrollment_id loop
        need := round(case when f.currency = 'JOD' then f.value / rate else f.value end, 2)
              - coalesce((select sum(amount_usd) from fund_allocations where fund_key = f.key and enrollment_id = p.enrollment_id), 0);
        take := greatest(0, least(need, p.amt, avail));
        if take > 0 then
          insert into fund_allocations (transfer_id, month, fund_key, amount_usd, enrollment_id) values (t.id, m, f.key, round(take, 2), p.enrollment_id);
          avail := avail - round(take, 2);
        end if;
      end loop;
    end loop;

    -- 2) النسب الثابتة من كل حوالة
    ov_base := avail;
    for f in select * from funds where active and kind = 'percent' order by priority loop
      take := round(ov_base * f.value / 100, 2);
      take := least(take, avail);
      if take > 0 then
        insert into fund_allocations (transfer_id, month, fund_key, amount_usd) values (t.id, m, f.key, take);
        avail := avail - take;
      end if;
    end loop;

    -- 3) الصناديق الشهرية بالترتيب حتى تكتمل
    for f in select * from funds where active and kind = 'monthly' order by priority loop
      exit when avail <= 0;
      need := round(case when f.currency = 'JOD' then f.value / rate else f.value end, 2)
            - coalesce((select amt from _filled where fund_key = f.key), 0);
      take := greatest(0, least(need, avail));
      if take > 0 then
        insert into fund_allocations (transfer_id, month, fund_key, amount_usd) values (t.id, m, f.key, round(take, 2));
        insert into _filled values (f.key, round(take, 2)) on conflict (fund_key) do update set amt = _filled.amt + excluded.amt;
        avail := avail - round(take, 2);
      end if;
    end loop;

    -- 4) الفائض بالنسب
    if avail > 0 then
      select coalesce(sum(value), 0) into ov_total from funds where active and kind = 'overflow';
      ov_base := avail;
      for f in select * from funds where active and kind = 'overflow' order by priority loop
        take := case when ov_total > 0 then round(ov_base * f.value / ov_total, 2) else 0 end;
        take := least(take, avail);
        if take > 0 then
          insert into fund_allocations (transfer_id, month, fund_key, amount_usd) values (t.id, m, f.key, take);
          avail := avail - take;
        end if;
      end loop;
      -- كسور التقريب تذهب لآخر صندوق فائض
      if avail > 0.001 then
        insert into fund_allocations (transfer_id, month, fund_key, amount_usd)
        select t.id, m, key, round(avail, 2) from funds where active and kind = 'overflow' order by priority desc limit 1;
      end if;
    end if;
  end loop;
end $$;
revoke all on function public._reallocate_month(date) from public, anon, authenticated;

-- النسخة التي تستدعيها الإدارة من الصفحة
create or replace function public.reallocate_month(p_month date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  perform public._reallocate_month(p_month);
end $$;
revoke all on function public.reallocate_month(date) from public, anon;
grant execute on function public.reallocate_month(date) to authenticated;

-- إعادة الحساب تلقائيًا عند إضافة حوالة أو تعديلها أو حذفها
create or replace function public.trg_transfers_realloc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public._reallocate_month(old.received_at); end if;
  if tg_op in ('INSERT','UPDATE') then
    if tg_op = 'INSERT' or date_trunc('month', new.received_at) <> date_trunc('month', old.received_at) then
      perform public._reallocate_month(new.received_at);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists trg_transfers_realloc on public.transfers;
create trigger trg_transfers_realloc after insert or update or delete on public.transfers
for each row execute function public.trg_transfers_realloc();

-- وعند ربط دفعة بحوالة أو فكّها (تؤثر على رسوم الشهادات)
create or replace function public.trg_payments_realloc() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if tg_op in ('UPDATE','DELETE') and old.transfer_id is not null then
    select received_at into d from transfers where id = old.transfer_id;
    if d is not null then perform public._reallocate_month(d); end if;
  end if;
  if tg_op in ('INSERT','UPDATE') and new.transfer_id is not null
     and (tg_op = 'INSERT' or new.transfer_id is distinct from old.transfer_id or new.amount <> old.amount) then
    select received_at into d from transfers where id = new.transfer_id;
    if d is not null then perform public._reallocate_month(d); end if;
  end if;
  return null;
end $$;
drop trigger if exists trg_payments_realloc on public.payments;
create trigger trg_payments_realloc after insert or update or delete on public.payments
for each row execute function public.trg_payments_realloc();
