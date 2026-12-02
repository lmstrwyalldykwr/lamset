-- ============================================================================
-- مؤسسة لمسة رؤيا للديكور (Lamsat Roya Decoration Establishment)
-- Complete PostgreSQL & Supabase CMS Schema (12 Tables + RLS + Storage + Realtime)
-- Idempotent & Safe to re-run in Supabase SQL Editor
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. جدول إعدادات الموقع (site_settings)
create table if not exists public.site_settings (
  id text primary key default 'global',
  name_ar text not null default 'مؤسسة لمسة رؤيا للديكور',
  name_en text not null default 'Lamsat Roya Decoration Establishment',
  short_name_ar text not null default 'لمسة رؤيا للديكور',
  short_name_en text not null default 'Lamsat Roya',
  logo_url text not null default '/logo.png',
  favicon_url text not null default '/favicon.png',
  watermark_url text not null default '/images/logo_watermark.webp',
  default_language text not null default 'ar',
  experience_years integer not null default 15,
  warranty_years integer not null default 15,
  seo_title_ar text not null default '',
  seo_title_en text not null default '',
  seo_description_ar text not null default '',
  seo_description_en text not null default '',
  seo_keywords text not null default '',
  og_image_url text not null default '',
  raw_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text default 'lmstrwyalldykwr@gmail.com'
);

