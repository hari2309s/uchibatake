-- Uchibatake: sensors (SN01–SN07) and their hourly readings are shared with
-- the field, like its other rows. A helper's phone can be the one that reads
-- a sensor, so helpers may write its hours (and the night's reading, already
-- allowed); adding or removing a sensor stays with owners and editors.
-- The hub's address and key never leave the phone that holds them.

alter table public.uchi_rows drop constraint if exists uchi_rows_tbl_check;
alter table public.uchi_rows add constraint uchi_rows_tbl_check
  check (tbl in ('households', 'members', 'spaces', 'plantings', 'tasks', 'harvests', 'journal_entries', 'seeds', 'reminders', 'notices', 'readings', 'sensors', 'sensor_hours'));

create or replace function public.uchi_can_write(h text, t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role in ('owner', 'editor')
         or (role = 'helper' and t in ('tasks', 'harvests', 'journal_entries', 'notices', 'reminders', 'plantings', 'readings', 'sensor_hours'))
       from public.uchi_members where household_id = h and user_id = auth.uid()),
    false)
$$;
