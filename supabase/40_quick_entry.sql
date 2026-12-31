-- =====================================================================
-- 40) تسهيل إدخال الطلاب ومتابعتهم (بناءً على ملاحظات فريق المبيعات)
--   أ) سبب جديد لعدم التسجيل: «يفكّر / لاحقًا»
--   ب) متابعتان بلا رد (في يومين مختلفين) = يخرج الطالب من قائمة المتابعة تلقائيًا
--   ج) عدّاد يومي لمن سأل عن التفاصيل أو السعر واختفى، بلا اسم ولا رقم
-- يمكن تشغيل هذا الملف أكثر من مرة بأمان. شغّله قبل نشر النسخة الجديدة من الموقع.
-- =====================================================================

-- أ) سبب عدم التسجيل
alter table public.leads drop constraint if exists leads_objection_check;
alter table public.leads add constraint leads_objection_check
  check (objection in ('price','time','content','trust','payment_method','later','other'));

-- ب) المتابعات بلا رد
alter table public.follow_ups add column if not exists no_reply boolean not null default false;
alter table public.leads add column if not exists no_reply_count int not null default 0;
alter table public.leads add column if not exists last_no_reply_on date;

create or replace function public.after_follow_up() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_day date := (new.created_at at time zone 'Asia/Amman')::date;
  v_n int; v_status text; v_out boolean;
begin
  select status,
         case when not new.no_reply then 0
              when last_no_reply_on = v_day then no_reply_count   -- ضغطتان في اليوم نفسه تُحسبان مرة واحدة
              else no_reply_count + 1 end
    into v_status, v_n
    from public.leads where id = new.lead_id for update;
  -- من حجز مقعدًا أو في قائمة الانتظار لا يخرج تلقائيًا
  v_out := new.no_reply and v_n >= 2 and v_status in ('new','contacted','interested');
  update public.leads
     set follow_up_count  = follow_up_count + 1,
         last_contact_at  = new.created_at,
         no_reply_count   = v_n,
         last_no_reply_on = case when new.no_reply then v_day else null end,
         next_follow_up   = case when v_out then null else new.next_follow_up end,
         status = case when v_out then 'lost' when status = 'new' then 'contacted' else status end,
         updated_at = now()
   where id = new.lead_id;
  return new;
end $$;

-- إذا عاد الطالب من «فُقد» أو حُوّل إلى بائع آخر، يبدأ عدّ المتابعات بلا رد من جديد
create or replace function public.reset_no_reply() returns trigger
language plpgsql set search_path = public as $$
begin
  if (old.status = 'lost' and new.status <> 'lost') or new.handed_at is distinct from old.handed_at then
    new.no_reply_count := 0;
    new.last_no_reply_on := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_reset_no_reply on public.leads;
create trigger trg_reset_no_reply before update on public.leads
for each row execute function public.reset_no_reply();

-- ج) العدّاد اليومي
create table if not exists public.inquiry_counts (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.profiles(id) on delete cascade,
  log_date    date not null,
  program_id  uuid references public.programs(id) on delete cascade,   -- فارغ = الدورة غير محددة
  n           int  not null default 0 check (n >= 0),
  updated_at  timestamptz not null default now()
);
create unique index if not exists inquiry_counts_one on public.inquiry_counts
  (staff_id, log_date, (coalesce(program_id, '00000000-0000-0000-0000-000000000000'::uuid)));
create index if not exists inquiry_counts_date on public.inquiry_counts(log_date);

alter table public.inquiry_counts enable row level security;
drop policy if exists p_inquiry_counts_select on public.inquiry_counts;
create policy p_inquiry_counts_select on public.inquiry_counts for select
  using ((public.is_staff() and staff_id = auth.uid()) or public.is_admin());
revoke all on public.inquiry_counts from anon, authenticated;
grant select on public.inquiry_counts to authenticated;

-- الزيادة أو الإنقاص بواحد لليوم الحالي وللموظف نفسه فقط، وتُرجع العدد الجديد
create or replace function public.bump_inquiry(p_program uuid default null, p_delta int default 1)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not public.is_staff() then raise exception 'permission denied'; end if;
  if p_delta not in (1, -1) then raise exception 'invalid delta'; end if;
  insert into public.inquiry_counts as c (staff_id, log_date, program_id, n)
  values (auth.uid(), (now() at time zone 'Asia/Amman')::date, p_program, greatest(p_delta, 0))
  on conflict (staff_id, log_date, (coalesce(program_id, '00000000-0000-0000-0000-000000000000'::uuid)))
  do update set n = greatest(c.n + p_delta, 0), updated_at = now()
  returning n into v_n;
  return v_n;
end $$;
revoke all on function public.bump_inquiry(uuid, int) from public, anon;
grant execute on function public.bump_inquiry(uuid, int) to authenticated;
select 'ok' as result;
