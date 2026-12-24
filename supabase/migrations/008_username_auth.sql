-- IRONIX username-only auth identities, case-insensitive uniqueness, and server-side rate-limit store.
-- Purely additive migration (preserves existing users, data, and RLS policies).

-- 1. Authoritative username <-> auth.users(id) mapping
create table if not exists public.user_identities (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (
    char_length(username) between 3 and 24
    and username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,22}[A-Za-z0-9]$'
    and position('..' in username) = 0
  ),
  username_normalized text not null unique check (username_normalized = lower(username)),
  auth_email text not null unique check (char_length(auth_email) between 5 and 254),
  has_verified_email boolean not null default false,
  recovery_email text check (recovery_email is null or char_length(recovery_email) between 5 and 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger user_identities_set_updated_at
  before update on public.user_identities
  for each row execute function public.set_updated_at();

alter table public.user_identities enable row level security;
revoke all on public.user_identities from public, anon, authenticated;
grant select on public.user_identities to authenticated;

create policy user_identities_owner_select on public.user_identities
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Mirror optional username on user_profiles with case-insensitive uniqueness
alter table public.user_profiles
  add column if not exists username text check (
    username is null
    or (
      char_length(username) between 3 and 24
      and username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,22}[A-Za-z0-9]$'
      and position('..' in username) = 0
    )
  );

alter table public.user_profiles
  add column if not exists username_normalized text;

create unique index if not exists user_profiles_username_normalized_uniq
  on public.user_profiles (username_normalized)
  where username_normalized is not null;

-- 3. Server-only hashed rate-limit buckets for auth endpoints (no client access)
create table if not exists public.auth_rate_limits (
  bucket_key text primary key check (char_length(bucket_key) between 8 and 128),
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

create trigger auth_rate_limits_set_updated_at
  before update on public.auth_rate_limits
  for each row execute function public.set_updated_at();

alter table public.auth_rate_limits enable row level security;
revoke all on public.auth_rate_limits from public, anon, authenticated;
