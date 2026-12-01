-- Run this once against the Liara PostgreSQL database before deploying accounts.

create table if not exists users (
  id uuid primary key,
  email text,
  phone text,
  password_hash text,
  google_sub text,
  full_name text not null default '',
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create unique index if not exists users_email_lower_unique
  on users (lower(email)) where email is not null;
create unique index if not exists users_phone_unique
  on users (phone) where phone is not null;
create unique index if not exists users_google_sub_unique
  on users (google_sub) where google_sub is not null;

create table if not exists sessions (
  id uuid primary key,
  user_id uuid not null references users (id) on delete cascade,
  refresh_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user_id_idx on sessions (user_id);

create table if not exists user_data (
  user_id uuid primary key references users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists app_settings (
  id smallint primary key default 1 check (id = 1),
  app_name text not null default 'روزانه',
  registration_enabled boolean not null default true,
  announcement text not null default '',
  sms_provider text not null default 'none'
    check (sms_provider in ('none', 'sms_ir', 'meli_payamak', 'faraz_sms')),
  sms_config jsonb,
  updated_at timestamptz not null default now()
);
insert into app_settings (id) values (1) on conflict (id) do nothing;

create table if not exists phone_verifications (
  phone text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
