-- The server's rules, tested as the people who meet them: who may read and write a shared
-- field, invites (and their lifecycle after the security review), leaving, deleting an
-- account, the daily note, and the Offline licence's seats. Run by supabase/tests/run.sh
-- after shim.sql and every migration, on a fresh database. Any failure stops the run.

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- Helpers ---------------------------------------------------------------------

create schema t;
grant usage on schema t to public;

-- Passes when cond is true.
create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end
$$;

-- Passes when q fails, with an error matching pattern.
create function t.fails(q text, what text, pattern text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm ~* pattern then
      raise notice 'ok - %', what;
      return;
    end if;
    raise exception 'FAILED: % (wrong error: %)', what, sqlerrm;
  end;
  raise exception 'FAILED: % (it was allowed)', what;
end
$$;
grant execute on all functions in schema t to public;

-- A query's plan, as text (to check what the database will do, not only what it returns).
create function t.plan(q text) returns text language plpgsql as $f$
declare line text; out text := '';
begin
  for line in execute 'explain ' || q loop out := out || line || E'\n'; end loop;
  return out;
end $f$;

-- The people: Sam owns the field; Rosie (editor), Ida (helper) and Jules join; a stranger.
\set sam   '00000000-0000-0000-0000-000000000001'
\set rosie '00000000-0000-0000-0000-000000000002'
\set ida   '00000000-0000-0000-0000-000000000003'
\set jules '00000000-0000-0000-0000-000000000004'
\set x     '00000000-0000-0000-0000-000000000005'
insert into auth.users (id) values (:'sam'), (:'rosie'), (:'ida'), (:'jules'), (:'x');

-- Signed out --------------------------------------------------------------------

set role anon;
select t.fails($$select public.uchi_share('f1')$$, 'signed out: can''t share a field', 'permission denied');
select t.fails($$select * from public.uchi_rows$$, 'signed out: can''t read rows', 'permission denied');
select t.fails($$select public.uchi_invite_preview('x')$$, 'signed out: can''t preview an invite', 'permission denied');

-- Sam shares the field ------------------------------------------------------------

reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select t.ok((select role from public.uchi_share('f1')) = 'owner', 'Sam shares the field and owns it');
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values
  ('f1', 'households', 'f1', '{"place": "De Pijp"}', 1),
  ('f1', 'members', 'm-sam', jsonb_build_object('name', 'Sam', 'sort', 0, 'user_id', :'sam'), 1),
  ('f1', 'members', 'm-rosie', '{"name": "Rosie", "sort": 1}', 1),
  ('f1', 'members', 'm-ida', '{"name": "Ida", "sort": 2}', 1),
  ('f1', 'members', 'm-jules', '{"name": "Jules", "sort": 3}', 1),
  ('f1', 'members', 'm-fleur', '{"name": "Fleur", "sort": 4}', 1),
  ('f1', 'spaces', 's1', '{"name": "Balcony", "type": "balcony", "sort": 0}', 1);
select t.ok((select count(*) from public.uchi_rows) = 7, 'Sam reads the field''s rows');
select t.ok((select household_id from public.uchi_my_field()) = 'f1', 'Sam''s other phone finds the field');
select t.ok(t.plan($$select * from public.uchi_rows$$) like '%InitPlan%' and t.plan($$select * from public.uchi_rows$$) not like '%uchi_role%', 'membership is checked once per query, not per row');

-- Last write wins; rows stay in their field.
update public.uchi_rows set data = '{"name": "The long balcony", "sort": 0}', updated_at = 5 where tbl = 'spaces' and id = 's1';
update public.uchi_rows set data = '{"name": "An older name", "sort": 0}', updated_at = 3 where tbl = 'spaces' and id = 's1';
select t.ok((select data->>'name' from public.uchi_rows where id = 's1') = 'The long balcony', 'an older write doesn''t replace a newer one');
update public.uchi_rows set household_id = 'elsewhere', updated_at = 6 where id = 's1';
select t.ok((select household_id from public.uchi_rows where id = 's1') = 'f1', 'a row can''t be moved to another field');
select t.ok((select updated_by from public.uchi_rows where id = 's1') = :'sam', 'the server records who wrote it');
select t.fails($$update public.uchi_rows set updated_at = (extract(epoch from now()) * 1000)::bigint + 86400000 where id = 's1'$$, 'a write stamped a day ahead (a phone''s clock) is refused', 'uchi_clock_ahead');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'spaces', 'far', '{}', 9000000000000000)$$, 'a row stamped far in the future can''t hold off everyone''s edits', 'uchi_clock_ahead');
update public.uchi_rows set data = '{"name": "The long balcony", "sort": 0}', updated_at = (extract(epoch from now()) * 1000)::bigint + 60000 where id = 's1';
select t.ok((select data->>'name' from public.uchi_rows where id = 's1') = 'The long balcony', 'a clock a minute ahead is fine');

