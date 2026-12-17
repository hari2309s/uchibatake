-- Uchibatake: a phone's clock no longer decides who wins for long.
--
-- Shared rows carry the edit time the phone stamped (updated_at, ms), and the newest wins.
-- A phone whose clock ran ahead would win every edit until real time caught up, and a row
-- stamped far in the future would hold off everyone's edits. Now a write stamped more than
-- 10 minutes after the server's own time is refused, and the refusal says the server's time:
-- the phone moves its stamps back to it and sends again (apps/web/src/lib/data/sync.ts).
-- Rows already on the server stay as they are.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261212200000') then
      raise exception 'Already run here: 20261212200000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261212200000');
  end if;
end;
$$;

create or replace function public.uchi_rows_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if new.updated_at > now_ms + 600000 then
    raise exception 'uchi_clock_ahead:%', now_ms using errcode = 'P0001', hint = 'The phone''s clock is ahead of the server''s.';
  end if;
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null; -- stale: the phone pulls the newer row next time
    end if;
    new.household_id := old.household_id;
    new.tbl := old.tbl;
  end if;
  new.updated_by := auth.uid();
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;
