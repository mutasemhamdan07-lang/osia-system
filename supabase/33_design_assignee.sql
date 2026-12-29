-- 33) تصاميم الدورات: مع من العمل على البوست والستوري والريلز (إيمان أو آلاء)
alter table public.course_designs add column if not exists post_by  text check (post_by  in ('eman','alaa'));
alter table public.course_designs add column if not exists story_by text check (story_by in ('eman','alaa'));
alter table public.course_designs add column if not exists reel_by  text check (reel_by  in ('eman','alaa'));
select 'ok' as result;
