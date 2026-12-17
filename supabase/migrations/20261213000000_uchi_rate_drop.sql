-- Uchibatake: the plant photo check now runs only with the family's own AI key, from the phone
-- straight to the provider. Our server runs no AI, so the limit that guarded our free quota
-- (20261212300000_uchi_rate.sql) has nothing to guard. Its counters are dropped with it.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261213000000') then
      raise exception 'Already run here: 20261213000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261213000000');
  end if;
end;
$$;

drop function if exists public.uchi_rate_hit(text, text, integer, integer);
drop table if exists public.uchi_rate;
