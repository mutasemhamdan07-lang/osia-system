-- =====================================================================
-- (12) بيانات تدريبية للموظفين — كل سطر يُسجَّل في demo_rows ليُحذف لاحقًا بأمر واحد:
--      select public.demo_clear();
-- توزيع العملاء التدريبيين على موظفي المبيعات المفعّلين:
--      select public.demo_assign();
-- الأسماء والأرقام وهمية بالكامل
-- =====================================================================
create table if not exists public.demo_rows (tbl text not null, id uuid not null, primary key (tbl, id));
alter table public.demo_rows enable row level security;
revoke all on public.demo_rows from anon, authenticated;

create or replace function public.demo_clear() returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from demo_rows;
  delete from payments     where id in (select id from demo_rows where tbl = 'payments');
  delete from installments where id in (select id from demo_rows where tbl = 'installments');
  delete from enrollments  where id in (select id from demo_rows where tbl = 'enrollments');
  delete from chat_logs    where id in (select id from demo_rows where tbl = 'chat_logs');
  delete from follow_ups   where id in (select id from demo_rows where tbl = 'follow_ups');
  delete from follow_ups   where lead_id in (select id from demo_rows where tbl = 'leads');
  update chat_logs set lead_id = null where lead_id in (select id from demo_rows where tbl = 'leads');
  delete from leads        where id in (select id from demo_rows where tbl = 'leads');
  delete from cohorts      where id in (select id from demo_rows where tbl = 'cohorts');
  delete from demo_rows where true;
  return 'حُذف ' || n || ' سجل تدريبي';
end $$;
revoke all on function public.demo_clear() from public, anon, authenticated;

-- توزيع العملاء التدريبيين بالتناوب على موظفي المبيعات المفعّلين (ومعهم تسجيلاتهم وتقاريرهم)
create or replace function public.demo_assign() returns text
language plpgsql security definer set search_path = public as $$
declare s uuid[]; r record; i int := 0;
begin
  select array_agg(id order by created_at) into s from profiles where role = 'sales' and active;
  if s is null then return 'لا يوجد موظفو مبيعات مفعّلون بعد'; end if;
  for r in select l.id from leads l join demo_rows d on d.tbl = 'leads' and d.id = l.id order by l.created_at loop
    update leads set owner_id = s[1 + (i % array_length(s, 1))], created_by = s[1 + (i % array_length(s, 1))] where id = r.id;
    update enrollments set seller_id = s[1 + (i % array_length(s, 1))] where lead_id = r.id;
    update follow_ups set by_id = s[1 + (i % array_length(s, 1))] where lead_id = r.id;
    i := i + 1;
  end loop;
  return 'وُزّع ' || i || ' عميل على ' || array_length(s, 1) || ' موظف';
end $$;
revoke all on function public.demo_assign() from public, anon, authenticated;

create or replace function public.demo_seed() returns text
language plpgsql security definer set search_path = public as $$
declare
  p_pharma uuid; p_autism uuid; p_speech uuid; p_iso uuid; p_mkt uuid;
  c1 uuid; c2 uuid; c3 uuid;
  names text[] := array['أحمد خالد العبيدي','مريم سعد الشمري','علي حسين الجبوري','فاطمة محمود الزعبي','يوسف عبد الله الحربي',
    'نور الهدى عادل','حسن كاظم الموسوي','سارة إبراهيم النعيمي','محمد طارق السالم','رهف أحمد العتيبي',
    'زينب جاسم الربيعي','عمر فيصل الدوسري','هبة نبيل حمدان','مصطفى رعد التميمي','آية محمد البلوشي',
    'خالد سامي القحطاني','رنا وليد الخطيب','عبد الرحمن ماجد الكندي','دعاء صلاح الحسيني','إسراء قاسم العزاوي',
    'بلال عماد المصري','شهد ياسر الرواشدة','أنس هشام الحمادي','لمى عصام الكبيسي','تسنيم رائد الخزاعي'];
  countries text[] := array['العراق','السعودية','العراق','الأردن','السعودية','فلسطين','العراق','الإمارات','الأردن','السعودية',
    'العراق','الكويت','الأردن','العراق','عُمان','السعودية','فلسطين','عُمان','مصر','العراق','مصر','الأردن','الإمارات','العراق','العراق'];
  codes text[] := array['964','966','964','962','966','970','964','971','962','966','964','965','962','964','968','966','970','968','20','964','20','962','971','964','964'];
  sts text[] := array['new','new','new','new','new','contacted','contacted','contacted','contacted','interested',
    'interested','interested','interested','interested','waiting','waiting','waiting','reserved','reserved','enrolled',
    'enrolled','enrolled','enrolled','not_interested','lost'];
  objs text[] := array[null,null,null,null,null,null,'time',null,'trust','price','price',null,'payment_method','content','time','price',null,null,null,null,null,null,null,'price','trust'];
  temps text[] := array['warm','hot','cold','warm','hot','warm','cold','warm','cold','hot','warm','hot','warm','warm','cold','warm','cold','hot','hot',null,null,null,null,'cold','cold'];
  srcs text[] := array['facebook','instagram','facebook','whatsapp','facebook','messenger','facebook','instagram','referral','facebook',
    'facebook','instagram','facebook','messenger','facebook','facebook','whatsapp','facebook','instagram','facebook','referral','facebook','instagram','facebook','messenger'];
  progs uuid[]; lid uuid; eid uuid; fid uuid; pid uuid; iid uuid; ads uuid[]; i int; d date := (now() at time zone 'Asia/Amman')::date;
  nxt date; price numeric;
