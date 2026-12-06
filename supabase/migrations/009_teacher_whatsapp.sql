-- إعدادات واتساب الخاصة بكل مدرس (بيانات الـ instance سرية: السيرفر فقط)
create table if not exists public.teacher_whatsapp_settings (
  teacher_id uuid primary key references public.teachers (id) on delete cascade,
  provider text not null default 'ultramsg'
    check (provider in ('ultramsg', 'cloud_api', 'manual')),
  sender_phone text,
  ultramsg_instance_id text,
  ultramsg_token text,
  cloud_phone_number_id text,
  cloud_access_token text,
  is_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- لا سياسات: فيها مفاتيح سرية، والوصول عبر السيرفر فقط
alter table public.teacher_whatsapp_settings enable row level security;
