-- Run once in the Supabase SQL Editor before enabling account registration.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  phone_verified boolean not null default false,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id smallint primary key default 1 check (id = 1),
  app_name text not null default 'روزانه',
  registration_enabled boolean not null default true,
  announcement text not null default '',
  sms_provider text not null default 'supabase',
  sms_config jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_settings add column if not exists sms_provider text not null default 'supabase';
alter table public.app_settings add column if not exists sms_config jsonb;

create table if not exists public.phone_verifications (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now()
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.user_data enable row level security;
alter table public.app_settings enable row level security;
alter table public.phone_verifications enable row level security;

-- Browser clients have no direct table policies. The server uses its secret key
-- only after verifying the user's Auth token and checking their profile/role.
drop policy if exists "no direct profile access" on public.profiles;
drop policy if exists "no direct user data access" on public.user_data;
drop policy if exists "no direct app settings access" on public.app_settings;
drop policy if exists "no direct phone verification access" on public.phone_verifications;

create or replace function public.handle_new_roozaneh_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, phone_verified, role, is_active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    false,
    'user',
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_roozaneh on auth.users;
create trigger on_auth_user_created_roozaneh
after insert on auth.users
for each row execute function public.handle_new_roozaneh_user();
