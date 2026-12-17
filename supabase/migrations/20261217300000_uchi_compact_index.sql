-- Uchibatake: the nightly clean-up (uchi_compact) finds old sensor hours by index, not by
-- reading every row of every field. Only sensor hours are in it, by their hour.
-- Built concurrently, so phones keep syncing while it builds. That can't run inside a
-- transaction: run this file on its own.

create index concurrently if not exists uchi_rows_sensor_hour on public.uchi_rows ((data ->> 'hour')) where tbl = 'sensor_hours';
