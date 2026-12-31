-- Every active person has a library of their own: series, and with them episodes, materials and files; tags; and
-- letting Claude in. What runs the app stays the admin's: how full the storage is, invite codes, invitations by email.
-- Being active is already asked by the restrictive policy "only while active" on each of these tables.

alter policy "add own series" on public.series
  with check (owner_id = (select auth.uid()));
alter policy "add own tags" on public.tags
  with check (owner_id = (select auth.uid()));
alter policy "make own tokens" on public.mcp_tokens
  with check (owner_id = (select auth.uid()));

-- An address names one series, whoever it belongs to, so that links and `pnpm ingest` can't mean two.
alter table public.series drop constraint series_owner_id_slug_key;
alter table public.series add constraint series_slug_key unique (slug);
-- Looking up a person's series by owner still uses the unique index on (owner_id, position).