-- A stranger ------------------------------------------------------------------------

reset role; select set_config('request.jwt.claim.sub', :'x', false); set role authenticated;
select t.fails($$select public.uchi_share('f1')$$, 'a stranger can''t take over the field by its id', 'field id in use');
select t.ok((select count(*) from public.uchi_rows) = 0, 'a stranger reads nothing of the field');
select t.ok((select count(*) from public.uchi_members) = 0, 'a stranger doesn''t see who''s in it');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'tasks', 'evil', '{}', 9)$$,
  'a stranger can''t write into the field', 'row-level security');
select t.fails($$select public.uchi_invite('editor', 'm-rosie', 'X')$$, 'a stranger can''t make an invite', 'not allowed');
select t.ok(public.uchi_invite_preview('no-such-code-no-such-code-no-such-code') is null, 'an unknown code shows nothing');
select t.fails($$select * from public.uchi_invites$$, 'nobody reads the invites table', 'permission denied');

-- Invites ---------------------------------------------------------------------------

reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_invite('editor', 'm-rosie', 'Sam') as rosie_code \gset
select public.uchi_invite('helper', 'm-ida', 'Sam') as ida_code \gset
select t.fails($$select public.uchi_invite('editor', 'm-sam', 'Sam')$$, 'no invite for a member someone has joined as', 'no such member');
select t.fails($$select public.uchi_invite('editor', 'm-nobody', 'Sam')$$, 'no invite for a member who isn''t there', 'no such member');
select t.fails($$select public.uchi_invite('owner', 'm-rosie', 'Sam')$$, 'an invite can''t make an owner', 'bad role');

reset role; select set_config('request.jwt.claim.sub', :'rosie', false); set role authenticated;
select t.ok(public.uchi_invite_preview(:'rosie_code')->>'place' = 'De Pijp', 'Rosie sees where the invite is for');
select t.ok((select role from public.uchi_join(:'rosie_code')) = 'editor', 'Rosie joins as an editor');
select t.ok((select data->>'user_id' from public.uchi_rows where tbl = 'members' and id = 'm-rosie') = :'rosie', 'Rosie''s member row is now her account');
select t.ok((select count(*) from public.uchi_rows) = 7, 'Rosie reads the field');
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'spaces', 's2', '{"name": "Windowsill", "sort": 1}', 7);
select t.ok(true, 'an editor adds a space');

reset role; select set_config('request.jwt.claim.sub', :'jules', false); set role authenticated;
select t.fails(format('select * from public.uchi_join(%L)', :'rosie_code'), 'a used invite can''t be used again', 'invite not valid');
select t.ok(public.uchi_invite_preview(:'rosie_code') is null, 'a used invite shows nothing to anyone else');

-- A helper does the day's work, not the planning.
reset role; select set_config('request.jwt.claim.sub', :'ida', false); set role authenticated;
select t.ok((select role from public.uchi_join(:'ida_code')) = 'helper', 'Ida joins as a helper');
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values
  ('f1', 'tasks', 't1', '{"title": "Water the kale"}', 8),
  ('f1', 'harvests', 'h1', '{}', 8),
  ('f1', 'readings', 'r1', '{}', 8),
  ('f1', 'sensor_hours', 'sh1', '{}', 8),
  ('f1', 'list_items', 'li1', '{"sealed": "AAAA"}', 8);
select t.ok(true, 'a helper adds jobs, harvests, readings and the kitchen list');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'list_items', 'li2', '{"name": "Oat milk"}', 9)$$,
  'the kitchen list is never kept readable', 'uchi_rows_list_sealed');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'spaces', 's9', '{}', 9)$$,
  'a helper can''t add a space', 'row-level security');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'sensors', 'sn9', '{}', 9)$$,
  'a helper can''t add a sensor', 'row-level security');
