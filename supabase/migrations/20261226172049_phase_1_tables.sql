-- Phase 1: series, episodes, progress, settings and the bookkeeping for stored files.
-- What each table is for: docs/specs/02-phase-1-watch.md. The access rules: docs/specs/01-architecture.md.

-- Nothing made from here on can be reached through the API until it is granted, whatever the project's setting is.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;


-- Tables ---------------------------------------------------------------------------------------------------------

create table public.series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (btrim(title) <> '' and char_length(title) <= 300),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 200),
  description text not null default '' check (char_length(description) <= 5000),
  cover_storage_id text unique,
  position integer not null default 0,
  unique (owner_id, slug),
  unique (owner_id, position) deferrable initially immediate
);

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  series_id uuid not null references public.series (id) on delete cascade,
  title text not null check (btrim(title) <> '' and char_length(title) <= 300),
  kind text not null check (kind in ('video', 'audio')),
  position integer not null default 0,
  duration_seconds numeric(10, 3) not null default 0 check (duration_seconds >= 0),
  poster_storage_id text unique,
  unique (series_id, position) deferrable initially immediate
);
comment on column public.episodes.duration_seconds is 'The sum of its parts, kept by a trigger on episode_parts.';

create table public.episode_parts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  part_index integer not null check (part_index >= 0),
  storage_id text not null unique check (storage_id <> ''),
  start_seconds numeric(10, 3) not null default 0 check (start_seconds >= 0),
  duration_seconds numeric(10, 3) not null check (duration_seconds > 0),
  bytes bigint not null check (bytes > 0),
  unique (episode_id, part_index)
);
comment on column public.episode_parts.start_seconds is 'Worked out by a trigger. Whatever the caller sends is ignored.';

create table public.episode_origins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null unique references public.episodes (id) on delete cascade,
  google_account text check (char_length(google_account) <= 320),
  notebook_url text check (notebook_url ~* '^https?://' and char_length(notebook_url) <= 2000),
  prompt text check (char_length(prompt) <= 50000),
  generated_at date
);

create table public.progress (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  position_seconds numeric(10, 3) not null check (position_seconds >= 0),
  completed_at timestamptz,
  recorded_at timestamptz not null,
  unique (episode_id, owner_id)
);

create table public.watch_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  day date not null,
  seconds_watched numeric(10, 3) not null check (seconds_watched between 0 and 86400),
  unique (episode_id, owner_id, day)
);

create table public.user_settings (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  is_owner boolean not null default false,
  timezone text check (char_length(timezone) between 1 and 64),
  playback_speed numeric(3, 2) not null default 1 check (playback_speed in (0.75, 1, 1.25, 1.5, 1.75, 2)),
  pause_while_typing boolean not null default true,
  weekly_goal_minutes integer not null default 90 check (weekly_goal_minutes between 0 and 10080)
);
comment on column public.user_settings.is_owner is 'Set only by pnpm owner:create. No grant lets anyone change it through the API.';
comment on column public.user_settings.timezone is 'Empty until the browser has told us.';

-- Files to delete once not_before has passed: uploads nobody saved, and files whose row is gone.
create table public.storage_deletions (
  id uuid primary key default gen_random_uuid(),
  -- Not a reference: the files must still be deleted after the person's account is gone.
  owner_id uuid not null,
  created_at timestamptz not null default now(),
  storage_id text not null unique check (storage_id <> ''),
  not_before timestamptz not null,
  attempts integer not null default 0,
  last_error text
);

create table public.storage_usage (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null,
  fetched_at timestamptz not null
);

-- The unique rules above already index series.owner_id, episodes.series_id and every episode_id.
create index on public.episodes (owner_id);
create index on public.episode_parts (owner_id);
create index on public.episode_origins (owner_id);
create index on public.progress (owner_id, recorded_at desc);
create index on public.watch_log (owner_id, day);
create index on public.storage_deletions (not_before);
create index on public.storage_deletions (owner_id);


-- Who may see and change what ------------------------------------------------------------------------------------
-- These run with the definer's rights so that a policy on one table can ask about another without a loop.

create function public.owns_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.series s where s.id = owns_series.series_id and s.owner_id = (select auth.uid())
  )
