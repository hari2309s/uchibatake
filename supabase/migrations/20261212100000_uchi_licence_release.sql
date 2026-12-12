-- Uchibatake: freeing an Offline licence's seat (ADR-0004's companion: seats were only ever
-- taken, so a phone that lost its storage, or was given away, kept its seat for good).
--
-- - "Take it off this phone", with a connection: the app sends the licence key and this
--   phone's seat (the same hash it activated with) to /api/licence/release, which frees it.
--   Knowing a seat means being that phone: it's a hash of the phone's own random id.
-- - For phones that can't ask any more (lost, reset): the seller frees seats with
--   `pnpm licence:seats` (service key).
-- Phones never call this directly.

create or replace function public.uchi_licence_release(p_licence text, p_seat text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.uchi_licence_seats where licence_id = p_licence and seat = p_seat;
  return case when found then 'freed' else 'none' end;
end;
$$;

revoke all on function public.uchi_licence_release(text, text) from public, anon, authenticated;
grant execute on function public.uchi_licence_release(text, text) to service_role;
