-- Uchibatake: a shared field has a size limit on the server.
--
-- Security review (2026-12-17): anyone can make an account (an email link), share a field and
-- write rows to it, each up to 100 KB, with no limit on how many: storage paid for by us. Now each
-- field's rows and bytes are counted as they're written, and a write that would take it past the
-- limit is refused (the phone keeps its changes and says so calmly; apps/web/src/lib/data/sync.ts).
--
-- The limits are far beyond a family's field: years of jobs, harvests and notes, and ten sensors'
-- hours (kept 90 days) are a few tens of thousands of rows and some megabytes. They're kept in
-- uchi_field_limits (one row), so they can be changed without a migration:
--   update public.uchi_field_limits set max_rows = …, max_bytes = …;

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261217100000') then
      raise exception 'Already run here: 20261217100000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261217100000');
  end if;
end;
$$;

create table if not exists public.uchi_field_limits (
  one       boolean primary key default true check (one),
  max_rows  integer not null check (max_rows > 0),
  max_bytes bigint  not null check (max_bytes > 0)
);
insert into public.uchi_field_limits (max_rows, max_bytes) values (250000, 200 * 1024 * 1024) on conflict (one) do nothing;

-- What each field holds now: rows and bytes of data. A deleted row still counts: the server keeps
-- it, so every phone hears of the deletion (only sensor hours past 90 days are cleaned up).
create table if not exists public.uchi_field_size (
  household_id text    primary key references public.uchi_households (id) on delete cascade,
  rows         integer not null default 0,
  bytes        bigint  not null default 0
);

alter table public.uchi_field_limits enable row level security;
alter table public.uchi_field_size enable row level security;
revoke all on public.uchi_field_limits, public.uchi_field_size from anon, authenticated;

-- Counts every write; refuses one that grows a field past its limit. Runs after the row guard,
-- and only for writes it let through (a stale update never gets here).
create or replace function public.uchi_rows_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  h text;
  d_rows integer;
  d_bytes bigint;
  n_rows integer;
  n_bytes bigint;
  lim public.uchi_field_limits;
begin
  if tg_op = 'DELETE' then
    -- A field being deleted takes its count with it: only ever an update here, never a new count.
    update public.uchi_field_size f set rows = f.rows - 1, bytes = f.bytes - octet_length(old.data::text)
     where f.household_id = old.household_id;
    return null;
  end if;
  h := new.household_id;
  if tg_op = 'INSERT' then
    d_rows := 1;
    d_bytes := octet_length(new.data::text);
  else
    d_rows := 0;
    d_bytes := octet_length(new.data::text) - octet_length(old.data::text);
  end if;
  insert into public.uchi_field_size as f (household_id, rows, bytes) values (h, d_rows, d_bytes)
    on conflict (household_id) do update set rows = f.rows + d_rows, bytes = f.bytes + d_bytes
    returning f.rows, f.bytes into n_rows, n_bytes;
  if d_rows > 0 or d_bytes > 0 then
    select * into lim from public.uchi_field_limits limit 1;
    -- uchi_join's own stamp on the member row (a few bytes) never keeps someone out of their family's field.
    if found and (n_rows > lim.max_rows or n_bytes > lim.max_bytes) and coalesce(current_setting('uchi.size_exempt', true), '') <> 'on' then
      raise exception 'uchi_field_full' using errcode = 'P0001', hint = 'The shared field has reached its size limit.';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.uchi_rows_size() from public, anon, authenticated;

drop trigger if exists uchi_rows_size on public.uchi_rows;
create trigger uchi_rows_size after insert or update or delete on public.uchi_rows
  for each row execute function public.uchi_rows_size();

-- Joining a full field still works: the join's stamp on the member row is let through.
-- Joins with an invite (leaving any other shared field first). Returns the field, role and member.
create or replace function public.uchi_join(p_code text)
returns table (household_id text, role text, member_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  inv public.uchi_invites;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into inv from public.uchi_invites i where i.code = p_code and i.used_at is null and i.expires_at > now() for update;
  if inv.code is null then raise exception 'invite not valid'; end if;
  -- The one who sent it must still be able to invite in that field.
  if not exists (select 1 from public.uchi_members m where m.user_id = inv.invited_by and m.household_id = inv.household_id and m.role in ('owner', 'editor')) then
    raise exception 'invite not valid';
  end if;
  if not exists (select 1 from public.uchi_members m where m.user_id = uid and m.household_id = inv.household_id) then
    perform public.uchi_leave();
    insert into public.uchi_members (household_id, user_id, role) values (inv.household_id, uid, inv.role);
  end if;
  -- The family member the invite was for is now this account (and has its role), on every phone;
  -- never a member row someone else in the field has joined as.
  -- Only this stamp may pass a full field's size limit (uchi_rows_size): for this transaction only.
  perform set_config('uchi.size_exempt', 'on', true);
  update public.uchi_rows r
     set data = r.data || jsonb_build_object('user_id', uid::text, 'role', inv.role,
                 'updated_at', greatest(r.updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)),
         updated_at = greatest(r.updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
   where r.household_id = inv.household_id and r.tbl = 'members' and r.id = inv.member_id
     and not exists (select 1 from public.uchi_members j where j.household_id = inv.household_id and j.user_id <> uid and j.user_id::text = r.data->>'user_id');
  perform set_config('uchi.size_exempt', 'off', true);
  update public.uchi_invites i set used_by = uid, used_at = now() where i.code = p_code;
  return query select m.household_id, m.role, inv.member_id from public.uchi_members m where m.user_id = uid;
end;
$$;

-- The fields already here, counted once.
insert into public.uchi_field_size (household_id, rows, bytes)
select household_id, count(*), coalesce(sum(octet_length(data::text)), 0) from public.uchi_rows group by household_id
on conflict (household_id) do update set rows = excluded.rows, bytes = excluded.bytes;
