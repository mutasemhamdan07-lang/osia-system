-- 18) البطاقة المربوطة بالحساب الإعلاني: آخر 4 أرقام فقط (لا يُحفظ الرقم الكامل أبدًا)
alter table public.ad_accounts    add column if not exists card_last4 text;
alter table public.ad_account_log add column if not exists card_last4 text;
alter table public.ad_accounts    drop constraint if exists ad_accounts_card_last4_chk;
alter table public.ad_accounts    add constraint ad_accounts_card_last4_chk check (card_last4 is null or card_last4 ~ '^[0-9]{4}$');
alter table public.ad_account_log drop constraint if exists ad_account_log_card_last4_chk;
alter table public.ad_account_log add constraint ad_account_log_card_last4_chk check (card_last4 is null or card_last4 ~ '^[0-9]{4}$');