update public.uchi_rows set data = '{"name": "Mine now"}', updated_at = 99 where tbl = 'spaces';
select t.ok((select data->>'name' from public.uchi_rows where id = 's1') = 'The long balcony', 'a helper''s edit to a space changes nothing');
select t.fails($$select public.uchi_invite('helper', 'm-fleur', 'Ida')$$, 'a helper can''t invite', 'not allowed');
select t.fails($$select public.uchi_revoke_invites()$$, 'a helper can''t cancel invites', 'not allowed');
select t.fails(format('select public.uchi_remove_member(%L)', :'rosie'), 'a helper can''t take anyone off', 'not allowed');

-- Taken off: their invites go, and they can't look back in (security review, finding 1 and 2).
reset role; select set_config('request.jwt.claim.sub', :'rosie', false); set role authenticated;
select public.uchi_invite('editor', 'm-jules', 'Rosie') as rosie_sent \gset
reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select t.fails(format('select public.uchi_set_role(%L, ''owner'')', :'rosie'), 'there''s only one way to be owner', 'bad role');
select public.uchi_remove_member(:'rosie');
reset role;
select t.ok(not exists (select 1 from public.uchi_invites where code = :'rosie_sent'), 'taken off: the invites they sent are cancelled');
select set_config('request.jwt.claim.sub', :'rosie', false); set role authenticated;
select t.ok((select count(*) from public.uchi_rows) = 0, 'taken off: they read nothing more');
select t.ok(public.uchi_invite_preview(:'rosie_code') is null, 'taken off: their old invite shows nothing');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('f1', 'tasks', 't9', '{}', 99)$$,
  'taken off: they write nothing more', 'row-level security');
reset role; select set_config('request.jwt.claim.sub', :'jules', false); set role authenticated;
select t.fails(format('select * from public.uchi_join(%L)', :'rosie_sent'), 'an invite from someone taken off doesn''t work', 'invite not valid');

-- Made a helper: their unused invites go.
reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_invite('editor', 'm-jules', 'Sam') as jules_code \gset
reset role; select set_config('request.jwt.claim.sub', :'jules', false); set role authenticated;
select t.ok((select role from public.uchi_join(:'jules_code')) = 'editor', 'Jules joins as an editor');
select public.uchi_invite('helper', 'm-fleur', 'Jules') as jules_sent \gset
reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_set_role(:'jules', 'helper');
reset role;
select t.ok(not exists (select 1 from public.uchi_invites where code = :'jules_sent'), 'made a helper: their unused invites are cancelled');
select t.ok((select role from public.uchi_members where user_id = :'jules') = 'helper', 'Jules is a helper now');

-- The owner cancels every open invite.
select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_invite('helper', 'm-fleur', 'Sam');
select public.uchi_invite('helper', 'm-rosie', 'Sam');
select t.ok(public.uchi_revoke_invites() = 2, 'the owner cancels the open invites');
reset role;
select t.ok(not exists (select 1 from public.uchi_invites where household_id = 'f1' and used_at is null), 'no open invites are left');

-- Leaving ---------------------------------------------------------------------------

-- The owner leaves: whoever joined first looks after the field.
select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_leave();
reset role;
select t.ok((select role from public.uchi_members where user_id = :'ida') = 'owner', 'the owner leaves: the first to join becomes owner');
select t.ok(exists (select 1 from public.uchi_households where id = 'f1'), 'the field stays while anyone is in it');
select set_config('request.jwt.claim.sub', :'ida', false); set role authenticated;
select public.uchi_leave();
reset role; select set_config('request.jwt.claim.sub', :'jules', false); set role authenticated;
select public.uchi_leave();
reset role;
select t.ok(not exists (select 1 from public.uchi_households where id = 'f1'), 'the last one leaves: the field goes');
select t.ok(not exists (select 1 from public.uchi_rows where household_id = 'f1'), 'and every row with it');

-- Deleting an account takes its field (when no one else is in it).
select set_config('request.jwt.claim.sub', :'x', false); set role authenticated;
select public.uchi_share('fx');
select public.uchi_delete_me();
reset role;
select t.ok(not exists (select 1 from auth.users where id = :'x'), 'deleting the account removes it');
select t.ok(not exists (select 1 from public.uchi_households where id = 'fx'), 'and its field');

-- Server-only functions and tables ----------------------------------------------------

