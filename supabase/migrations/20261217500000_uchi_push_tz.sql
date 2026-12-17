-- Uchibatake: the daily note's time zones are checked when they're saved, not on every run.
--
-- uchi_push_due joined pg_timezone_names (about 1,200 rows, read from the zone files) on every
-- run, only to treat an unknown zone as UTC. Now a zone is checked when a phone saves it (an
-- unknown one is kept as UTC, which is what it meant before), and the run converts each saved
-- zone directly. A zone the server stops knowing later (a tzdata upgrade dropping an old name)
-- still counts as UTC for that phone, rather than stopping everyone's note.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261217500000') then
      raise exception 'Already run here: 20261217500000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261217500000');
  end if;
end;
$$;

create or replace function public.uchi_push_tz()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = new.tz) then
    new.tz := 'UTC';
  end if;
  return new;
end;
$$;

drop trigger if exists uchi_push_tz on public.uchi_push;
create trigger uchi_push_tz before insert or update of tz on public.uchi_push
  for each row execute function public.uchi_push_tz();

-- Zones saved before this: unknown ones become UTC (as they were treated).
update public.uchi_push s set tz = 'UTC'
 where not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = s.tz);

create or replace function public.uchi_push_local(p_now timestamptz, p_tz text)
returns timestamp
language plpgsql
stable
set search_path = ''
as $$
begin
  return p_now at time zone p_tz;
exception when invalid_parameter_value then
  return p_now at time zone 'UTC';
end;
$$;

revoke all on function public.uchi_push_local(timestamptz, text) from public, anon, authenticated;

-- Dropped first, as the weekly-note migration did: a database still holding an older uchi_push_due
-- (without weekday) can't have its columns changed in place. Nothing else in the database calls it;
-- its grants are set again just below.
drop function if exists public.uchi_push_due(timestamptz, integer, uuid, integer);
create or replace function public.uchi_push_due(p_now timestamptz, p_catch_up integer, p_after uuid default '00000000-0000-0000-0000-000000000000', p_limit integer default 1000)
returns table (id uuid, endpoint text, p256dh text, auth text, hour smallint, minute smallint, tz text, last_sent_on date, weekday smallint, local_date date)
language sql
stable
security definer
set search_path = ''
as $$
  with subs as (
    select s.*,
           public.uchi_push_local(p_now, s.tz) as local_ts
    from public.uchi_push s
    where s.id > p_after
  ), timed as (
    select subs.*,
           (extract(hour from local_ts) * 60 + extract(minute from local_ts))::integer as local_min,
           (subs.hour * 60 + subs.minute)::integer as wake_min
    from subs
  )
  select t.id, t.endpoint, t.p256dh, t.auth, t.hour, t.minute, t.tz, t.last_sent_on, t.weekday, t.local_ts::date
  from timed t
  where t.last_sent_on is distinct from t.local_ts::date
    and t.local_min >= t.wake_min
    and t.local_min < t.wake_min + p_catch_up
    and (t.weekday is null or extract(dow from t.local_ts) = t.weekday)
  order by t.id
  limit p_limit
$$;

revoke all on function public.uchi_push_due(timestamptz, integer, uuid, integer) from public, anon, authenticated;
grant execute on function public.uchi_push_due(timestamptz, integer, uuid, integer) to service_role;