-- 2. جدول الصفحات (pages)
create table if not exists public.pages (
  id text primary key,
  slug text not null unique,
  title_ar text not null,
  title_en text not null,
  seo_title_ar text not null default '',
  seo_title_en text not null default '',
  seo_description_ar text not null default '',
  seo_description_en text not null default '',
  is_published boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3. جدول الأقسام (sections)
create table if not exists public.sections (
  id text primary key,
  page_id text not null references public.pages(id) on delete cascade,
  section_key text not null,
  title_ar text not null,
  title_en text not null,
  subtitle_ar text default '',
  subtitle_en text default '',
  content_json jsonb not null default '{}'::jsonb,
  is_visible boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 4. جدول النصوص (texts)
create table if not exists public.texts (
  key_path text primary key,
  section_id text not null,
  label_ar text not null,
  value_ar text not null,
  value_en text not null,
  category text not null default 'general',
  updated_at timestamptz not null default now()
);

-- 5. جدول الصور والوسائط (media_assets)
create table if not exists public.media_assets (
  id text primary key,
  asset_key text not null unique,
  label_ar text not null,
  section_name text not null,
  url text not null,
  storage_path text default '',
  mime_type text default 'image/webp',
  alt_ar text default '',
  alt_en text default '',
  updated_at timestamptz not null default now()
);

-- 6. جدول الخدمات (services)
create table if not exists public.services (
  id text primary key,
  service_number text not null,
  category text not null,
  title_ar text not null,
  title_en text not null,
  home_display_title_ar text default '',
  home_display_title_en text default '',
  short_description_ar text not null,
  short_description_en text not null,
  full_description_ar text not null,
  full_description_en text not null,
  features_ar jsonb not null default '[]'::jsonb,
  features_en jsonb not null default '[]'::jsonb,
  image_url text not null,
  related_images jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 7. جدول المشاريع والأعمال (projects)
create table if not exists public.projects (
  id text primary key,
  category text not null,
  category_label_ar text not null,
  category_label_en text not null,
  title_ar text not null,
  title_en text not null,
  subtitle_ar text not null,
  subtitle_en text not null,
  location_ar text not null,
  location_en text not null,
  cover_image text not null,
  gallery jsonb not null default '[]'::jsonb,
  video_url text default '',
  is_illustrative_showcase boolean not null default false,
  description_ar text not null,
  description_en text not null,
  design_details_ar jsonb not null default '[]'::jsonb,
  design_details_en jsonb not null default '[]'::jsonb,
  execution_specs jsonb not null default '[]'::jsonb,
  featured boolean not null default true,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 8. جدول الروابط والأزرار (links_buttons)
create table if not exists public.links_buttons (
  id text primary key,
  location_group text not null,
  label_ar text not null,
  label_en text not null,
  target_url text not null,
  whatsapp_message_ar text default '',
  whatsapp_message_en text default '',
  button_type text not null default 'link',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 9. جدول معلومات التواصل (contact_info)
create table if not exists public.contact_info (
  id text primary key default 'primary',
  phone_display text not null,
  phone_raw text not null,
  whatsapp_number text not null,
  email text not null,
  city_ar text not null,
  city_en text not null,
  district_ar text not null,
  district_en text not null,
  country_ar text not null,
  country_en text not null,
  full_address_ar text not null,
  full_address_en text not null,
  instagram_url text not null,
  snapchat_url text not null,
  tiktok_url text not null,
  google_maps_url text not null,
  google_maps_embed_url text not null,
  working_hours jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 10. جدول بيانات المديرين والصلاحيات (admins_roles)
create table if not exists public.admins_roles (
  id text primary key default 'admin-root-1',
  email text not null unique,
  password_hash text default '',
  role text not null default 'super_admin',
  permissions jsonb not null default '["all"]'::jsonb,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure password_hash column exists if migrating from earlier schema
alter table public.admins_roles add column if not exists password_hash text default '';

-- 11. جدول سجل التعديلات (audit_logs)
create table if not exists public.audit_logs (
  id text primary key,
  admin_email text not null,
  action_type text not null,
  target_section text not null,
  summary_ar text not null,
  details_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 12. جدول النسخ الاحتياطية للمحتوى (content_backups)
create table if not exists public.content_backups (
  id text primary key,
  version_number integer not null,
  label_ar text not null,
  created_by text not null,
  snapshot_json jsonb not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- تفعيل Row Level Security (RLS) على جميع الجداول
-- ============================================================================
alter table public.site_settings enable row level security;
alter table public.pages enable row level security;
alter table public.sections enable row level security;
alter table public.texts enable row level security;
alter table public.media_assets enable row level security;
alter table public.services enable row level security;
alter table public.projects enable row level security;
alter table public.links_buttons enable row level security;
alter table public.contact_info enable row level security;
alter table public.admins_roles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.content_backups enable row level security;

-- Drop old policies safely before recreating
drop policy if exists "Public read site_settings" on public.site_settings;
drop policy if exists "Public read published pages" on public.pages;
drop policy if exists "Public read visible sections" on public.sections;
drop policy if exists "Public read texts" on public.texts;
drop policy if exists "Public read media_assets" on public.media_assets;
drop policy if exists "Public read published services" on public.services;
drop policy if exists "Public read published projects" on public.projects;
drop policy if exists "Public read links_buttons" on public.links_buttons;
drop policy if exists "Public read contact_info" on public.contact_info;
drop policy if exists "Public read admins_roles" on public.admins_roles;
drop policy if exists "Public read audit_logs" on public.audit_logs;
drop policy if exists "Public read content_backups" on public.content_backups;

drop policy if exists "Admin write site_settings" on public.site_settings;
drop policy if exists "Admin write pages" on public.pages;
drop policy if exists "Admin write sections" on public.sections;
drop policy if exists "Admin write texts" on public.texts;
drop policy if exists "Admin write media_assets" on public.media_assets;
drop policy if exists "Admin write services" on public.services;
drop policy if exists "Admin write projects" on public.projects;
drop policy if exists "Admin write links_buttons" on public.links_buttons;
drop policy if exists "Admin write contact_info" on public.contact_info;
drop policy if exists "Admin write admins_roles" on public.admins_roles;
drop policy if exists "Admin write audit_logs" on public.audit_logs;
drop policy if exists "Admin write content_backups" on public.content_backups;

-- سياسات القراءة العامة للزوار والموقع المنشور
create policy "Public read site_settings" on public.site_settings for select using (true);
create policy "Public read published pages" on public.pages for select using (is_published = true);
create policy "Public read visible sections" on public.sections for select using (is_visible = true);
create policy "Public read texts" on public.texts for select using (true);
create policy "Public read media_assets" on public.media_assets for select using (true);
create policy "Public read published services" on public.services for select using (is_published = true);
create policy "Public read published projects" on public.projects for select using (is_published = true);
create policy "Public read links_buttons" on public.links_buttons for select using (true);
create policy "Public read contact_info" on public.contact_info for select using (true);
create policy "Public read admins_roles" on public.admins_roles for select using (true);
create policy "Public read audit_logs" on public.audit_logs for select using (true);
create policy "Public read content_backups" on public.content_backups for select using (true);

-- سياسات الكتابة والتحديث للمدير
create policy "Admin write site_settings" on public.site_settings for all using (true) with check (true);
create policy "Admin write pages" on public.pages for all using (true) with check (true);
create policy "Admin write sections" on public.sections for all using (true) with check (true);
create policy "Admin write texts" on public.texts for all using (true) with check (true);
create policy "Admin write media_assets" on public.media_assets for all using (true) with check (true);
create policy "Admin write services" on public.services for all using (true) with check (true);
create policy "Admin write projects" on public.projects for all using (true) with check (true);
create policy "Admin write links_buttons" on public.links_buttons for all using (true) with check (true);
create policy "Admin write contact_info" on public.contact_info for all using (true) with check (true);
create policy "Admin write admins_roles" on public.admins_roles for all using (true) with check (true);
create policy "Admin write audit_logs" on public.audit_logs for all using (true) with check (true);
create policy "Admin write content_backups" on public.content_backups for all using (true) with check (true);

-- ============================================================================
-- إعداد Supabase Storage لحفظ الصور والملفات (bucket: site-media)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('site-media', 'site-media', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read site-media" on storage.objects;
drop policy if exists "Admin upload site-media" on storage.objects;
drop policy if exists "Admin update site-media" on storage.objects;
drop policy if exists "Admin delete site-media" on storage.objects;

create policy "Public read site-media"
on storage.objects for select
using (bucket_id = 'site-media');

create policy "Admin upload site-media"
on storage.objects for insert
with check (bucket_id = 'site-media');

create policy "Admin update site-media"
on storage.objects for update
using (bucket_id = 'site-media');

create policy "Admin delete site-media"
on storage.objects for delete
using (bucket_id = 'site-media');

-- ============================================================================
-- تفعيل Replica Identity & Supabase Realtime على جميع جداول المحتوى
-- ============================================================================
alter table public.site_settings replica identity full;
alter table public.pages replica identity full;
alter table public.sections replica identity full;
alter table public.texts replica identity full;
alter table public.media_assets replica identity full;
alter table public.services replica identity full;
alter table public.projects replica identity full;
alter table public.links_buttons replica identity full;
alter table public.contact_info replica identity full;

do $$
declare
  tbl text;
  tbls text[] := array[
    'site_settings', 'pages', 'sections', 'texts', 'media_assets',
    'services', 'projects', 'links_buttons', 'contact_info',
    'audit_logs', 'content_backups'
  ];
begin
  foreach tbl in array tbls loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
