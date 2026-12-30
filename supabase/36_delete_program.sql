-- 36) حذف برنامج: للإدارة وبراءة (operations)، ويُرفض إن كان مرتبطًا بأي بيانات حتى لا يضيع شيء
create or replace function public.delete_program(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_name text; v_br text; links text := '';
  n_leads int; n_cohorts int; n_enr int; n_exp int; n_chat int; n_ads int; n_designs int;
begin
  if not (public.is_admin() or public.my_role() = 'operations') then raise exception 'not allowed'; end if;
  select name_ar, brochure_path into v_name, v_br from programs where id = p_id;
  if v_name is null then raise exception 'program not found'; end if;
  select count(*) into n_leads from leads where program_id = p_id;
  select count(*) into n_cohorts from cohorts where program_id = p_id;
  select count(*) into n_enr from enrollments where program_id = p_id;
  select count(*) into n_exp from expenses where program_id = p_id;
  select count(*) into n_chat from chat_logs where program_id = p_id;
  select (select count(*) from ad_accounts where program_id = p_id) + (select count(*) from ad_account_log where program_id = p_id) into n_ads;
  select count(*) into n_designs from course_designs where program_id = p_id;
  if n_leads > 0 then links := links || ' طلاب: ' || n_leads || '؛'; end if;
  if n_enr > 0 then links := links || ' تسجيلات/فواتير: ' || n_enr || '؛'; end if;
  if n_cohorts > 0 then links := links || ' دورات في الجدول: ' || n_cohorts || '؛'; end if;
  if n_exp > 0 then links := links || ' مصاريف: ' || n_exp || '؛'; end if;
  if n_chat > 0 then links := links || ' تقارير محادثات: ' || n_chat || '؛'; end if;
  if n_ads > 0 then links := links || ' حسابات إعلانية: ' || n_ads || '؛'; end if;
  if n_designs > 0 then links := links || ' تصاميم: ' || n_designs || '؛'; end if;
  if v_br is not null then links := links || ' كتيّب مرفوع؛'; end if;
  if links <> '' then return 'linked:' || links; end if;
  delete from programs where id = p_id;
  return 'deleted';
end $$;
revoke all on function public.delete_program(uuid) from public;
grant execute on function public.delete_program(uuid) to authenticated;
select 'ok' as result;
