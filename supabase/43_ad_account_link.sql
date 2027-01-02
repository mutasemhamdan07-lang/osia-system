-- 43) رابط الحساب الإعلاني (يفتح الحساب في مدير إعلانات فيسبوك). للإدارة فقط، بنفس صلاحيات جدول ad_accounts من الملف 03.
alter table public.ad_accounts add column if not exists link text;
alter table public.ad_accounts drop constraint if exists ad_accounts_link_chk;
alter table public.ad_accounts add constraint ad_accounts_link_chk check (link is null or link ~* '^https?://');
select 'ok' as result;
