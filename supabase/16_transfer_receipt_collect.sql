-- =====================================================================
-- 16) صورة وصل الحوالة + زر «تم السحب»
--   receipt_path : صورة/ PDF الوصل في حاوية خاصة transfer-receipts (للإدارة فقط)
--   collected_at : متى سُحبت الحوالة من محل الصرافة/البنك (فارغ = بانتظار السحب)
--   collect_move_id : حركة النقل إلى الصندوق النقدي إن اختيرت (تُحذف عند التراجع)
-- =====================================================================
alter table public.transfers add column if not exists receipt_path    text;
alter table public.transfers add column if not exists collected_at    timestamptz;
alter table public.transfers add column if not exists collected_by    uuid references public.profiles(id);
alter table public.transfers add column if not exists collect_move_id uuid references public.money_moves(id) on delete set null;

insert into storage.buckets (id, name, public, file_size_limit)
values ('transfer-receipts', 'transfer-receipts', false, 20971520)
on conflict (id) do nothing;

drop policy if exists tr_receipts_read  on storage.objects;
drop policy if exists tr_receipts_write on storage.objects;
drop policy if exists tr_receipts_upd   on storage.objects;
drop policy if exists tr_receipts_del   on storage.objects;
create policy tr_receipts_read  on storage.objects for select to authenticated using (bucket_id = 'transfer-receipts' and public.is_admin());
create policy tr_receipts_write on storage.objects for insert to authenticated with check (bucket_id = 'transfer-receipts' and public.is_admin());
create policy tr_receipts_upd   on storage.objects for update to authenticated using (bucket_id = 'transfer-receipts' and public.is_admin());
create policy tr_receipts_del   on storage.objects for delete to authenticated using (bucket_id = 'transfer-receipts' and public.is_admin());
