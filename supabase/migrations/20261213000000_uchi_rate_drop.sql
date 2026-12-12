-- Uchibatake: the plant photo check now runs only with the family's own AI key, from the phone
-- straight to the provider. Our server runs no AI, so the limit that guarded our free quota
-- (20261212300000_uchi_rate.sql) has nothing to guard. Its counters are dropped with it.

drop function if exists public.uchi_rate_hit(text, text, integer, integer);
drop table if exists public.uchi_rate;
