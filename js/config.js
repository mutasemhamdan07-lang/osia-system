// =====================================================================
// إعدادات الاتصال بقاعدة البيانات (Supabase)
// انسخ القيمتين من: Supabase ← Project Settings ← API
// المفتاح anon مسموح أن يكون ظاهرًا، فالحماية الحقيقية في قواعد الصلاحيات (RLS)
// لا تضع هنا أبدًا مفتاح service_role
// =====================================================================
window.OSIA_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',
  TIMEZONE: 'Asia/Amman',
  DEFAULT_COUNTRY_CODE: '962'   // يُضاف للأرقام التي تبدأ بـ 0
};