$$;

-- The same as owning it, until phase 5 lets invited people in.
create function public.can_view_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.owns_series(can_view_series.series_id)
$$;

create function public.owns_episode(episode_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.episodes e where e.id = owns_episode.episode_id and public.owns_series(e.series_id)
  )
$$;

create function public.can_view_episode(episode_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.episodes e where e.id = can_view_episode.episode_id and public.can_view_series(e.series_id)
  )
$$;

grant execute on function
  public.owns_series, public.can_view_series, public.owns_episode, public.can_view_episode
to authenticated, service_role;

alter table public.series enable row level security;
alter table public.episodes enable row level security;
alter table public.episode_parts enable row level security;
alter table public.episode_origins enable row level security;
alter table public.progress enable row level security;
alter table public.watch_log enable row level security;
alter table public.user_settings enable row level security;
alter table public.storage_deletions enable row level security;
alter table public.storage_usage enable row level security;

grant select, insert, update, delete on all tables in schema public to service_role;

-- series. The owner is also checked directly: a row that is just being inserted isn't visible to can_view_series yet,
-- and "insert and give me the row" would fail.
grant select, insert, delete on public.series to authenticated;
grant update (title, slug, description, cover_storage_id, position) on public.series to authenticated;
create policy "see series" on public.series for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_view_series(id));
create policy "add own series" on public.series for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own series" on public.series for update to authenticated
  using (public.owns_series(id)) with check (owner_id = (select auth.uid()));
create policy "delete own series" on public.series for delete to authenticated
  using (public.owns_series(id));

-- episodes. duration_seconds can't be written: it comes from the parts.
grant select, delete on public.episodes to authenticated;
grant insert (id, owner_id, series_id, title, kind, position, poster_storage_id) on public.episodes to authenticated;
grant update (title, position, poster_storage_id) on public.episodes to authenticated;
create policy "see episodes" on public.episodes for select to authenticated
  using (public.can_view_series(series_id));
create policy "add episodes to own series" on public.episodes for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_series(series_id));
create policy "change own episodes" on public.episodes for update to authenticated
  using (public.owns_series(series_id))
  with check (owner_id = (select auth.uid()) and public.owns_series(series_id));
create policy "delete own episodes" on public.episodes for delete to authenticated
  using (public.owns_series(series_id));

-- episode_parts. Added with their episode and deleted with it, never changed.
grant select, insert on public.episode_parts to authenticated;
create policy "see parts" on public.episode_parts for select to authenticated
  using (public.can_view_episode(episode_id));
create policy "add parts to own episodes" on public.episode_parts for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_episode(episode_id));

-- episode_origins. The owner only, now and in phase 5.
grant select, insert, update, delete on public.episode_origins to authenticated;
create policy "see own origins" on public.episode_origins for select to authenticated
  using (public.owns_episode(episode_id));
create policy "add origins to own episodes" on public.episode_origins for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_episode(episode_id));
create policy "change own origins" on public.episode_origins for update to authenticated
  using (public.owns_episode(episode_id))
  with check (owner_id = (select auth.uid()) and public.owns_episode(episode_id));
create policy "delete own origins" on public.episode_origins for delete to authenticated
  using (public.owns_episode(episode_id));

-- progress and watch_log belong to the person watching, not to the owner of the series.
grant select, insert, update, delete on public.progress to authenticated;
create policy "see own progress" on public.progress for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own progress" on public.progress for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "change own progress" on public.progress for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "delete own progress" on public.progress for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.watch_log to authenticated;
create policy "see own watch time" on public.watch_log for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own watch time" on public.watch_log for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "change own watch time" on public.watch_log for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "delete own watch time" on public.watch_log for delete to authenticated
  using (owner_id = (select auth.uid()));

-- user_settings. is_owner is left out of what can be written.
grant select on public.user_settings to authenticated;
grant insert (owner_id, timezone, playback_speed, pause_while_typing, weekly_goal_minutes) on public.user_settings to authenticated;
grant update (timezone, playback_speed, pause_while_typing, weekly_goal_minutes) on public.user_settings to authenticated;
create policy "see own settings" on public.user_settings for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own settings" on public.user_settings for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own settings" on public.user_settings for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- storage_usage. A cache of what the storage provider last said.
grant select, insert, update on public.storage_usage to authenticated;
create policy "see own usage" on public.storage_usage for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own usage" on public.storage_usage for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own usage" on public.storage_usage for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- storage_deletions has no grant and no policy for signed-in people. Only the server and the triggers below use it.


