-- 35) تصاميم الدورات: تاريخ ترويج البوست والستوري والريلز بإعلان (فارغ = لم يُروَّج)
alter table public.course_designs add column if not exists post_promoted  date;
alter table public.course_designs add column if not exists story_promoted date;
alter table public.course_designs add column if not exists reel_promoted  date;
select 'ok' as result;
