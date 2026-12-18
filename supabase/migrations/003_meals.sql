-- Extend the key domain without changing owner, grants, RLS or existing JSON.
alter table public.athlete_records
  drop constraint athlete_records_key_check,
  add constraint athlete_records_key_check check (
    key = 'settings' or key ~ '^(workout|measurement|approval|meal):[0-9a-zA-Z-]+$'
  );