-- Stored files ---------------------------------------------------------------------------------------------------
-- Both triggers take the name of the column that holds the storage id.

-- File ids are visible in playback addresses. Without this, someone could attach a file that isn't theirs to a row of
-- their own, and deleting that row would delete the file.
create function public.claim_stored_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new text := to_jsonb(new) ->> tg_argv[0];
  v_old text := case when tg_op = 'UPDATE' then to_jsonb(old) ->> tg_argv[0] end;
begin
  if v_new is not distinct from v_old then
    return new;
  end if;
  if v_new is not null then
    -- A row that is already due may be on its way to being deleted, so it can't be claimed any more.
    delete from public.storage_deletions d
    where d.storage_id = v_new and d.owner_id = new.owner_id and d.not_before > now();
    if not found then
      raise exception 'This file has no pending upload to claim' using errcode = 'check_violation';
    end if;
  end if;
  if v_old is not null then
    insert into public.storage_deletions (storage_id, owner_id, not_before) values (v_old, old.owner_id, now())
    on conflict (storage_id) do update set not_before = excluded.not_before;
  end if;
  return new;
end
$$;

create function public.queue_stored_file_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old text := to_jsonb(old) ->> tg_argv[0];
begin
  if v_old is not null then
    insert into public.storage_deletions (storage_id, owner_id, not_before) values (v_old, old.owner_id, now())
    on conflict (storage_id) do update set not_before = excluded.not_before;
  end if;
  return null;
end
$$;

create trigger claim_cover before insert or update on public.series
  for each row execute function public.claim_stored_file('cover_storage_id');
create trigger queue_cover_deletion after delete on public.series
  for each row execute function public.queue_stored_file_deletion('cover_storage_id');
create trigger claim_poster before insert or update on public.episodes
  for each row execute function public.claim_stored_file('poster_storage_id');
create trigger queue_poster_deletion after delete on public.episodes
  for each row execute function public.queue_stored_file_deletion('poster_storage_id');
create trigger claim_part before insert or update on public.episode_parts
  for each row execute function public.claim_stored_file('storage_id');
create trigger queue_part_deletion after delete on public.episode_parts
  for each row execute function public.queue_stored_file_deletion('storage_id');


-- Order and time -------------------------------------------------------------------------------------------------

-- A new series or episode goes last. The lock makes two added at the same time wait for each other.
create function public.place_series_last() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('series of ' || new.owner_id, 0));
  select coalesce(max(s.position) + 1, 0) into new.position from public.series s where s.owner_id = new.owner_id;
  return new;
end
$$;
create trigger place_last before insert on public.series
  for each row execute function public.place_series_last();

create function public.place_episode_last() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('episodes of ' || new.series_id, 0));
  select coalesce(max(e.position) + 1, 0) into new.position from public.episodes e where e.series_id = new.series_id;
  return new;
end
$$;
create trigger place_last before insert on public.episodes
  for each row execute function public.place_episode_last();

-- A part starts where the ones before it end. This also refuses gaps in the numbering.
create function public.place_part() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  select count(*), coalesce(sum(p.duration_seconds), 0) into v_count, new.start_seconds
  from public.episode_parts p where p.episode_id = new.episode_id;
  if new.part_index is distinct from v_count then
    raise exception 'The next part must have number %', v_count using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger place_part before insert on public.episode_parts
  for each row execute function public.place_part();

create function public.add_part_to_duration() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.episodes e set duration_seconds = new.start_seconds + new.duration_seconds where e.id = new.episode_id;
  return null;
end
$$;
create trigger add_to_duration after insert on public.episode_parts
  for each row execute function public.add_part_to_duration();


-- Functions the app calls ----------------------------------------------------------------------------------------
-- All of them run with the caller's rights, so the policies above still apply.