select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select t.fails(format('select public.uchi_forget_invites(''f1'', %L)', :'sam'), 'phones can''t call the invite clean-up', 'permission denied');
select t.fails($$select * from public.uchi_push_due(now(), 60)$$, 'phones can''t list who is due a note', 'permission denied');
select t.fails($$select * from public.uchi_push$$, 'phones can''t read the push table', 'permission denied');
select t.fails($$select public.uchi_licence_activate('lic_0123456789abcdef', 'seat_0123456789abcdef')$$, 'phones can''t activate a licence directly', 'permission denied');
select t.fails($$select * from public.uchi_licences$$, 'phones can''t read licences', 'permission denied');
select t.fails($$select * from public.uchi_licence_seats$$, 'phones can''t read seats', 'permission denied');
select t.fails($$select public.uchi_licence_release('lic_0123456789abcdef', 'seat_0123456789abcdef')$$, 'phones can''t free a seat directly', 'permission denied');

-- The daily note -------------------------------------------------------------------------

select t.fails($$select public.uchi_claim_push('https://evil.example/push', 'k', 'a', 8, 0, 'Europe/Amsterdam')$$,
  'a push address must be a browser''s push service', 'uchi_push_host');
select public.uchi_claim_push('https://fcm.googleapis.com/fcm/send/abc', 'k', 'a', 8, 0, 'Europe/Amsterdam');
reset role; set role service_role;
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 08:05+01', 60)) = 1, 'the note is due just after its time, in the phone''s time zone');
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 07:55+01', 60)) = 0, 'not before its time');
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 09:30+01', 60)) = 0, 'not after the catch-up window');
update public.uchi_push set tz = 'Not/A_Zone';
select t.ok((select tz from public.uchi_push) = 'UTC', 'a time zone the server doesn''t know is kept as UTC');
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 08:05+00', 60)) = 1, 'and its note comes at that time in UTC');
update public.uchi_push set tz = 'Europe/Amsterdam';
-- A zone saved earlier that the server no longer knows (tzdata upgrades drop old names): that phone counts as UTC, everyone else's note still comes.
reset role;
alter table public.uchi_push disable trigger uchi_push_tz;
update public.uchi_push set tz = 'Gone/Zone';
alter table public.uchi_push enable trigger uchi_push_tz;
set role service_role;
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 08:05+00', 60)) = 1, 'a zone the server stopped knowing counts as UTC, and the run still works');
reset role;
alter table public.uchi_push disable trigger uchi_push_tz;
update public.uchi_push set tz = 'Europe/Amsterdam';
alter table public.uchi_push enable trigger uchi_push_tz;
set role service_role;
select t.ok((select prosrc from pg_proc where proname = 'uchi_push_due') not like '%pg_timezone_names%', 'finding who''s due doesn''t rebuild the list of time zones');
update public.uchi_push set last_sent_on = '2026-12-09';
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 08:20+01', 60)) = 0, 'once a day');
-- Once a week: only on its local day (2026-12-09 is a Wednesday, dow 3).
update public.uchi_push set last_sent_on = null, weekday = 3;
select t.ok((select count(*) from public.uchi_push_due('2026-12-09 08:05+01', 60)) = 1, 'a weekly note is due on its day');
select t.ok((select count(*) from public.uchi_push_due('2026-12-10 08:05+01', 60)) = 0, 'and not on other days');
update public.uchi_push set weekday = null;
reset role; select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_claim_push('https://fcm.googleapis.com/fcm/send/abc', 'k', 'a', 8, 0, 'Europe/Amsterdam', 4);
reset role; set role service_role;
select t.ok((select weekday from public.uchi_push) = 4, 'a phone can choose its weekday');
reset role; select set_config('request.jwt.claim.sub', :'rosie', false); set role authenticated;
select public.uchi_claim_push('https://fcm.googleapis.com/fcm/send/abc', 'k', 'a', 9, 15, 'UTC');
reset role;
select t.ok((select user_id from public.uchi_push) = :'rosie', 'a browser that signs in as someone else moves to them');
-- Security review 2026-12-17: the address alone isn't enough to take a browser's note.
select set_config('request.jwt.claim.sub', :'x', false); set role authenticated;
select t.fails($$select public.uchi_claim_push('https://fcm.googleapis.com/fcm/send/abc', 'other', 'keys', 7, 0, 'UTC')$$,
  'a stranger with only the push address can''t take the note', 'push address in use');
reset role;
select t.ok((select user_id = :'rosie' and hour = 9 from public.uchi_push), 'the note stays with the browser''s account, as it was');
select set_config('request.jwt.claim.sub', :'sam', false); set role authenticated;
select public.uchi_drop_push('https://fcm.googleapis.com/fcm/send/abc');
reset role;
select t.ok((select count(*) from public.uchi_push) = 1, 'someone else can''t turn off another account''s note');

