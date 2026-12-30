-- 35) براءة (دور المتابعة operations) تستطيع تعديل البرامج من صفحة «البرامج» (التعديل فقط؛ الحذف يبقى للإدارة)
drop policy if exists p_programs_upd_ops on public.programs;
create policy p_programs_upd_ops on public.programs for update to authenticated
  using (public.my_role() = 'operations') with check (public.my_role() = 'operations');
select 'ok' as result;
