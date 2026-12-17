-- Uchibatake: a sensor's home hub address stays on the phone that reads it.
--
-- Security review (2026-12-17): the shared sensor row carried `hub`, the address of the home
-- hub it's read from. For a Home Assistant Cloud hub that's the home's own web address, and the
-- privacy page says it stays on the phone. Phones no longer send it (core/merge.ts LOCAL_ONLY).
-- 1. The row guard takes it out of every sensor row written from now on, whichever build sent it.
-- 2. The rows already here lose it.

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
  -- A sensor's hub address belongs to the phone that reads it, never to the share.
  if new.tbl = 'sensors' then
    new.data := new.data - 'hub';
  end if;
  new.updated_by := auth.uid();
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- The guard is off for this one statement (the migration runs in one transaction): it would
-- refuse a row stamped ahead of the server's clock, and this isn't an edit anyone made (no new
-- stamp, nothing for phones to pull).
alter table public.uchi_rows disable trigger uchi_rows_guard;
update public.uchi_rows set data = data - 'hub' where tbl = 'sensors' and data ? 'hub';
alter table public.uchi_rows enable trigger uchi_rows_guard;
