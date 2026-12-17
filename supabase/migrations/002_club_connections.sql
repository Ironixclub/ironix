-- Optional Club foundation. Connections grant no access to athlete_records.
create table public.club_connections (
  sender uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted boolean not null default false,
  primary key (sender, recipient),
  check (sender <> recipient)
);
create unique index club_one_connection_per_pair on public.club_connections
  (least(sender, recipient), greatest(sender, recipient));
create index club_recipient on public.club_connections (recipient);
alter table public.club_connections enable row level security;
revoke all on public.club_connections from anon, authenticated;
grant select, delete on public.club_connections to authenticated;
grant insert (recipient), update (accepted) on public.club_connections to authenticated;

create policy club_participants on public.club_connections for select to authenticated
  using ((select auth.uid()) in (sender, recipient));
create policy club_invite on public.club_connections for insert to authenticated
  with check (sender = (select auth.uid()) and not accepted);
create policy club_accept on public.club_connections for update to authenticated
  using (recipient = (select auth.uid()) and not accepted)
  with check (recipient = (select auth.uid()) and accepted);
create policy club_leave on public.club_connections for delete to authenticated
  using ((select auth.uid()) in (sender, recipient));
