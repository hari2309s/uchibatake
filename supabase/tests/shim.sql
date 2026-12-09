-- What Supabase gives every project, in plain Postgres, so the migrations and their tests
-- run anywhere (CI's Postgres, a laptop's). Only what the migrations use:
--   roles anon, authenticated, service_role (service_role skips row level security)
--   auth.users and auth.uid() (here: the 'request.jwt.claim.sub' setting, as PostgREST sets it)
--   Supabase's default grants: new tables and functions in public are open to all three
--   roles unless a migration revokes them, so a missing revoke shows up in the tests.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
