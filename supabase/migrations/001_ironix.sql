create table public.athlete_records (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check(key = 'settings' or key ~ '^(workout|measurement|approval):[0-9a-zA-Z-]+$'),
  payload jsonb not null check(jsonb_typeof(payload)='object'),
  primary key(owner,key)
);
alter table public.athlete_records enable row level security;
revoke all on public.athlete_records from anon, authenticated;
grant select,insert,update on public.athlete_records to authenticated;
create policy personal_read on public.athlete_records for select to authenticated using ((select auth.uid())=owner);
create policy personal_insert on public.athlete_records for insert to authenticated with check ((select auth.uid())=owner);
create policy personal_edit on public.athlete_records for update to authenticated using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
