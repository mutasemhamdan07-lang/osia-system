-- 41) عمولات المبيعات في كشف الرواتب: نسبة لكل نوع برنامج.
--     النسب نفسها لا تُكتب هنا (المستودع عام)؛ تُحفظ في جدول الإعدادات من تبويب «💰 العمولات» في صفحة الرواتب
--     (المفاتيح: commission_pct_diploma / commission_pct_course / commission_pct_workshop / commission_basis = paid|sold)
alter table public.staff_pay add column if not exists commission_on boolean not null default false;
select 'ok' as result;
