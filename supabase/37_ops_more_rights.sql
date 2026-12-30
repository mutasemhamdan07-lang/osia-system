-- 37) براءة (operations) هي من تُدخل البيانات: صلاحية الحذف في البيانات غير المالية
--     (المالية والحساسة تبقى للإدارة: الفواتير/التسجيلات، الدفعات، الأقساط، المحاسبة، الإعلانات، الموظفون، الإعدادات)
create or replace function public.is_ops() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'operations', false) $$;
grant execute on function public.is_ops() to authenticated;

drop policy if exists p_cohorts_del on public.cohorts;
create policy p_cohorts_del on public.cohorts for delete using (public.is_admin() or public.is_ops());
drop policy if exists p_leads_del on public.leads;
create policy p_leads_del on public.leads for delete using (public.is_admin() or public.is_ops());
drop policy if exists p_follow_ups_del on public.follow_ups;
create policy p_follow_ups_del on public.follow_ups for delete using (public.is_admin() or public.is_ops());
drop policy if exists p_consult_acc_del on public.consult_accounts;
create policy p_consult_acc_del on public.consult_accounts for delete using (public.is_admin() or (public.is_ops() and public.is_consult()));
drop policy if exists p_consult_act_del on public.consult_activities;
create policy p_consult_act_del on public.consult_activities for delete using (public.is_admin() or (public.is_ops() and public.is_consult()));
select 'ok' as result;
