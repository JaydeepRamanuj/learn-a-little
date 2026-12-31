-- Before deleting, the owner is told when someone else keeps something in the series. An unclear moment counts as much
-- as a note: it goes with the series too.
create or replace function public.others_keep_notes(p_series_id uuid, p_episode_id uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and public.owns_series(p_series_id) and (
    exists (
      select 1 from public.notes n join public.episodes e on e.id = n.episode_id
      where e.series_id = p_series_id and (p_episode_id is null or e.id = p_episode_id)
        and n.owner_id <> (select auth.uid())
    )
    or exists (
      select 1 from public.marks k join public.episodes e on e.id = k.episode_id
      where e.series_id = p_series_id and (p_episode_id is null or e.id = p_episode_id)
        and k.owner_id <> (select auth.uid())
    )
  )
$$;
revoke execute on function public.others_keep_notes from public, anon;
grant execute on function public.others_keep_notes to authenticated;
