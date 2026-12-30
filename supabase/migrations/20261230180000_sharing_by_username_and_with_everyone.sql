-- A series can be shared with a person by username, or with everyone who has an account, and found in Discover. Being
-- allowed to watch a public series puts it nowhere: the library and search hold what is one's own, what was shared
-- with one by name, and what one added. Sharing stays view-only.

-- Who may watch -------------------------------------------------------------------------------------------------

alter table public.series
  add column visibility text not null default 'private' check (visibility in ('private', 'public')),
  add column public_since timestamptz;
comment on column public.series.visibility is 'public: everyone with an account may watch it. Only its owner changes it.';
comment on column public.series.public_since is 'When it was last made public, for the order of Discover. Kept by a trigger.';
grant update (visibility) on public.series to authenticated;
create index series_public on public.series (public_since desc) where visibility = 'public';

create function public.note_public_since() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.visibility = 'public' and old.visibility is distinct from 'public' then
    new.public_since := now();
  end if;
  return new;
end
$$;
revoke execute on function public.note_public_since from public, anon, authenticated;
create trigger note_public_since before update of visibility on public.series
  for each row execute function public.note_public_since();

-- Everything that belongs to a series goes through this. Made private again, those who weren't shared with by name
-- lose access at once; what they kept stays, out of reach, and returns if it is public again.
create or replace function public.can_view_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (
    public.owns_series(can_view_series.series_id)
    or exists (
      select 1 from public.series_members m
      where m.series_id = can_view_series.series_id and m.user_id = (select auth.uid())
        and m.accepted_at is not null and m.removed_at is null
    )
    or exists (select 1 from public.series s where s.id = can_view_series.series_id and s.visibility = 'public')
  )
$$;


-- Adding someone else's series to one's library -----------------------------------------------------------------

create table public.series_saves (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  series_id uuid not null references public.series (id) on delete cascade,
  unique (owner_id, series_id)
);
comment on table public.series_saves is 'A series of someone else''s that this person added to their library. Kept while it is private.';
create index on public.series_saves (series_id);

alter table public.series_saves enable row level security;
grant select, insert, delete on public.series_saves to service_role;
grant select, delete on public.series_saves to authenticated;
grant insert (owner_id, series_id) on public.series_saves to authenticated;
create policy "see own saves" on public.series_saves for select to authenticated
  using (owner_id = (select auth.uid()));
-- Only a series one may watch and doesn't own.
create policy "save what one may watch" on public.series_saves for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and public.can_view_series(series_id) and not public.owns_series(series_id)
  );
create policy "delete own saves" on public.series_saves for delete to authenticated
  using (owner_id = (select auth.uid()));
create policy "only while active" on public.series_saves as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

