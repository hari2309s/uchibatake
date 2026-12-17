-- Uchibatake: invites can't outlive the person who sent them, or be used to look in after leaving.
--
-- Security review (2026-12-06), two findings, both fixed here:
-- 1. An editor could make invites, be taken off the field (or made a helper), and join
--    again as an editor with one of them. Now a join needs the inviter to still be an
--    owner or editor of that field, and taking someone off (or making them a helper, or
--    their leaving) cancels the invites they made and haven't been used.
-- 2. Whoever used an invite could open its preview forever, seeing the field's place,
--    members and what grows where after being taken off. Now only while still in it.
-- Also: an invite is only for a family member nobody in the field has joined as, and a
-- join never moves someone else's member row to the joining account. The owner can
-- cancel every open invite (uchi_revoke_invites).

-- Runs once: once the ledger exists (20261218000000_uchi_migrations.sql), this records itself in it,
-- and a second run is refused. In one transaction (the SQL editor), a failure further down undoes both.
do $$
begin
  if to_regclass('public.uchi_migrations') is not null then
    if exists (select 1 from public.uchi_migrations where version = '20261207000000') then
      raise exception 'Already run here: 20261207000000. Nothing was changed.'
        using hint = '`pnpm db:status` lists the migrations this database still needs.';
    end if;
    insert into public.uchi_migrations (version) values ('20261207000000');
  end if;
end;
$$;

