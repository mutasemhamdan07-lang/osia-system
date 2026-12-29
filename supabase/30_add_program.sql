-- 30) إضافة دورة أو دبلوم جديد من نوافذ الرفع والجدول: للإدارة + المتابعة (براءة) + التصميم (آلاء)
create or replace function public.add_program(p_name text, p_department text, p_kind text default 'course') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n text;
begin
  if not (public.is_admin() or public.can_brochure() or public.can_schedule()) then raise exception 'not allowed'; end if;
  p_name := trim(coalesce(p_name, '')); p_department := trim(coalesce(p_department, ''));
  if length(p_name) < 3 then raise exception 'name required'; end if;
  if p_department = '' then p_department := 'عام'; end if;
  if p_kind not in ('diploma','course','workshop') then p_kind := 'course'; end if;
  n := regexp_replace(translate(lower(p_name), 'أإآةى', 'اااهي'), '\s+', ' ', 'g');
  select id into v_id from public.programs
   where regexp_replace(translate(lower(name_ar), 'أإآةى', 'اااهي'), '\s+', ' ', 'g') = n limit 1;
  if v_id is not null then update public.programs set active = true where id = v_id and not active; return v_id; end if;
  insert into public.programs (name_ar, department, kind, active) values (p_name, p_department, p_kind, true) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.add_program(text, text, text) from public;
grant execute on function public.add_program(text, text, text) to authenticated;
select 'ok' as result;
