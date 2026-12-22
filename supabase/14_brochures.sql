-- =====================================================================
-- 14) كتيبات الدورات: ملف واحد لكل برنامج، يحمّله كل الفريق في أي وقت
--   الملفات في Supabase Storage (حاوية خاصة brochures) — لا يراها إلا الموظفون المفعّلون
--   الرفع والاستبدال والحذف للإدارة فقط
-- =====================================================================
alter table public.programs add column if not exists brochure_path       text;
alter table public.programs add column if not exists brochure_name       text;
alter table public.programs add column if not exists brochure_updated_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit)
values ('brochures', 'brochures', false, 52428800)
on conflict (id) do nothing;

drop policy if exists brochures_read  on storage.objects;
drop policy if exists brochures_write on storage.objects;
drop policy if exists brochures_upd   on storage.objects;
drop policy if exists brochures_del   on storage.objects;
create policy brochures_read  on storage.objects for select to authenticated using (bucket_id = 'brochures' and public.is_staff());
create policy brochures_write on storage.objects for insert to authenticated with check (bucket_id = 'brochures' and public.is_admin());
create policy brochures_upd   on storage.objects for update to authenticated using (bucket_id = 'brochures' and public.is_admin());
create policy brochures_del   on storage.objects for delete to authenticated using (bucket_id = 'brochures' and public.is_admin());
