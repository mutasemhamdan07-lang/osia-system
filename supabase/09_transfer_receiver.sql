-- (09) الحوالة باسم مين: اسم المستلم
alter table public.transfers add column if not exists receiver_name text;
drop view if exists public.transfer_status;
create view public.transfer_status with (security_invoker = true) as
select t.*,
       coalesce((select sum(p.amount) from public.payments p where p.transfer_id = t.id), 0)::numeric(12,2) as matched_usd,
       (select count(*) from public.payments p where p.transfer_id = t.id) as payments_count
  from public.transfers t;
revoke all on public.transfer_status from anon;
grant select on public.transfer_status to authenticated;
