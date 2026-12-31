-- An invitation by email makes an account, which is the admin's to do. From session 19 everyone owns series, so owning
-- the series is no longer enough.
alter policy "invite to own series" on public.series_members
  with check (owner_id = (select auth.uid()) and public.owns_series(series_id) and public.is_app_owner());