-- The Offline licence ----------------------------------------------------------------------

set role service_role;
insert into public.uchi_licences (id, seats) values ('lic_0123456789abcdef', 2);
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_aaaaaaaaaaaaaaaa') = 'ok', 'a phone takes a seat');
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_aaaaaaaaaaaaaaaa') = 'ok', 'the same phone again: still ok, no new seat');
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_bbbbbbbbbbbbbbbb') = 'ok', 'a second phone takes the last seat');
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_cccccccccccccccc') = 'full', 'a third phone: full');
select t.ok(public.uchi_licence_release('lic_0123456789abcdef', 'seat_bbbbbbbbbbbbbbbb') = 'freed', 'a phone taken off frees its seat');
select t.ok(public.uchi_licence_release('lic_0123456789abcdef', 'seat_bbbbbbbbbbbbbbbb') = 'none', 'freeing it again: nothing to free');
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_cccccccccccccccc') = 'ok', 'the freed seat goes to another phone');
select t.ok(public.uchi_licence_activate('lic_unknown_000000000', 'seat_aaaaaaaaaaaaaaaa') = 'unknown', 'an unknown licence');
select t.ok(public.uchi_licence_refunded('lic_0123456789abcdef') = false, 'not refunded');
update public.uchi_licences set refunded_at = now() where id = 'lic_0123456789abcdef';
select t.ok(public.uchi_licence_refunded('lic_0123456789abcdef'), 'refunded');
select t.ok(public.uchi_licence_activate('lic_0123456789abcdef', 'seat_aaaaaaaaaaaaaaaa') = 'refunded', 'a refunded licence takes no phones');
reset role;

-- The photo check's limit is gone (we run no AI): nothing of it is left -----------------

select t.ok(to_regclass('public.uchi_rate') is null, 'the shared limit table is gone');
select t.ok(to_regprocedure('public.uchi_rate_hit(text, text, integer, integer)') is null, 'and its function');

-- Keeping the field small: sensor hours past 90 days go, nothing else does -------------
-- The clean-up's search can use the sensor-hour index (sequential scans off, so a tiny table still shows it).
set enable_seqscan = off;
select t.ok(t.plan($$delete from public.uchi_rows where tbl = 'sensor_hours' and data ->> 'hour' < '2026-01-01T00'$$) like '%uchi_rows_sensor_hour%', 'old sensor hours are found by index');
reset enable_seqscan;

reset role;
insert into public.uchi_households (id) values ('fc');
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values
  ('fc', 'sensor_hours', 'old', jsonb_build_object('hour', to_char(now() - interval '200 days', 'YYYY-MM-DD"T"HH24')), 1),
  ('fc', 'sensor_hours', 'new', jsonb_build_object('hour', to_char(now() - interval '2 days', 'YYYY-MM-DD"T"HH24')), 1),
  ('fc', 'readings', 'old-night', jsonb_build_object('on', to_char(now() - interval '200 days', 'YYYY-MM-DD'), 'hour', '2000-01-01T00'), 1);
set role authenticated;
select t.fails($$select public.uchi_compact()$$, 'phones can''t run the clean-up', 'permission denied');
reset role; set role service_role;
select t.ok(public.uchi_compact() >= 1, 'the clean-up runs');
reset role;
select t.ok(not exists (select 1 from public.uchi_rows where household_id = 'fc' and id = 'old'), 'an hour past 90 days goes');
select t.ok(exists (select 1 from public.uchi_rows where household_id = 'fc' and id = 'new'), 'a recent hour stays');
select t.ok(exists (select 1 from public.uchi_rows where household_id = 'fc' and id = 'old-night'), 'readings stay, however old');

-- A sensor's home hub address never stays on the server, whichever build sent it (security review 2026-12-17).
reset role;
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values
  ('fc', 'sensors', 'sn-hub', '{"hub": "https://abc123.ui.nabu.casa", "spot": "by the tomatoes"}', 1);
update public.uchi_rows set data = data || '{"hub": "https://abc123.ui.nabu.casa"}', updated_at = 2 where household_id = 'fc' and id = 'sn-hub';
select t.ok((select not (data ? 'hub') and data->>'spot' = 'by the tomatoes' from public.uchi_rows where household_id = 'fc' and id = 'sn-hub'), 'a sensor row keeps everything but its hub address');
select t.ok((select tgenabled <> 'D' from pg_trigger where tgname = 'uchi_rows_guard'), 'the row guard is on after the clean-up');