-- "Send a link": owners and editors make an invite for a family member not yet joined.
create or replace function public.uchi_invite(p_role text, p_member_id text, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h text;
  c text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select m.household_id into h from public.uchi_members m where m.user_id = uid and m.role in ('owner', 'editor');
  if h is null then raise exception 'not allowed'; end if;
  if p_role not in ('editor', 'helper') then raise exception 'bad role'; end if;
  if not exists (
    select 1 from public.uchi_rows r
     where r.household_id = h and r.tbl = 'members' and r.id = p_member_id and not r.deleted
       -- Not someone who has already joined this field as this member.
       and not exists (select 1 from public.uchi_members j where j.household_id = h and j.user_id::text = r.data->>'user_id')
  ) then
    raise exception 'no such member';
  end if;
  if (select count(*) from public.uchi_invites i where i.household_id = h and i.used_at is null and i.expires_at > now()) >= 20 then
    raise exception 'too many open invites';
  end if;
  insert into public.uchi_invites (code, household_id, role, member_id, invited_by, inviter_name)
  values (c, h, p_role, p_member_id, uid, nullif(left(p_name, 60), ''));
  return c;
end;
$$;

-- M13 preview: a valid code; or one this account used, while it's still in that field.
create or replace function public.uchi_invite_preview(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'inviter', i.inviter_name,
    'role', i.role,
    'member_id', i.member_id,
    'place', (select r.data->>'place' from public.uchi_rows r where r.household_id = i.household_id and r.tbl = 'households' and not r.deleted limit 1),
    'members', coalesce((select jsonb_agg(jsonb_build_object('name', r.data->>'name', 'mark', r.data->'mark') order by (r.data->>'sort')::int)
                         from public.uchi_rows r where r.household_id = i.household_id and r.tbl = 'members' and not r.deleted), '[]'::jsonb),
    'spaces', coalesce((select jsonb_agg(jsonb_build_object('name', s.data->>'name', 'type', s.data->>'type', 'facing', s.data->>'facing',
                         'crops', (select coalesce(jsonb_agg(distinct p.data->>'crop_id'), '[]'::jsonb) from public.uchi_rows p
                                    where p.household_id = i.household_id and p.tbl = 'plantings' and not p.deleted
                                      and p.data->>'space_id' = s.id and p.data->>'status' = 'growing' and p.data->>'crop_id' is not null))
                         order by (s.data->>'sort')::int)
                         from public.uchi_rows s where s.household_id = i.household_id and s.tbl = 'spaces' and not s.deleted), '[]'::jsonb),
    'already', exists (select 1 from public.uchi_members m where m.user_id = auth.uid() and m.household_id = i.household_id),
    'elsewhere', exists (select 1 from public.uchi_members m where m.user_id = auth.uid() and m.household_id <> i.household_id)
  )
  from public.uchi_invites i
  -- The person who used it can open it again (to bring the field to another phone, or after a
  -- join that didn't finish) only while they're still in that field.
  where i.code = p_code and auth.uid() is not null
    and (
      (i.used_at is null and i.expires_at > now())
      or (i.used_by = auth.uid()
          and exists (select 1 from public.uchi_members m where m.user_id = auth.uid() and m.household_id = i.household_id))
    )
$$;

-- An account's ties to a field's invites go: its unused invites are cancelled, and it no
-- longer counts as the one who used the invite it joined with.
create or replace function public.uchi_forget_invites(p_household text, p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.uchi_invites i where i.household_id = p_household and i.invited_by = p_user and i.used_at is null;
  update public.uchi_invites i set used_by = null where i.household_id = p_household and i.used_by = p_user;
$$;
revoke all on function public.uchi_forget_invites(text, uuid) from public, anon, authenticated;

-- Leaves the account's shared field; the field goes when its last member leaves.
create or replace function public.uchi_leave()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h text;
begin
  select m.household_id into h from public.uchi_members m where m.user_id = uid;
  if h is null then return; end if;
  delete from public.uchi_members m where m.user_id = uid;
  perform public.uchi_forget_invites(h, uid);
  if not exists (select 1 from public.uchi_members m where m.household_id = h) then
    delete from public.uchi_households where id = h;
  elsif not exists (select 1 from public.uchi_members m where m.household_id = h and m.role = 'owner') then
    -- Someone must still be able to look after it all: whoever joined first.
    update public.uchi_members m set role = 'owner'
     where m.household_id = h
       and m.user_id = (select m2.user_id from public.uchi_members m2 where m2.household_id = h order by m2.joined_at, m2.user_id limit 1);
  end if;
end;
$$;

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
  update public.uchi_rows r
     set data = r.data || jsonb_build_object('user_id', uid::text, 'role', inv.role,
                 'updated_at', greatest(r.updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)),
         updated_at = greatest(r.updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
   where r.household_id = inv.household_id and r.tbl = 'members' and r.id = inv.member_id
     and not exists (select 1 from public.uchi_members j where j.household_id = inv.household_id and j.user_id <> uid and j.user_id::text = r.data->>'user_id');
  update public.uchi_invites i set used_by = uid, used_at = now() where i.code = p_code;
  return query select m.household_id, m.role, inv.member_id from public.uchi_members m where m.user_id = uid;
end;
$$;

-- The owner changes a joined member's role; made a helper, their unused invites are cancelled.
create or replace function public.uchi_set_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h text;
begin
  if p_role not in ('editor', 'helper') then raise exception 'bad role'; end if;
  select m.household_id into h from public.uchi_members m where m.user_id = uid and m.role = 'owner';
  if h is null then raise exception 'not allowed'; end if;
  if p_user = uid then raise exception 'the owner stays the owner'; end if;
  update public.uchi_members m set role = p_role where m.household_id = h and m.user_id = p_user;
  if not found then raise exception 'not in this field'; end if;
  if p_role = 'helper' then
    delete from public.uchi_invites i where i.household_id = h and i.invited_by = p_user and i.used_at is null;
  end if;
end;
$$;

-- The owner takes someone off the shared field; their invites go with them.
create or replace function public.uchi_remove_member(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h text;
begin
  select m.household_id into h from public.uchi_members m where m.user_id = uid and m.role = 'owner';
  if h is null then raise exception 'not allowed'; end if;
  if p_user = uid then raise exception 'use leave instead'; end if;
  delete from public.uchi_members m where m.household_id = h and m.user_id = p_user;
  if not found then raise exception 'not in this field'; end if;
  perform public.uchi_forget_invites(h, p_user);
end;
$$;

-- The owner cancels every open invite in the field (links sent that shouldn't work any more).
create or replace function public.uchi_revoke_invites()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h text;
  n integer;
begin
  select m.household_id into h from public.uchi_members m where m.user_id = uid and m.role = 'owner';
  if h is null then raise exception 'not allowed'; end if;
  delete from public.uchi_invites i where i.household_id = h and i.used_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.uchi_revoke_invites() from public, anon;
grant execute on function public.uchi_revoke_invites() to authenticated;
