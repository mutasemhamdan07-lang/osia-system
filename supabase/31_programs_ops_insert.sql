-- 31) براءة (دور المتابعة operations) تستطيع إضافة برامج جديدة من صفحة «البرامج» (إضافة فقط، بلا تعديل أو حذف)
drop policy if exists p_programs_ins_ops on public.programs;
create policy p_programs_ins_ops on public.programs for insert to authenticated with check (public.my_role() = 'operations');
select 'ok' as result;
