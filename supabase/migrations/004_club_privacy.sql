-- Club privacy, closed invites, blocking, limits and opt-in public summary.
-- Applies cleanly after 001_ironix.sql, 002_club_connections.sql and 003_meals.sql.
-- Grants zero access to public.athlete_records.

create table if not exists public.club_profiles (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  visible boolean not null default false,
  display_name text not null default '' check (char_length(display_name) <= 35),
  streak integer not null default 0 check (streak >= 0),
  compliant_days date[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.club_profiles enable row level security;
revoke all on public.club_profiles from anon, authenticated;
grant select, insert, update on public.club_profiles to authenticated;

create table if not exists public.club_blocks (
  blocker uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create index if not exists club_blocks_blocked_idx on public.club_blocks (blocked);
alter table public.club_blocks enable row level security;
revoke all on public.club_blocks from anon, authenticated;
grant select, insert, delete on public.club_blocks to authenticated;

create policy club_blocks_owner_read on public.club_blocks for select to authenticated
  using (blocker = (select auth.uid()));
create policy club_blocks_owner_insert on public.club_blocks for insert to authenticated
  with check (blocker = (select auth.uid()));
create policy club_blocks_owner_delete on public.club_blocks for delete to authenticated
  using (blocker = (select auth.uid()));

create policy club_profiles_owner_read on public.club_profiles for select to authenticated
  using (owner = (select auth.uid()));
create policy club_profiles_owner_insert on public.club_profiles for insert to authenticated
  with check (owner = (select auth.uid()));
create policy club_profiles_owner_update on public.club_profiles for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

create policy club_profiles_friend_read on public.club_profiles for select to authenticated
  using (
    visible = true
    and exists (
      select 1 from public.club_connections c
      where c.accepted = true
        and (
          (c.sender = (select auth.uid()) and c.recipient = club_profiles.owner)
          or (c.recipient = (select auth.uid()) and c.sender = club_profiles.owner)
        )
    )
    and not exists (
      select 1 from public.club_blocks b
      where (b.blocker = (select auth.uid()) and b.blocked = club_profiles.owner)
         or (b.blocker = club_profiles.owner and b.blocked = (select auth.uid()))
    )
  );

create or replace function public.club_on_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.club_connections
  where (sender = new.blocker and recipient = new.blocked)
     or (sender = new.blocked and recipient = new.blocker);
  return new;
end;
$$;

drop trigger if exists club_block_cleanup on public.club_blocks;
create trigger club_block_cleanup
  after insert on public.club_blocks
  for each row execute function public.club_on_block();

create or replace function public.club_check_connection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.club_blocks b
    where (b.blocker = new.sender and b.blocked = new.recipient)
       or (b.blocker = new.recipient and b.blocked = new.sender)
  ) then
    raise exception 'club_blocked';
  end if;

  if (
    select count(*) from public.club_connections c
    where c.sender = new.sender and c.accepted = false
  ) >= 10 then
    raise exception 'club_pending_limit';
  end if;

  if (
    select count(*) from public.club_connections c
    where c.sender = new.sender or c.recipient = new.sender
  ) >= 30 then
    raise exception 'club_connection_limit';
  end if;

  return new;
end;
$$;

drop trigger if exists club_connection_guard on public.club_connections;
create trigger club_connection_guard
  before insert on public.club_connections
  for each row execute function public.club_check_connection();

create table if not exists public.club_invites (
  code text primary key check (code ~ '^[A-Z0-9]{8,24}$'),
  creator uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists club_invites_creator_idx on public.club_invites (creator);
alter table public.club_invites enable row level security;
revoke all on public.club_invites from anon, authenticated;
grant select, delete on public.club_invites to authenticated;
grant insert (code, expires_at) on public.club_invites to authenticated;

create policy club_invites_owner_read on public.club_invites for select to authenticated
  using (creator = (select auth.uid()));
create policy club_invites_owner_insert on public.club_invites for insert to authenticated
  with check (creator = (select auth.uid()) and used_by is null);
create policy club_invites_owner_delete on public.club_invites for delete to authenticated
  using (creator = (select auth.uid()));

create or replace function public.club_check_invite_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    select count(*) from public.club_invites i
    where i.creator = new.creator and i.used_by is null and i.expires_at > now()
  ) >= 10 then
    raise exception 'club_invite_limit';
  end if;
  return new;
end;
$$;

drop trigger if exists club_invite_limit_guard on public.club_invites;
create trigger club_invite_limit_guard
  before insert on public.club_invites
  for each row execute function public.club_check_invite_limit();

create or replace function public.redeem_club_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.club_invites%rowtype;
begin
  if v_user is null then
    raise exception 'club_auth_required';
  end if;

  select * into v_invite
  from public.club_invites
  where code = upper(trim(p_code))
  for update;

  if not found then
    raise exception 'club_invite_not_found';
  end if;
  if v_invite.used_by is not null then
    raise exception 'club_invite_used';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'club_invite_expired';
  end if;
  if v_invite.creator = v_user then
    raise exception 'club_invite_self';
  end if;
  if exists (
    select 1 from public.club_blocks b
    where (b.blocker = v_user and b.blocked = v_invite.creator)
       or (b.blocker = v_invite.creator and b.blocked = v_user)
  ) then
    raise exception 'club_blocked';
  end if;

  update public.club_invites set used_by = v_user where code = v_invite.code;

  insert into public.club_connections (sender, recipient, accepted)
  values (v_invite.creator, v_user, false);

  return v_invite.creator;
end;
$$;

revoke all on function public.redeem_club_invite(text) from public, anon;
grant execute on function public.redeem_club_invite(text) to authenticated;
