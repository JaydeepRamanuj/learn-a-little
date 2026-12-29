-- The laptop script has the secret key and no signed-in person. It puts an episode that failed the first time in its
-- place when it is added later.
create or replace function public.reorder_episodes(p_series_id uuid, p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_episodes uuid[];
begin
  -- This runs with the caller's rights, so nobody signed in can be service_role here.
  if current_user <> 'service_role' and not public.owns_series(p_series_id) then
    raise exception 'No such series' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(array_agg(e.id order by e.id), '{}') into v_episodes
  from public.episodes e where e.series_id = p_series_id;
  if v_episodes is distinct from (select coalesce(array_agg(i order by i), '{}') from unnest(p_ids) i) then
    raise exception 'The new order must hold every episode exactly once' using errcode = 'invalid_parameter_value';
  end if;
  update public.episodes e set position = n.number - 1
  from unnest(p_ids) with ordinality as n (id, number) where e.id = n.id;
end
$$;
grant execute on function public.reorder_episodes to service_role;
