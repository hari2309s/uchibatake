-- Uchibatake: keeping the shared field small. Sensors write a row an hour; phones keep 90 days
-- of them (each night's coldest and warmest stay for good in the space's readings), and so does
-- the server. A day's slack, since an hour is written in the phone's own time.
-- Phones never call this; pg_cron runs it once a day (without pg_cron, run it by hand now and then).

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
