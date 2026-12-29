-- 34) تصاميم الدورات: تاريخ نشر البوست والستوري والريلز (فارغ = لم يُنشر)
alter table public.course_designs add column if not exists post_published  date;
alter table public.course_designs add column if not exists story_published date;
alter table public.course_designs add column if not exists reel_published  date;
select 'ok' as result;
