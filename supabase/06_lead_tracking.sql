-- =====================================================================
-- 06) تتبع مصدر العميل: من أي حساب إعلاني جاء + نموذج تسجيل عام بروابط تتبع
-- يمكن تشغيل هذا الملف أكثر من مرة بأمان.
-- =====================================================================

alter table public.leads add column if not exists ad_account_id uuid references public.ad_accounts(id) on delete set null;
create index if not exists leads_ad_idx on public.leads(ad_account_id);

-- أسماء الحسابات الإعلانية للموظفين (بدون الأرصدة والصرف)
create or replace function public.ad_account_list()
returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select a.id, a.name from public.ad_accounts a
   where public.is_staff() and a.active order by a.name;
$$;
revoke all on function public.ad_account_list() from public, anon;
grant execute on function public.ad_account_list() to authenticated;

-- قائمة البرامج النشطة لنموذج التسجيل العام (أسماء فقط)
create or replace function public.public_programs()
returns table (id uuid, name_ar text, kind text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name_ar, p.kind from public.programs p where p.active order by p.kind, p.name_ar;
$$;
revoke all on function public.public_programs() from public;
grant execute on function public.public_programs() to anon, authenticated;

-- تسجيل عميل من النموذج العام. يوزَّع تلقائيًا على موظف المبيعات الأقل عملاء اليوم
create or replace function public.public_register(
  p_name text, p_phone text, p_country text default null, p_program uuid default null,
  p_ad uuid default null, p_campaign text default null, p_source text default null, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := left(trim(coalesce(p_phone, '')), 30);
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_name text := left(trim(coalesce(p_name, '')), 80);
  v_src text := case when p_source in ('facebook','instagram','whatsapp','messenger','website','referral','other') then p_source else 'facebook' end;
  v_lead uuid; v_owner uuid; v_prog uuid; v_ad uuid; v_old text;
begin
  if length(v_name) < 2 or length(v_digits) < 7 or length(v_digits) > 16 then
    raise exception 'invalid input';
  end if;
  select id into v_prog from public.programs where id = p_program and active;
  select id into v_ad from public.ad_accounts where id = p_ad;

  select id, status into v_lead, v_old from public.leads
   where regexp_replace(phone, '\D', '', 'g') like '%' || right(v_digits, 9)
   order by created_at desc limit 1;

  if v_lead is not null then
    -- منع التكرار السريع (نفس الرقم خلال 10 دقائق)
    if exists (select 1 from public.follow_ups where lead_id = v_lead and created_at > now() - interval '10 minutes' and result like 'سجّل من رابط%') then
      return 'ok';
    end if;
    update public.leads set
      ad_account_id = coalesce(ad_account_id, v_ad),
      program_id = coalesce(program_id, v_prog),
      campaign = coalesce(campaign, left(p_campaign, 80)),
      next_follow_up = (now() at time zone 'Asia/Amman')::date,
      status = case when status in ('not_interested','lost') then 'interested' else status end,
      updated_at = now()
     where id = v_lead;
    insert into public.follow_ups (lead_id, by_id, channel, result, notes, next_follow_up)
    values (v_lead, null, 'other', 'سجّل من رابط الإعلان مرة أخرى', left(p_note, 500), (now() at time zone 'Asia/Amman')::date);
    if v_old = 'new' then update public.leads set status = 'new' where id = v_lead; end if;
    return 'ok';
  end if;

  select p.id into v_owner from public.profiles p
   where p.active and p.role = 'sales'
   order by (select count(*) from public.leads l where l.owner_id = p.id and l.created_at > now() - interval '1 day'), random()
   limit 1;

  insert into public.leads (full_name, phone, country, program_id, source, campaign, ad_account_id, owner_id, created_by, status, next_follow_up, notes)
  values (v_name, v_phone, left(p_country, 60), v_prog, v_src, left(p_campaign, 80), v_ad, v_owner, null, 'new',
          (now() at time zone 'Asia/Amman')::date, nullif(left(coalesce(p_note, ''), 500), ''));
  return 'ok';
end $$;
revoke all on function public.public_register(text,text,text,uuid,uuid,text,text,text) from public;
grant execute on function public.public_register(text,text,text,uuid,uuid,text,text,text) to anon, authenticated;

-- من أي إعلان جاءت المحادثة في التقرير اليومي
alter table public.chat_logs add column if not exists ad_account_id uuid references public.ad_accounts(id) on delete set null;
