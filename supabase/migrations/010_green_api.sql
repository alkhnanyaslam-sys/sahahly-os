-- إضافة Green API لإعدادات واتساب المدرس (يتطلب تشغيل 009 أولاً)

alter table public.teacher_whatsapp_settings
  drop constraint if exists teacher_whatsapp_settings_provider_check;

alter table public.teacher_whatsapp_settings
  add constraint teacher_whatsapp_settings_provider_check
  check (provider in ('green_api', 'ultramsg', 'cloud_api', 'manual'));

alter table public.teacher_whatsapp_settings
  add column if not exists green_id_instance text,
  add column if not exists green_api_token text,
  add column if not exists green_api_url text not null default 'https://api.green-api.com',
  add column if not exists daily_limit integer not null default 300
    check (daily_limit between 1 and 5000),
  add column if not exists min_delay_seconds integer not null default 4
    check (min_delay_seconds between 0 and 60);

alter table public.teacher_whatsapp_settings
  alter column provider set default 'green_api';
