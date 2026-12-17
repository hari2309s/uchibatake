-- Uchibatake: keeping the shared field small. Sensors write a row an hour; phones keep 90 days
-- of them (each night's coldest and warmest stay for good in the space's readings), and so does
-- the server. A day's slack, since an hour is written in the phone's own time.
-- Phones never call this; pg_cron runs it once a day (without pg_cron, run it by hand now and then).

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261213100000') then
      raise exception 'Already run here: 20261213100000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261213100000');
  end if;
end;
$$;

create or replace function public.uchi_compact()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.uchi_rows
   where tbl = 'sensor_hours'
     and data ->> 'hour' < to_char((now() at time zone 'utc') - interval '91 days', 'YYYY-MM-DD"T"HH24');
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.uchi_compact() from public, anon, authenticated;
grant execute on function public.uchi_compact() to service_role;

do $migration$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron not available: uchi_compact is not scheduled';
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.unschedule(jobid) from cron.job where jobname = 'uchi-compact';
  perform cron.schedule('uchi-compact', '17 3 * * *', 'select public.uchi_compact()');
end
$migration$;
