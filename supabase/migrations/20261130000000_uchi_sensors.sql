-- Uchibatake: sensors (SN01–SN07) and their hourly readings are shared with
-- the field, like its other rows. A helper's phone can be the one that reads
-- a sensor, so helpers may write its hours (and the night's reading, already
-- allowed); adding or removing a sensor stays with owners and editors.
-- The hub's address and key never leave the phone that holds them.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261130000000') then
      raise exception 'Already run here: 20261130000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261130000000');
  end if;
end;
$$;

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