-- A shared field has a size limit (security review 2026-12-17).
reset role;
insert into public.uchi_households (id) values ('fz');
select t.ok((select max_rows = 250000 from public.uchi_field_limits), 'the limit is set');
update public.uchi_field_limits set max_rows = 3, max_bytes = 1000;
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('fz', 'tasks', 'z1', '{"title": "Sow peas"}', 1), ('fz', 'tasks', 'z2', '{}', 1), ('fz', 'tasks', 'z3', '{}', 1);
select t.ok((select rows = 3 from public.uchi_field_size where household_id = 'fz'), 'each row is counted');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('fz', 'tasks', 'z4', '{}', 1)$$,
  'a row past the limit is refused', 'uchi_field_full');
select t.fails($$update public.uchi_rows set data = jsonb_build_object('title', repeat('x', 2000)), updated_at = 2 where household_id = 'fz' and id = 'z1'$$,
  'growing past the bytes limit is refused', 'uchi_field_full');
update public.uchi_rows set data = '{}', updated_at = 3 where household_id = 'fz' and id = 'z1';
select t.ok((select rows = 3 and bytes = 6 from public.uchi_field_size where household_id = 'fz'), 'an edit that shrinks a row still goes, and is counted');
delete from public.uchi_rows where household_id = 'fz' and id = 'z3';
select t.ok((select rows = 2 from public.uchi_field_size where household_id = 'fz'), 'a row cleaned up frees its room');
delete from public.uchi_households where id = 'fz';
select t.ok(not exists (select 1 from public.uchi_field_size where household_id = 'fz'), 'a field deleted takes its count with it');
-- Joining a full field still works (only the join's stamp passes); what the new member adds waits.
\set o2 '00000000-0000-0000-0000-000000000011'
\set j2 '00000000-0000-0000-0000-000000000012'
insert into auth.users (id) values (:'o2'), (:'j2');
update public.uchi_field_limits set max_rows = 250000, max_bytes = 200 * 1024 * 1024;
select set_config('request.jwt.claim.sub', :'o2', false); set role authenticated;
select public.uchi_share('fj');
insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values
  ('fj', 'members', 'm-o2', jsonb_build_object('name', 'Sam', 'user_id', :'o2'), 1),
  ('fj', 'members', 'm-j2', '{"name": "Ida"}', 1);
select public.uchi_invite('helper', 'm-j2', 'Sam') as fj_code \gset
reset role;
update public.uchi_field_limits set max_rows = 2, max_bytes = (select bytes from public.uchi_field_size where household_id = 'fj');
select set_config('request.jwt.claim.sub', :'j2', false); set role authenticated;
select t.ok((select role from public.uchi_join(:'fj_code')) = 'helper', 'someone can still join a full field');
select t.ok(current_setting('uchi.size_exempt', true) is distinct from 'on', 'the join''s pass ends with the join');
select t.fails($$insert into public.uchi_rows (household_id, tbl, id, data, updated_at) values ('fj', 'tasks', 'jt', '{}', 1)$$,
  'what they add to a full field is refused', 'uchi_field_full');
reset role;
update public.uchi_field_limits set max_rows = 250000, max_bytes = 200 * 1024 * 1024;
set role authenticated;
select t.fails($$select * from public.uchi_field_size$$, 'phones can''t read the counts', 'permission denied');
select t.fails($$update public.uchi_field_limits set max_rows = 999999999$$, 'phones can''t change the limit', 'permission denied');
reset role;

-- The ledger of migrations is the database owner's alone.
set role authenticated;
select t.fails($$select * from public.uchi_migrations$$, 'phones can''t read which migrations ran', 'permission denied');
select t.fails($$select public.uchi_migration_once('29991231000000')$$, 'phones can''t record a migration', 'permission denied');
reset role;
set role anon;
select t.fails($$select * from public.uchi_migrations$$, 'signed out: can''t read which migrations ran', 'permission denied');
reset role;
set role service_role;
select t.fails($$delete from public.uchi_migrations$$, 'the server''s secret key can''t change which migrations ran', 'permission denied');
select t.fails($$select public.uchi_migration_once('29991231000000')$$, 'nor record one', 'permission denied');
reset role;

\echo 'database rules: all passed'
