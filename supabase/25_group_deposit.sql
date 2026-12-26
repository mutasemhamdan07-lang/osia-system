-- 25) قاعدة العربون قبل جروب الواتساب + رسالة تذكير قبل موعد القسط
insert into public.settings (key, value) values
  ('group_min_deposit', '0'),
  ('wa_installment_soon', 'مرحبًا {name}، نذكّرك بلطف أن القسط القادم لبرنامج {program} بقيمة ${amount} موعده {due}. يمكنك الدفع بالتحويل البنكي أو عبر شركات الحوالات، وأرسل لنا صورة الوصل بعد الدفع. شكرًا لك — أكاديمية أوسيا')
on conflict (key) do nothing;
select 'ok' as result;
