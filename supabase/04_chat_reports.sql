-- =====================================================================
-- 04) التقرير اليومي لموظفي المبيعات: كل محادثة رد عليها الموظف ونتيجتها
-- الموظف يرى ويعدّل محادثاته فقط. الإدارة ترى الجميع.
-- يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

create table if not exists public.chat_logs (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references public.profiles(id) default auth.uid(),
  log_date      date not null default (now() at time zone 'Asia/Amman')::date,
  channel       text not null default 'whatsapp'
                check (channel in ('whatsapp','messenger','instagram','call','other')),
  contact_name  text,
  phone         text,
  program_id    uuid references public.programs(id),
  result        text not null
                check (result in ('registered','reserved','interested','price','time','info','no_reply','not_interested','other')),
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists chat_logs_staff_date on public.chat_logs(staff_id, log_date);
create index if not exists chat_logs_date on public.chat_logs(log_date);

alter table public.chat_logs enable row level security;

drop policy if exists p_chat_logs_select on public.chat_logs;
create policy p_chat_logs_select on public.chat_logs for select
  using (staff_id = auth.uid() or public.is_admin());

drop policy if exists p_chat_logs_insert on public.chat_logs;
create policy p_chat_logs_insert on public.chat_logs for insert
  with check (public.is_staff() and (staff_id = auth.uid() or public.is_admin()));

drop policy if exists p_chat_logs_update on public.chat_logs;
create policy p_chat_logs_update on public.chat_logs for update
  using (staff_id = auth.uid() or public.is_admin())
  with check (staff_id = auth.uid() or public.is_admin());

drop policy if exists p_chat_logs_delete on public.chat_logs;
create policy p_chat_logs_delete on public.chat_logs for delete
  using (staff_id = auth.uid() or public.is_admin());

revoke all on public.chat_logs from anon;
grant select, insert, update, delete on public.chat_logs to authenticated;
