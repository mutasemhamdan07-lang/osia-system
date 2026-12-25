-- 22) المهام المطلوبة: الإدارة تكلّف الموظف بمهام، والموظف يراها ويشطبها عند الإنجاز
create table if not exists public.team_tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  details      text,
  assigned_to  uuid not null references public.profiles(id) on delete cascade,
  created_by   uuid references public.profiles(id) default auth.uid(),
  due_date     date,
  priority     text not null default 'normal' check (priority in ('normal','high')),
  repeat       text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  status       text not null default 'open' check (status in ('open','done')),
  done_at      timestamptz,
  done_note    text,
  created_at   timestamptz not null default now()
);
create index if not exists team_tasks_assignee on public.team_tasks(assigned_to, status);
-- من طلب المهمة (مثلًا سالي طلبتها بالهاتف فأدخلتها براءة بنفسها)
alter table public.team_tasks add column if not exists requested_by uuid references public.profiles(id);

alter table public.team_tasks enable row level security;
drop policy if exists p_tt_sel on public.team_tasks;
create policy p_tt_sel on public.team_tasks for select using (public.is_admin() or (public.is_staff() and assigned_to = auth.uid()));
drop policy if exists p_tt_ins on public.team_tasks;
create policy p_tt_ins on public.team_tasks for insert with check (public.is_admin() or (public.is_staff() and assigned_to = auth.uid()));
drop policy if exists p_tt_upd on public.team_tasks;
create policy p_tt_upd on public.team_tasks for update using (public.is_admin() or (public.is_staff() and assigned_to = auth.uid()));
drop policy if exists p_tt_del on public.team_tasks;
create policy p_tt_del on public.team_tasks for delete using (public.is_admin() or (assigned_to = auth.uid() and created_by = auth.uid()));
grant select, insert, update, delete on public.team_tasks to authenticated;

-- الموظف يغيّر الحالة وملاحظة الإنجاز فقط في المهام التي كلّفته بها الإدارة
create or replace function public.guard_team_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and old.created_by is distinct from auth.uid() then
    new.title := old.title; new.details := old.details; new.assigned_to := old.assigned_to;
    new.due_date := old.due_date; new.priority := old.priority; new.repeat := old.repeat; new.created_by := old.created_by;
  end if;
  if new.status = 'done' and old.status = 'open' then new.done_at := now(); end if;
  if new.status = 'open' then new.done_at := null; end if;
  return new;
end $$;
drop trigger if exists trg_guard_team_task on public.team_tasks;
create trigger trg_guard_team_task before update on public.team_tasks
for each row execute function public.guard_team_task();

-- المهمة المتكررة: عند إنجازها تُنشأ نسخة جديدة بموعدها التالي
create or replace function public.repeat_team_task() returns trigger
language plpgsql security definer set search_path = public as $$
declare nd date;
begin
  if new.status = 'done' and old.status = 'open' and new.repeat <> 'none' then
    nd := coalesce(new.due_date, current_date);
    nd := case new.repeat when 'daily' then nd + 1 when 'weekly' then nd + 7 else (nd + interval '1 month')::date end;
    if nd < current_date then nd := current_date; end if;
    insert into public.team_tasks (title, details, assigned_to, created_by, requested_by, due_date, priority, repeat)
    values (new.title, new.details, new.assigned_to, new.created_by, new.requested_by, nd, new.priority, new.repeat);
  end if;
  return new;
end $$;
drop trigger if exists trg_repeat_team_task on public.team_tasks;
create trigger trg_repeat_team_task after update on public.team_tasks
for each row execute function public.repeat_team_task();

