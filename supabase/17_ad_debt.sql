-- 17) المبلغ المدين على الحساب الإعلاني (مستحق لميتا ولم يُدفع بعد)
alter table public.ad_accounts    add column if not exists debt numeric(12,2) not null default 0;
alter table public.ad_account_log add column if not exists debt numeric(12,2);
