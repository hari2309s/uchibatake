-- Uchibatake: the database remembers which migrations it has run, and refuses one a second time.
--
-- Migrations are pasted into the SQL editor by hand, and nothing recorded what had run: a missed
-- one (the weekly note, 20261211) went unnoticed, and running an older file again could quietly
-- put back a function a later one had replaced (uchi_claim_push lost its push-key check that way).
-- Now each migration is written down here as it runs. From this one on, each starts with
-- uchi_migration_once('<its version>'); the older ones do the same at their top, written out
-- (they can't rely on this function: on a fresh database they run before it exists). The SQL
-- editor runs a file as one transaction, so a refused file changes nothing.
-- `pnpm db:status` prints a query that lists the migrations a database hasn't run yet. The
-- protection starts once this file has run; before that, the older files' checks find no ledger.
--
-- The migrations before this one are recorded as run: the live database had run them all
-- (2026-12-17). The two that can be checked are recorded only if they did: the weekly note by its
-- weekday column, and the concurrent index isn't recorded at all (db:status looks for the index
-- itself, as it can't record itself). If one is recorded that hasn't run, take it out and run it:
--   delete from public.uchi_migrations where version = '<version>';

create table if not exists public.uchi_migrations (
  version text primary key check (version ~ '^[0-9]{14}$'),
  applied_at timestamptz not null default now()
);

-- Only the database's owner (the SQL editor) reads or writes it: not phones, and not the server's
-- secret key (service_role), so neither a bug there nor a leaked key can change the history.
alter table public.uchi_migrations enable row level security;
revoke all on public.uchi_migrations from public, anon, authenticated, service_role;

create or replace function public.uchi_migration_once(p_version text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.uchi_migrations where version = p_version) then
    raise exception 'Already run here: %. Nothing was changed.', p_version
      using hint = '`pnpm db:status` lists the migrations this database still needs.';
  end if;
  insert into public.uchi_migrations (version) values (p_version);
end;
$$;

revoke all on function public.uchi_migration_once(text) from public, anon, authenticated, service_role;

select public.uchi_migration_once('20261218000000');

insert into public.uchi_migrations (version) values
  ('20261126000000'), ('20261127000000'), ('20261128000000'), ('20261129000000'), ('20261130000000'),
  ('20261205000000'), ('20261206000000'), ('20261207000000'), ('20261212000000'),
  ('20261212100000'), ('20261212200000'), ('20261212300000'), ('20261213000000'), ('20261213100000'),
  ('20261217000000'), ('20261217100000'), ('20261217200000'), ('20261217400000'),
  ('20261217500000')
on conflict (version) do nothing;

-- The weekly note (once missed on the live database): only if its column is there.
insert into public.uchi_migrations (version)
select '20261211000000'
where exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'uchi_push' and column_name = 'weekday')
on conflict (version) do nothing;
