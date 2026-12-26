-- 23) المصممة (designer) تستلم مهامًا من الإدارة وتضيف مهامها بنفسها
create or replace function public.can_tasks() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','sales','operations','designer'), false)
$$;
drop policy if exists p_tt_sel on public.team_tasks;
create policy p_tt_sel on public.team_tasks for select using (public.is_admin() or (public.can_tasks() and assigned_to = auth.uid()));
drop policy if exists p_tt_ins on public.team_tasks;
create policy p_tt_ins on public.team_tasks for insert with check (public.is_admin() or (public.can_tasks() and assigned_to = auth.uid()));
drop policy if exists p_tt_upd on public.team_tasks;
create policy p_tt_upd on public.team_tasks for update using (public.is_admin() or (public.can_tasks() and assigned_to = auth.uid()));
-- المصممة ترى أسماء الإدارة فقط (لتعرف من طلب المهمة)
drop policy if exists p_profiles_read_designer on public.profiles;
create policy p_profiles_read_designer on public.profiles for select using (public.my_role() = 'designer' and role = 'admin');
select 'ok' as result;
