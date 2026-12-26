-- A tab left open while someone watched on elsewhere must not overwrite the newer place, even when it plays on later.

-- Which browser tab saved this place. Chosen by the tab itself, and only ever compared.
alter table public.progress add column tab uuid;

drop function public.save_progress(uuid, numeric, timestamptz, boolean);

-- p_complete: true finishes the episode, false clears that, and leaving it out changes nothing.
-- p_tab: the tab that saves. p_known: the recorded_at of the newest place it has heard of.
-- Gives nothing back, or the newer place when another tab or device has gone on since. Then the position isn't saved.
-- Without p_tab only the time decides.
create function public.save_progress(
  p_episode_id uuid, p_position numeric, p_recorded_at timestamptz, p_complete boolean default null,
  p_tab uuid default null, p_known timestamptz default null
) returns table (position_seconds numeric, recorded_at timestamptz, finished boolean)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  v_duration numeric;
begin
  if p_position is null or p_recorded_at is null then
    raise exception 'A position and a time are needed' using errcode = 'invalid_parameter_value';
  end if;
  -- A device with a wrong clock would otherwise block every later save.
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'This was recorded in the future' using errcode = 'invalid_parameter_value';
  end if;
  select e.duration_seconds into v_duration from public.episodes e where e.id = p_episode_id;
  if v_duration is null then
    raise exception 'No such episode' using errcode = 'insufficient_privilege';
  end if;

  insert into public.progress as p (episode_id, position_seconds, recorded_at, completed_at, tab)
  values (
    p_episode_id, least(greatest(p_position, 0), v_duration), p_recorded_at,
    case when p_complete then p_recorded_at end, p_tab
  )
  on conflict (episode_id, owner_id) do update set
    position_seconds = excluded.position_seconds,
    recorded_at = excluded.recorded_at,
    tab = excluded.tab,
    completed_at = case
      when p_complete is false then null
      else coalesce(p.completed_at, excluded.completed_at)
    end
  where p.recorded_at <= excluded.recorded_at
    and (p_tab is null or p.tab = p_tab or p.recorded_at <= p_known);
  if found or p_tab is null then
    return;
  end if;

  -- Finishing is about the episode, not about a place in it, so it counts from an old place too.
  update public.progress p set completed_at = case when p_complete then coalesce(p.completed_at, p_recorded_at) end
  where p.episode_id = p_episode_id and p.owner_id = (select auth.uid())
    and p_complete is not null and p.recorded_at <= p_recorded_at;

  return query
    select p.position_seconds, p.recorded_at, p.completed_at is not null from public.progress p
    where p.episode_id = p_episode_id and p.owner_id = (select auth.uid())
      and p.tab is distinct from p_tab and (p_known is null or p.recorded_at > p_known);
end
$$;
grant execute on function public.save_progress to authenticated;
