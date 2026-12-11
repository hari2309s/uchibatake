-- Uchibatake: fish (FI03–FI16). A water space is a space like any other; the fish
-- that came home and the family's water checks are shared with the field. Helpers
-- may write water checks (a job like reading a thermometer); bringing fish home or
-- ending them stays with owners and editors.

alter table public.uchi_rows drop constraint if exists uchi_rows_tbl_check;
alter table public.uchi_rows add constraint uchi_rows_tbl_check
  check (tbl in ('households', 'members', 'spaces', 'plantings', 'tasks', 'harvests', 'journal_entries', 'seeds', 'reminders', 'notices', 'readings', 'sensors', 'sensor_hours', 'fish', 'water_checks'));

create or replace function public.uchi_can_write(h text, t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role in ('owner', 'editor')
         or (role = 'helper' and t in ('tasks', 'harvests', 'journal_entries', 'notices', 'reminders', 'plantings', 'readings', 'sensor_hours', 'water_checks'))
       from public.uchi_members where household_id = h and user_id = auth.uid()),
    false)
$$;
