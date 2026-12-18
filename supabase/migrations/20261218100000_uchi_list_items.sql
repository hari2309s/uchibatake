-- Uchibatake: the kitchen list (K01–K10). Shared with the field like any other row, but each
-- row's data reaches the server sealed: AES-GCM with a key made from the family's household key,
-- which never comes here (it travels in an invite link after the #, or phone to phone). So the
-- server holds `{"sealed": "<base64url>"}` and can't read what a family buys.
-- Helpers may write it: adding milk to the list is a job anyone in the family does.

select public.uchi_migration_once('20261218100000');

alter table public.uchi_rows drop constraint if exists uchi_rows_tbl_check;
alter table public.uchi_rows add constraint uchi_rows_tbl_check
  check (tbl in ('households', 'members', 'spaces', 'plantings', 'tasks', 'harvests', 'journal_entries', 'seeds', 'reminders', 'notices', 'readings', 'sensors', 'sensor_hours', 'fish', 'water_checks', 'list_items'));

-- The list is only ever kept sealed: a build that sent it readable (a bug) is refused, so the
-- privacy note ("we don't know what you buy") stays true whatever a phone sends.
alter table public.uchi_rows drop constraint if exists uchi_rows_list_sealed;
alter table public.uchi_rows add constraint uchi_rows_list_sealed
  check (tbl <> 'list_items' or (jsonb_typeof(data -> 'sealed') = 'string' and data - 'sealed' = '{}'::jsonb));

create or replace function public.uchi_can_write(h text, t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role in ('owner', 'editor')
         or (role = 'helper' and t in ('tasks', 'harvests', 'journal_entries', 'notices', 'reminders', 'plantings', 'readings', 'sensor_hours', 'water_checks', 'list_items'))
       from public.uchi_members where household_id = h and user_id = auth.uid()),
    false)
$$;
