-- Uchibatake: a shared limit for the app's own server routes (first: the plant photo check).
--
-- The routes ran a limit per server instance, and a deployment runs many instances, so a
-- script could spend the free AI quota for everyone. This counts calls per address across
-- every instance, in fixed windows.
--
-- What's kept: the route's name, a keyed hash of the address (HMAC with a server secret: the
-- address itself is never stored, and the hash can't be reversed without the secret), the
-- window's start, and a count. Rows go once their window is an hour old.
-- Phones never touch this; the server calls uchi_rate_hit with the service key.

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261212300000') then
      raise exception 'Already run here: 20261212300000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261212300000');
  end if;
end;
$$;

create table if not exists public.uchi_rate (
  bucket       text        not null check (char_length(bucket) between 1 and 40),
  who          text        not null check (char_length(who) between 16 and 100),
  window_start timestamptz not null,
  hits         integer     not null default 1,
  primary key (bucket, who, window_start)
);
create index if not exists uchi_rate_old on public.uchi_rate (window_start);

alter table public.uchi_rate enable row level security;
revoke all on public.uchi_rate from anon, authenticated;

-- One more call from `who`: true while it's within `p_limit` calls in this `p_window_s`-second window.
create or replace function public.uchi_rate_hit(p_bucket text, p_who text, p_window_s integer, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  n integer;
begin
  insert into public.uchi_rate (bucket, who, window_start) values (p_bucket, p_who, w)
    on conflict (bucket, who, window_start) do update set hits = public.uchi_rate.hits + 1
    returning hits into n;
  -- Now and then (about one call in 50), old windows go.
  if random() < 0.02 then
    delete from public.uchi_rate where window_start < now() - interval '1 hour';
  end if;
  return n <= p_limit;
end;
$$;

revoke all on function public.uchi_rate_hit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.uchi_rate_hit(text, text, integer, integer) to service_role;
