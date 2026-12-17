-- Uchibatake: the daily-note tick asks only for the browsers whose time has come.
--
-- Before, /api/push/tick read every row each run (every 15 minutes) and worked out in the
-- app which were due. This answers the same question in the database, with the same rule
-- as isDue in @uchibatake/core/push-time: in the phone's own time zone (UTC for one Postgres doesn't
-- know), at or after its wake time and within the catch-up window, and not already woken
-- that local day. A page at a time, by id (p_after). The tick still checks each row with isDue.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261205000000') then
      raise exception 'Already run here: 20261205000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261205000000');
  end if;
end;
$$;

create or replace function public.uchi_push_due(p_now timestamptz, p_catch_up integer, p_after uuid default '00000000-0000-0000-0000-000000000000', p_limit integer default 1000)
returns table (id uuid, endpoint text, p256dh text, auth text, hour smallint, minute smallint, tz text, last_sent_on date, local_date date)
language sql
stable
security definer
set search_path = ''
as $$
  with subs as (
    select s.*,
           (p_now at time zone coalesce(z.name, 'UTC')) as local_ts
    from public.uchi_push s
    left join pg_catalog.pg_timezone_names z on z.name = s.tz
    where s.id > p_after
  ), timed as (
    select subs.*,
           (extract(hour from local_ts) * 60 + extract(minute from local_ts))::integer as local_min,
           (subs.hour * 60 + subs.minute)::integer as wake_min
    from subs
  )
  select t.id, t.endpoint, t.p256dh, t.auth, t.hour, t.minute, t.tz, t.last_sent_on, t.local_ts::date
  from timed t
  where t.last_sent_on is distinct from t.local_ts::date
    and t.local_min >= t.wake_min
    and t.local_min < t.wake_min + p_catch_up
  order by t.id
  limit p_limit
$$;

-- Only the tick (service key) may ask.
revoke all on function public.uchi_push_due(timestamptz, integer, uuid, integer) from public, anon, authenticated;
grant execute on function public.uchi_push_due(timestamptz, integer, uuid, integer) to service_role;
