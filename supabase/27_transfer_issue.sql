-- 27) مشكلة في الحوالة (مثل: تحتاج تفعيلًا من فلسطين) تظهر بوضوح في قائمة الحوالات
alter table public.transfers add column if not exists issue_note text;
alter table public.transfers add column if not exists issue_at timestamptz;
select 'ok' as result;
