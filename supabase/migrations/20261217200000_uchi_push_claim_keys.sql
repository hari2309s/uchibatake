-- Uchibatake: a browser's note moves to another account only with that browser's own keys.
--
-- Security review (2026-12-17): uchi_claim_push moved a push address's row to whoever claimed it.
-- Anyone signed in who learned another browser's push address could take its note (the wake-up
-- carries nothing from the field, so the harm was that browser losing its note). Now the row
-- moves only when the claim has the same push keys (p256dh, auth), which only that browser and
-- the server know: the same browser signing in as someone else still moves, as before.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261217200000') then
      raise exception 'Already run here: 20261217200000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261217200000');
  end if;
end;
$$;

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
  -- Another account's row for this browser moves here only with the browser's own push keys:
  -- a push address alone (from a log, a shared screen) isn't enough to take someone's note.
  delete from public.uchi_push where endpoint = p_endpoint and user_id <> uid and p256dh = p_p256dh and auth = p_auth;
  if exists (select 1 from public.uchi_push where endpoint = p_endpoint and user_id <> uid) then
    raise exception 'push address in use';
  end if;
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
