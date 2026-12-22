-- (10) اعتماد الدينار الأردني كعملة أساسية للمحاسبة
-- المبالغ تُخزّن داخليًا بالدولار (amount_usd) وتُعرض بالدينار حسب usd_to_jod
alter table public.transfers alter column currency set default 'JOD';
alter table public.money_accounts alter column currency set default 'JOD';
update public.money_accounts set currency = 'JOD' where currency = 'USD' and coalesce(opening_balance, 0) = 0;
-- الصناديق الشهرية بالدولار → دينار
update public.funds set value = round(value * (select value::numeric from public.settings where key = 'usd_to_jod'), 0), currency = 'JOD'
 where currency = 'USD' and kind in ('monthly', 'per_student');
-- سعر صرف الدينار في الحوالات = 1 / usd_to_jod
update public.transfers set rate_to_usd = round(1 / (select value::numeric from public.settings where key = 'usd_to_jod'), 6) where currency = 'JOD';
select public._reallocate_month(date_trunc('month', current_date)::date);
select key, name, value, currency from public.funds order by priority;
