-- Two corrections to sharing with everyone.
-- 1. A series is in a library for one reason, so that Remove and Leave each do what they say: what is shared by name
--    can't be added from Discover as well, and sharing by name replaces an earlier save.
-- 2. A series of an account the admin turned off is no longer shared with everyone: it leaves Discover and can't be
--    watched by those who weren't shared with by name. It comes back when the account is on again.

create or replace function public.can_view_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (
    public.owns_series(can_view_series.series_id)
    or exists (
      select 1 from public.series_members m
      where m.series_id = can_view_series.series_id and m.user_id = (select auth.uid())
        and m.accepted_at is not null and m.removed_at is null
    )
    or exists (
      select 1 from public.series s join public.profiles p on p.owner_id = s.owner_id
      where s.id = can_view_series.series_id and s.visibility = 'public' and p.disabled_at is null
    )
  )
$$;

-- Discover runs with the caller's rights, who may not read disabled_at; can_view_series may.
create or replace function public.discover_series(p_query text, p_offset int) returns table (
  id uuid, slug text, title text, username text, episode_count int, total_seconds numeric, public_since timestamptz
)
language sql stable set search_path = '' as $$
  select s.id, s.slug, s.title, p.username,
    (select count(*)::int from public.episodes e where e.series_id = s.id),
    (select coalesce(sum(e.duration_seconds), 0) from public.episodes e where e.series_id = s.id),
    s.public_since
  from public.series s
  join public.profiles p on p.owner_id = s.owner_id
  where s.visibility = 'public' and s.owner_id <> (select auth.uid()) and public.can_view_series(s.id)
    and not exists (
      select 1 from regexp_split_to_table(lower(btrim(left(coalesce(p_query, ''), 200))), '\s+') w
      where w <> '' and strpos(lower(s.title), w) = 0 and strpos(p.username, w) = 0
    )
  order by s.public_since desc nulls last, s.id
  limit 25 offset greatest(coalesce(p_offset, 0), 0)
$$;

-- in_my_library also covers what is one's own and what was added already.
alter policy "save what one may watch" on public.series_saves
  with check (
    owner_id = (select auth.uid()) and public.can_view_series(series_id) and not public.in_my_library(series_id)
  );

create or replace function public.share_with(p_series_id uuid, p_username text) returns uuid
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
  -- Shared by name from now on, so Leave is what takes it out of their library.
  delete from public.series_saves v where v.series_id = p_series_id and v.owner_id = v_user;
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
