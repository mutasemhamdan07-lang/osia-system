-- 19) رفع الكتيبات: الإدارة + «متابعة وشهادات» (براءة). المبيعات تحميل فقط.
create or replace function public.can_brochure() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','operations'), false)
$$;

drop policy if exists brochures_write on storage.objects;
drop policy if exists brochures_upd   on storage.objects;
drop policy if exists brochures_del   on storage.objects;
create policy brochures_write on storage.objects for insert to authenticated with check (bucket_id = 'brochures' and public.can_brochure());
create policy brochures_upd   on storage.objects for update to authenticated using (bucket_id = 'brochures' and public.can_brochure());
create policy brochures_del   on storage.objects for delete to authenticated using (bucket_id = 'brochures' and public.can_brochure());

-- جدول البرامج يبقى تعديله للإدارة فقط؛ حقول الكتيّب تُحدَّث عبر هذه الدالة
create or replace function public.set_brochure(p_program uuid, p_path text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_brochure() then
    raise exception 'رفع الكتيبات مسموح للإدارة وقسم المتابعة فقط';
  end if;
  update public.programs
     set brochure_path = p_path,
         brochure_name = p_name,
         brochure_updated_at = case when p_path is null then null else now() end
   where id = p_program;
end $$;
revoke all on function public.set_brochure(uuid, text, text) from public, anon;
grant execute on function public.set_brochure(uuid, text, text) to authenticated;
