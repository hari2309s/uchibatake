-- Uchibatake: reading a field checks membership once per query, not once per row.
--
-- The read policies called uchi_role(household_id) for every row a query looked at. An account is
-- in at most one field (uchi_members.user_id is unique), so the policies now compare with that
-- field (uchi_my_field(), the same lookup the app uses), worked out once (the sub-select becomes
-- an InitPlan) and then matched by index.

drop policy if exists "members see their field" on public.uchi_households;
create policy "members see their field" on public.uchi_households
  for select to authenticated using (id = (select household_id from public.uchi_my_field()));

drop policy if exists "members see each other" on public.uchi_members;
create policy "members see each other" on public.uchi_members
  for select to authenticated using (household_id = (select household_id from public.uchi_my_field()));

drop policy if exists "members read rows" on public.uchi_rows;
create policy "members read rows" on public.uchi_rows
  for select to authenticated using (household_id = (select household_id from public.uchi_my_field()));
