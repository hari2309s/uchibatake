-- Uchibatake: the note while the app is closed can come once a week instead of every day.
--
-- weekday: null = every day; 0–6 = only on that local day (0 Sunday, as extract(dow)).
-- The rule matches isDue in @uchibatake/core/push-time. Still nothing from the field: the
-- day of the week is a setting, like the hour.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261211000000') then
      raise exception 'Already run here: 20261211000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261211000000');
  end if;
end;
$$;

alter table public.uchi_push add column if not exists weekday smallint check (weekday between 0 and 6);

-- The claim takes the day too (default: every day, so phones on an older build keep working).
drop function if exists public.uchi_claim_push(text, text, text, integer, integer, text);
create or replace function public.uchi_claim_push(p_endpoint text, p_p256dh text, p_auth text, p_hour integer, p_minute integer, p_tz text, p_weekday integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from public.uchi_push where endpoint = p_endpoint and user_id <> uid;
  if not exists (select 1 from public.uchi_push where endpoint = p_endpoint)
     and (select count(*) from public.uchi_push where user_id = uid) >= 10 then
    raise exception 'too many phones with the daily note';
  end if;
  insert into public.uchi_push as s (user_id, endpoint, p256dh, auth, hour, minute, tz, weekday)
  values (uid, p_endpoint, p_p256dh, p_auth, p_hour, p_minute, coalesce(nullif(p_tz, ''), 'UTC'), p_weekday)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, hour = excluded.hour, minute = excluded.minute, tz = excluded.tz, weekday = excluded.weekday,
        -- A new hour or day may still fall later today: let it send.
        last_sent_on = case when s.hour is distinct from excluded.hour or s.minute is distinct from excluded.minute or s.tz is distinct from excluded.tz or s.weekday is distinct from excluded.weekday then null else s.last_sent_on end;
end;
$$;

revoke all on function public.uchi_claim_push(text, text, text, integer, integer, text, integer) from public, anon;
grant execute on function public.uchi_claim_push(text, text, text, integer, integer, text, integer) to authenticated;

-- Due: as before, and on its weekday when it has one.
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