-- One's own, shared with one by name, or added and still there to watch.
create function public.in_my_library(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (
    public.owns_series(in_my_library.series_id)
    or exists (
      select 1 from public.series_members m
      where m.series_id = in_my_library.series_id and m.user_id = (select auth.uid())
        and m.accepted_at is not null and m.removed_at is null
    )
    or exists (
      select 1 from public.series_saves v join public.series s on s.id = v.series_id
      where v.series_id = in_my_library.series_id and v.owner_id = (select auth.uid()) and s.visibility = 'public'
    )
  )
$$;
revoke execute on function public.in_my_library from public, anon;
grant execute on function public.in_my_library to authenticated, service_role;

-- The library: one's own first, in their order, then the others by title. Runs with the caller's rights, so episodes
-- can be read along with it.
create function public.my_library() returns setof public.series
language sql stable set search_path = '' as $$
  select s.* from public.series s
  where public.in_my_library(s.id)
  order by s.owner_id = (select auth.uid()) desc,
    case when s.owner_id = (select auth.uid()) then s.position end,
    lower(s.title), s.id
$$;
revoke execute on function public.my_library from public, anon;
grant execute on function public.my_library to authenticated;


-- Discover -------------------------------------------------------------------------------------------------------

-- Public series of others, the most recently shared first, 25 from p_offset so that the app knows there are more
-- after 24. Every word must be in the title or the sharer's username. Runs with the caller's rights.
create function public.discover_series(p_query text, p_offset int) returns table (
  id uuid, slug text, title text, username text, episode_count int, total_seconds numeric, public_since timestamptz
)
language sql stable set search_path = '' as $$
  select s.id, s.slug, s.title, p.username,
    (select count(*)::int from public.episodes e where e.series_id = s.id),
    (select coalesce(sum(e.duration_seconds), 0) from public.episodes e where e.series_id = s.id),
    s.public_since
  from public.series s
  join public.profiles p on p.owner_id = s.owner_id
  where s.visibility = 'public' and s.owner_id <> (select auth.uid())
    and not exists (
      select 1 from regexp_split_to_table(lower(btrim(left(coalesce(p_query, ''), 200))), '\s+') w
      where w <> '' and strpos(lower(s.title), w) = 0 and strpos(p.username, w) = 0
    )
  order by s.public_since desc nulls last, s.id
  limit 25 offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke execute on function public.discover_series from public, anon;
grant execute on function public.discover_series to authenticated;


-- Sharing with a person by username -----------------------------------------------------------------------------

-- A row has an address (an invitation by link, the admin's) or a person (by username). No address is stored for
-- someone shared with by username, and their row has no link.
alter table public.series_members alter column invited_email drop not null;
alter table public.series_members alter column token_hash drop not null;
alter table public.series_members
  add constraint series_members_link_with_address check ((invited_email is null) = (token_hash is null)),
  add constraint series_members_address_or_person check (invited_email is not null or user_id is not null);

-- Gives access at once. Sharing again with someone who can already watch gives the same row. A person who left or was
-- removed gets a new row, and with it what they kept.
create function public.share_with(p_series_id uuid, p_username text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_id uuid;
begin
  if not public.is_active() or not public.owns_series(p_series_id) then
    raise exception 'Only the owner of a series shares it.' using errcode = '42501';
  end if;
  -- A disabled account is told apart from an unknown one by nobody.
  select p.owner_id into v_user from public.profiles p
  where p.username = lower(btrim(p_username)) and p.disabled_at is null;
  if v_user is null then
    raise exception 'Nobody has this username.' using errcode = 'P0002';
  end if;
  if v_user = (select auth.uid()) then
    raise exception 'This is your own username.' using errcode = '22023';
  end if;
  -- One at a time per series and person, so that two clicks make one row.
  perform pg_advisory_xact_lock(hashtextextended(p_series_id::text || v_user::text, 0));
  select m.id into v_id from public.series_members m
  where m.series_id = p_series_id and m.user_id = v_user and m.removed_at is null;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.series_members (owner_id, series_id, user_id, accepted_at)
  values ((select auth.uid()), p_series_id, v_user, now())
  returning id into v_id;
  return v_id;
end
$$;
revoke execute on function public.share_with from public, anon;
grant execute on function public.share_with to authenticated;

-- What was shared with one goes from one's library. The owner can share it again.
create function public.leave_series(p_series_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active() then
    raise exception 'This account is turned off.' using errcode = '42501';
  end if;
  update public.series_members m set removed_at = now()
  where m.series_id = p_series_id and m.user_id = (select auth.uid()) and m.removed_at is null;
end
$$;
revoke execute on function public.leave_series from public, anon;
grant execute on function public.leave_series to authenticated;

-- For the owner, before deleting: whether anyone else keeps notes in the series, or in one episode of it. They may
-- have watched it in public, and the owner can't see who did.
create function public.others_keep_notes(p_series_id uuid, p_episode_id uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and public.owns_series(p_series_id) and exists (
    select 1 from public.notes n join public.episodes e on e.id = n.episode_id
    where e.series_id = p_series_id and (p_episode_id is null or e.id = p_episode_id)
      and n.owner_id <> (select auth.uid())
  )
$$;
revoke execute on function public.others_keep_notes from public, anon;
grant execute on function public.others_keep_notes to authenticated;


-- Search ---------------------------------------------------------------------------------------------------------

-- As before, but only in the library: a public series that wasn't added isn't searched.
create or replace function public.search_all(p_query text, p_limit int) returns table (
  kind text, episode_id uuid, series_title text, episode_title text, at_seconds numeric, snippet text, rank real
)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 50);
  v_query tsquery;
begin
  -- The words hold no signs any more, so none of them can end its quotes.
  select string_agg('''' || w.lexeme || '''' || case when w.is_last then ':*' else '' end, ' & ')::tsquery
  into v_query
  from (
    select u.lexeme, u.last_at = max(u.last_at) over () as is_last
    from (
      select t.lexeme, (select max(p) from unnest(t.positions) p) as last_at
      from unnest(public.search_words(left(p_query, 500))) t
    ) u
  ) w;
  if v_query is null then
    return;
  end if;

  return query (
    select 'episode'::text, e.id, s.title, e.title, null::numeric, e.title,
      ts_rank(public.search_words(e.title), v_query) as score
    from public.episodes e join public.series s on s.id = e.series_id
    where public.search_words(e.title) @@ v_query and public.in_my_library(s.id)
    order by score desc, s.position, e.position
    limit v_limit
  );
  return query (
    select 'note'::text, e.id, s.title, e.title, n.at_seconds, n.body_md, ts_rank(n.search, v_query) as score
    from public.notes n
    join public.episodes e on e.id = n.episode_id
    join public.series s on s.id = e.series_id
    where n.search @@ v_query and n.owner_id = (select auth.uid()) and public.in_my_library(s.id)
    order by score desc, n.created_at desc
    limit v_limit
  );
  return query (
    select 'transcript'::text, e.id, s.title, e.title, t.start_seconds, t.text, ts_rank(t.search, v_query) as score
    from public.transcript_segments t
    join public.episodes e on e.id = t.episode_id
    join public.series s on s.id = e.series_id
    where t.search @@ v_query and public.in_my_library(s.id)
    order by score desc, s.position, e.position, t.start_seconds
    limit v_limit
  );
end
$$;
