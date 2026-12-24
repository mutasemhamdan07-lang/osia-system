-- 20) دور «تصميم»: يرى صفحة الكتيبات فقط ويرفع الكتيبات. لا يقرأ أي بيانات أخرى.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','sales','operations','designer'));

-- «فريق» = الأدوار التي ترى بيانات العملاء والتسجيلات (المصمم ليس منها)
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','sales','operations'), false)
$$;

create or replace function public.can_brochure() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','operations','designer'), false)
$$;

-- المصمم يحتاج قائمة البرامج فقط (لاختيار البرنامج عند الرفع)
drop policy if exists p_programs_read_designer on public.programs;
create policy p_programs_read_designer on public.programs for select using (public.my_role() = 'designer');

drop policy if exists brochures_read on storage.objects;
create policy brochures_read on storage.objects for select to authenticated using (bucket_id = 'brochures' and (public.is_staff() or public.can_brochure()));
