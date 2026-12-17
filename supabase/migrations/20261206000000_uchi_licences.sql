-- Uchibatake: the Offline licence (paid once, no account).
--
-- A licence row is what we sold: its id (the same random id as in the key), how many
-- phones may use it, when it was issued, and whether it was refunded. Nothing about the
-- buyer: the payment provider keeps that.
-- A seat is one phone using it: only a hash of a random phone id mixed with the licence
-- id (@uchibatake/licence seatHash). We never see the phone's own id.
--
-- Phones never read these tables. The app's server routes use the service key:
--   /api/licence/activate  → uchi_licence_activate (counts phones, atomically)
--   /api/licence/status    → uchi_licence_refunded (the refund check, by licence id)

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261206000000') then
      raise exception 'Already run here: 20261206000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261206000000');
  end if;
end;
$$;

create table if not exists public.uchi_licences (
  id           text primary key check (id ~ '^[A-Za-z0-9_-]{16,64}$'),
  product      text not null default 'offline' check (product in ('offline')),
  seats        smallint not null default 5 check (seats between 1 and 100),
  issued       date not null default current_date,
  refunded_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.uchi_licence_seats (
  licence_id   text not null references public.uchi_licences (id) on delete cascade,
  seat         text not null check (seat ~ '^[A-Za-z0-9_-]{16,64}$'),
  activated_at timestamptz not null default now(),
  primary key (licence_id, seat)
);

alter table public.uchi_licences enable row level security;
alter table public.uchi_licence_seats enable row level security;
revoke all on public.uchi_licences, public.uchi_licence_seats from anon, authenticated;

-- A phone asks to use a licence. 'ok' (now, or already), 'full' (every seat taken by other
-- phones), 'refunded' or 'unknown'. The licence row is locked while counting, so two phones
-- at once can't both take the last seat.
create or replace function public.uchi_licence_activate(p_licence text, p_seat text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  lic public.uchi_licences;
  used integer;
begin
  select * into lic from public.uchi_licences where id = p_licence for update;
  if not found then return 'unknown'; end if;
  if lic.refunded_at is not null then return 'refunded'; end if;
  if exists (select 1 from public.uchi_licence_seats where licence_id = p_licence and seat = p_seat) then return 'ok'; end if;
  select count(*) into used from public.uchi_licence_seats where licence_id = p_licence;
  if used >= lic.seats then return 'full'; end if;
  insert into public.uchi_licence_seats (licence_id, seat) values (p_licence, p_seat);
  return 'ok';
end;
$$;

-- The refund check: only whether this licence was refunded (an unknown id is not).
create or replace function public.uchi_licence_refunded(p_licence text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select refunded_at is not null from public.uchi_licences where id = p_licence), false)
$$;

revoke all on function public.uchi_licence_activate(text, text), public.uchi_licence_refunded(text) from public, anon, authenticated;
grant execute on function public.uchi_licence_activate(text, text), public.uchi_licence_refunded(text) to service_role;