-- p_parts: [{"storage_id": "…", "duration_seconds": 600.04, "bytes": 1000}, …] in playing order.
create function public.create_episode(
  p_series_id uuid, p_title text, p_kind text, p_parts jsonb, p_poster text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_owner uuid;
  v_episode uuid;
  v_part record;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) = 0 then
    raise exception 'An episode needs at least one part' using errcode = 'invalid_parameter_value';
  end if;
  -- Taken from the series, because scripts call this with the secret key and have no signed-in person.
  select s.owner_id into v_owner from public.series s where s.id = p_series_id;
  if v_owner is null then
    raise exception 'No such series' using errcode = 'insufficient_privilege';
  end if;

  insert into public.episodes (owner_id, series_id, title, kind, poster_storage_id)
  values (v_owner, p_series_id, btrim(p_title), p_kind, p_poster)
  returning id into v_episode;

  for v_part in
    select e.part, e.number from jsonb_array_elements(p_parts) with ordinality as e (part, number) order by e.number
  loop
    insert into public.episode_parts (owner_id, episode_id, part_index, storage_id, duration_seconds, bytes)
    values (
      v_owner, v_episode, v_part.number - 1, v_part.part ->> 'storage_id',
      (v_part.part ->> 'duration_seconds')::numeric, (v_part.part ->> 'bytes')::bigint
    );
  end loop;
  return v_episode;
end
$$;

create function public.reorder_series(p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_owned uuid[];
begin
  select coalesce(array_agg(s.id order by s.id), '{}') into v_owned
  from public.series s where s.owner_id = (select auth.uid());
  -- Sorted and compared whole: this catches a missing, an extra, a repeated and an empty id at once.
  if v_owned is distinct from (select coalesce(array_agg(i order by i), '{}') from unnest(p_ids) i) then
    raise exception 'The new order must hold every series exactly once' using errcode = 'invalid_parameter_value';
  end if;
  update public.series s set position = n.number - 1
  from unnest(p_ids) with ordinality as n (id, number) where s.id = n.id;
end
$$;

create function public.reorder_episodes(p_series_id uuid, p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_episodes uuid[];
begin
  if not public.owns_series(p_series_id) then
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

-- p_complete: true finishes the episode, false clears that, and leaving it out changes nothing.
create function public.save_progress(
  p_episode_id uuid, p_position numeric, p_recorded_at timestamptz, p_complete boolean default null
) returns void
language plpgsql set search_path = '' as $$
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

  insert into public.progress as p (episode_id, position_seconds, recorded_at, completed_at)
  values (
    p_episode_id, least(greatest(p_position, 0), v_duration), p_recorded_at,
    case when p_complete then p_recorded_at end
  )
  on conflict (episode_id, owner_id) do update set
    position_seconds = excluded.position_seconds,
    recorded_at = excluded.recorded_at,
    completed_at = case
      when p_complete is false then null
      else coalesce(p.completed_at, excluded.completed_at)
    end
  where p.recorded_at <= excluded.recorded_at;
end
$$;

create function public.log_watch(p_episode_id uuid, p_day date, p_seconds numeric) returns void
language plpgsql set search_path = '' as $$
begin
  if p_seconds is null or not p_seconds between 0 and 86400 then
    raise exception 'Watch time must be between nothing and a day' using errcode = 'invalid_parameter_value';
  end if;
  -- The day is the person's own, which can be ahead of the server's.
  if p_day is null or p_day > (now() at time zone 'UTC')::date + 1 then
    raise exception 'This day has not come yet' using errcode = 'invalid_parameter_value';
  end if;
  if not public.can_view_episode(p_episode_id) then
    raise exception 'No such episode' using errcode = 'insufficient_privilege';
  end if;
  insert into public.watch_log as w (episode_id, day, seconds_watched)
  values (p_episode_id, p_day, p_seconds)
  on conflict (episode_id, owner_id, day) do update
    set seconds_watched = least(w.seconds_watched + excluded.seconds_watched, 86400);
end
$$;

grant execute on function public.create_episode to authenticated, service_role;
grant execute on function
  public.reorder_series, public.reorder_episodes, public.save_progress, public.log_watch
to authenticated;