begin
  if exists (select 1 from demo_rows) then return 'البيانات التدريبية موجودة مسبقًا — احذفها أولًا بـ demo_clear()'; end if;
  select id into p_pharma from programs where name_ar like 'دبلوم الاحتراف في الصناعات الدوائية%' limit 1;
  select id into p_autism from programs where name_ar like 'دبلوم تشخيص ودعم أطفال طيف التوحد%' limit 1;
  select id into p_speech from programs where name_ar like 'دبلوم النطق والتخاطب الإكلينيكي%' limit 1;
  select id into p_iso    from programs where name_ar like 'ISO 15189%' limit 1;
  select id into p_mkt    from programs where name_ar like 'الدبلوم المهني الاحترافي في التسويق الرقمي%' limit 1;
  progs := array[coalesce(p_pharma, p_autism), coalesce(p_autism, p_pharma), coalesce(p_speech, p_pharma), coalesce(p_iso, p_pharma), coalesce(p_mkt, p_pharma)];
  select array_agg(id) into ads from ad_accounts where active;

  insert into cohorts (program_id, title, start_date, schedule_text, trainer_name, trainer_day_rate, training_days, min_students, target_students, status, end_date, notes)
  values (progs[1], 'دفعة يناير 2027', d + 20, 'السبت والثلاثاء 7-10 مساءً بتوقيت الأردن', 'د. سامر الخطيب', 45, 40, 5, 12, 'collecting', d + 20 + 270, 'دفعة تدريبية')
  returning id into c1; insert into demo_rows values ('cohorts', c1);
  insert into cohorts (program_id, title, start_date, schedule_text, trainer_name, trainer_day_rate, training_days, min_students, target_students, status, end_date, notes)
  values (progs[2], 'دفعة يناير 2027', d + 12, 'الأحد والأربعاء 6-9 مساءً', 'أ. ريم العلي', 40, 36, 5, 10, 'scheduled', d + 12 + 270, 'دفعة تدريبية')
  returning id into c2; insert into demo_rows values ('cohorts', c2);
  insert into cohorts (program_id, title, start_date, schedule_text, trainer_name, trainer_day_rate, training_days, min_students, target_students, status, end_date, notes)
  values (progs[4], 'دفعة ديسمبر 2026', d - 10, 'الاثنين والخميس 7-10 مساءً', 'م. ليث النعيمي', 35, 4, 5, 10, 'running', d - 3, 'دورة قصيرة تدريبية — انتهت، أجر المدرب مستحق')
  returning id into c3; insert into demo_rows values ('cohorts', c3);

  for i in 1..25 loop
    nxt := case sts[i] when 'new' then null when 'contacted' then d + (i % 3) - 1 when 'interested' then d + (i % 4) - 1
                       when 'waiting' then d + 5 + i % 3 when 'reserved' then d + 2 else null end;
    insert into leads (full_name, phone, country, specialty, program_id, cohort_id, source, campaign, owner_id, created_by, status, temperature,
                       objection, objection_details, next_follow_up, notes, ad_account_id, created_at)
    values (names[i], '+' || codes[i] || (770000000 + i * 3571)::text, countries[i],
            (array['صيدلانية','معلمة تربية خاصة','أخصائي نطق','فني مختبر','طالب جامعي'])[1 + i % 5],
            progs[1 + i % 5], case 1 + i % 5 when 1 then c1 when 2 then c2 when 4 then c3 else null end,
            srcs[i], (array['إعلان يناير','إعلان خصم 50%','ريلز النطق',null])[1 + i % 4], null, null, sts[i], temps[i],
            objs[i], case objs[i] when 'price' then 'يقول السعر مرتفع ويطلب تقسيط' when 'time' then 'مشغول هذا الشهر، يسأل عن الدفعة القادمة'
                                 when 'trust' then 'يسأل عن الاعتماد وتوثيق الشهادة' when 'payment_method' then 'لا يملك حسابًا بنكيًا، يريد التحويل عبر صرافة' else null end,
            nxt, case when i % 6 = 0 then 'طلب البروشور والخطة الدراسية' else null end,
            case when ads is not null then ads[1 + i % array_length(ads, 1)] end,
            now() - ((25 - i) * interval '9 hours'))
    returning id into lid;
    insert into demo_rows values ('leads', lid);

    -- سجل متابعات للعملاء الذين تواصلنا معهم
    if sts[i] <> 'new' then
      insert into follow_ups (lead_id, by_id, channel, result, notes, next_follow_up, created_at)
      values (lid, null, 'whatsapp', 'أُرسلت تفاصيل البرنامج والسعر', 'تواصل أول بعد الإعلان', nxt, now() - ((25 - i) * interval '8 hours'))
      returning id into fid; insert into demo_rows values ('follow_ups', fid);
      if sts[i] in ('interested','waiting','reserved','enrolled') then
        insert into follow_ups (lead_id, by_id, channel, result, notes, next_follow_up, created_at)
        values (lid, null, 'call', 'مكالمة متابعة — مهتم', coalesce(case objs[i] when 'price' then 'اعتراض على السعر، عرضنا التقسيط على دفعتين' end, 'سأل عن موعد البدء والشهادة'), nxt, now() - ((25 - i) * interval '4 hours'))
        returning id into fid; insert into demo_rows values ('follow_ups', fid);
      end if;
      update leads set next_follow_up = nxt where id = lid;
    end if;

    -- تسجيلات ودفعات للمحجوزين والمسجّلين
    if sts[i] in ('reserved','enrolled') then
      price := (array[250, 300, 200, 350, 280, 220])[1 + i % 6];
      insert into enrollments (invoice_no, lead_id, program_id, cohort_id, seller_id, list_price, agreed_price, scholarship, status, in_group, notes)
      values ('DEMO-' || lpad(i::text, 3, '0'), lid, progs[1 + i % 5], case 1 + i % 5 when 1 then c1 when 2 then c2 when 4 then c3 else null end, null,
              price * 2.5, price, case when i % 2 = 0 then 'خصم 60% عرض الإعلان' end,
              case sts[i] when 'reserved' then 'reserved' else 'active' end, sts[i] = 'enrolled', 'تسجيل تدريبي')
      returning id into eid; insert into demo_rows values ('enrollments', eid);
      insert into installments (enrollment_id, due_date, amount, note) values (eid, d - 3, price / 2, 'الدفعة الأولى') returning id into iid;
      insert into demo_rows values ('installments', iid);
      insert into installments (enrollment_id, due_date, amount, note) values (eid, d + 25 - i, price / 2, 'الدفعة الثانية') returning id into iid;
      insert into demo_rows values ('installments', iid);
      -- المسجّلون: دفعة أولى مؤكدة، وبعضهم دفع كامل، وواحد دفعته بانتظار التأكيد
      if sts[i] = 'enrolled' then
        insert into payments (receipt_no, enrollment_id, amount, method, paid_at, reference, verified, notes)
        values ('DEMO-RC' || lpad(i::text, 2, '0') || 'A', eid, price / 2, (array['exchange','western_union','bank','paypal'])[1 + i % 4], d - 4, 'MT' || (88000 + i), i <> 22, 'دفعة تدريبية')
        returning id into pid; insert into demo_rows values ('payments', pid);
        if i in (20, 23) then
          insert into payments (receipt_no, enrollment_id, amount, method, paid_at, reference, verified, notes)
          values ('DEMO-RC' || lpad(i::text, 2, '0') || 'B', eid, price / 2, 'exchange', d - 1, 'MT' || (99000 + i), true, 'دفعة تدريبية')
          returning id into pid; insert into demo_rows values ('payments', pid);
        end if;
      end if;
    end if;
  end loop;
  return 'أُضيفت البيانات التدريبية: ' || (select count(*) from demo_rows) || ' سجل';
end $$;
revoke all on function public.demo_seed() from public, anon, authenticated;
