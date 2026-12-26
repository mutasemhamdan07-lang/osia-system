-- 26) صرف الإعلانات من فيسبوك تلقائيًا → تكلفة الطالب والتسجيل لكل برنامج
-- مهمة Claude الأسبوعية تقرأ الصرف من ميتا وتعطي نصًا، والإدارة تلصقه في صفحة الحسابات الإعلانية
alter table public.ad_accounts add column if not exists meta_account_id text;
create unique index if not exists ad_accounts_meta_uq on public.ad_accounts(meta_account_id) where meta_account_id is not null;

create table if not exists public.meta_spend_daily (
  meta_account_id text not null,
  account_name    text,
  day             date not null,
  spend_usd       numeric(12,2) not null default 0,
  impressions     bigint,
  clicks          bigint,
  meta_leads      int,
  synced_at       timestamptz not null default now(),
  primary key (meta_account_id, day)
);
alter table public.meta_spend_daily enable row level security;
drop policy if exists p_msd_admin on public.meta_spend_daily;
create policy p_msd_admin on public.meta_spend_daily for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.meta_spend_daily to authenticated;

-- استقبال الصرف: للإدارة فقط. حدود: آخر 100 يوم، مبالغ معقولة، 1000 صف كحد أقصى
create or replace function public.ingest_meta_spend(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; d date; s numeric;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'bad payload'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    d := (r->>'day')::date; s := coalesce((r->>'spend_usd')::numeric, 0);
    continue when d is null or d < current_date - 100 or d > current_date + 1 or s < 0 or s > 20000
      or coalesce(r->>'meta_account_id','') !~ '^[0-9]{5,20}$';
    insert into public.meta_spend_daily (meta_account_id, account_name, day, spend_usd, impressions, clicks, meta_leads, synced_at)
    values (r->>'meta_account_id', left(r->>'account_name', 120), d, s,
            nullif(r->>'impressions','')::bigint, nullif(r->>'clicks','')::bigint, nullif(r->>'meta_leads','')::int, now())
    on conflict (meta_account_id, day) do update set account_name = excluded.account_name, spend_usd = excluded.spend_usd,
      impressions = excluded.impressions, clicks = excluded.clicks, meta_leads = excluded.meta_leads, synced_at = now();
    n := n + 1;
  end loop;
  -- ربط تلقائي بالاسم إن وُجد حساب في النظام بنفس الاسم
  update public.ad_accounts a set meta_account_id = m.meta_account_id
  from (select distinct on (meta_account_id) meta_account_id, account_name from public.meta_spend_daily order by meta_account_id, synced_at desc) m
  where a.meta_account_id is null and lower(trim(a.name)) = lower(trim(m.account_name))
    and not exists (select 1 from public.ad_accounts x where x.meta_account_id = m.meta_account_id);
  return n;
end $$;
revoke all on function public.ingest_meta_spend(jsonb) from public;
grant execute on function public.ingest_meta_spend(jsonb) to authenticated;
select 'ok' as result;
