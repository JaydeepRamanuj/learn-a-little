-- Sharing one series with invited people. They watch it and keep their own notes, and reach nothing else.

create table public.series_members (
  id uuid primary key default gen_random_uuid(),
  -- The owner of the series, not the person invited.
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  series_id uuid not null references public.series (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  invited_email text not null check (invited_email = btrim(invited_email) and invited_email like '_%@_%'
    and char_length(invited_email) <= 320),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  removed_at timestamptz,
  show_owner_notes boolean not null default false,
  tries integer not null default 0,
  tries_since timestamptz,
  constraint series_members_accepted_by_someone check ((user_id is null) = (accepted_at is null))
);
comment on column public.series_members.user_id is 'Empty until the invitation is accepted.';
comment on column public.series_members.token_hash is 'Of the token in the link. The token itself is never stored.';
comment on column public.series_members.tries is 'How often the link was used since tries_since, to slow down guessing a password.';

create unique index series_members_one_per_email on public.series_members (series_id, lower(invited_email))
  where removed_at is null;
create unique index series_members_one_per_person on public.series_members (series_id, user_id)
  where removed_at is null;
create index on public.series_members (user_id);
create index on public.series_members (owner_id);

-- The account made by `pnpm owner:create`. Invited people have accounts too, but no library of their own.
create function public.is_app_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_settings u where u.owner_id = (select auth.uid()) and u.is_owner)
$$;
revoke execute on function public.is_app_owner from public, anon;
grant execute on function public.is_app_owner to authenticated, service_role;

alter table public.series_members enable row level security;
grant select, insert, update, delete on public.series_members to service_role;
-- Who accepted, and when, is written by accept_invitation alone.
grant select on public.series_members to authenticated;
grant insert (owner_id, series_id, invited_email, token_hash) on public.series_members to authenticated;
grant update (token_hash, expires_at, removed_at, show_owner_notes) on public.series_members to authenticated;
-- Not even the person invited sees the row: it is the owner's list.
create policy "see who is invited" on public.series_members for select to authenticated
  using (public.owns_series(series_id));
create policy "invite to own series" on public.series_members for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_series(series_id));
-- Someone who was removed stays so. They can be invited again, which is a new row.
create policy "change invitations to own series" on public.series_members for update to authenticated
  using (public.owns_series(series_id) and removed_at is null)
  with check (owner_id = (select auth.uid()) and public.owns_series(series_id));


-- Who may see what -----------------------------------------------------------------------------------------------

-- Everything that belongs to a series goes through this. owns_series stays as it was.
create or replace function public.can_view_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.owns_series(can_view_series.series_id) or exists (
    select 1 from public.series_members m
    where m.series_id = can_view_series.series_id and m.user_id = (select auth.uid())
      and m.accepted_at is not null and m.removed_at is null
  )
$$;

-- Whether this person may read what `author` wrote in this episode: only the owner of the series, and only while they
-- show their notes to this person.
create function public.is_shown_notes(episode_id uuid, author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.episodes e
    join public.series s on s.id = e.series_id
    join public.series_members m on m.series_id = s.id
    where e.id = is_shown_notes.episode_id and s.owner_id = is_shown_notes.author
      and m.user_id = (select auth.uid()) and m.accepted_at is not null and m.removed_at is null
      and m.show_owner_notes
  )
$$;
revoke execute on function public.is_shown_notes from public, anon;
grant execute on function public.is_shown_notes to authenticated, service_role;

-- What someone kept in a series they were removed from stays, out of reach, until they are invited again.
-- watch_log is left out: it holds minutes of their own week and nothing of the series.
alter policy "see own notes" on public.notes rename to "see own notes, and the owner's when they are shown";
alter policy "see own notes, and the owner's when they are shown" on public.notes
  using (
    (owner_id = (select auth.uid()) and public.can_view_episode(episode_id))
    or public.is_shown_notes(episode_id, owner_id)
  );
alter policy "delete own notes" on public.notes
  using (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
alter policy "see own marks" on public.marks
  using (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
alter policy "delete own marks" on public.marks
  using (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
alter policy "see own progress" on public.progress
  using (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
alter policy "delete own progress" on public.progress
  using (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));

-- For the owner of the app only: series, and with them episodes, materials and files; tags; how full the storage is; and
-- letting Claude in.
alter policy "add own series" on public.series
  with check (owner_id = (select auth.uid()) and public.is_app_owner());
alter policy "add own tags" on public.tags
  with check (owner_id = (select auth.uid()) and public.is_app_owner());
alter policy "add own usage" on public.storage_usage
  with check (owner_id = (select auth.uid()) and public.is_app_owner());
alter policy "change own usage" on public.storage_usage
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.is_app_owner());
alter policy "make own tokens" on public.mcp_tokens
  with check (owner_id = (select auth.uid()) and public.is_app_owner());


-- Invitations ----------------------------------------------------------------------------------------------------
-- Only the server calls these two, because whoever opens a link may have no account yet.

-- What a link is good for. Nothing comes back when it is unknown, expired or cancelled.
-- p_try counts it as a try, for whatever goes on to check a password or make an account.
create function public.read_invitation(p_token_hash text, p_try boolean default false) returns table (
  invited_email text, series_title text, series_slug text, accepted_by uuid, has_account boolean, too_many boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_window constant interval := interval '15 minutes';
begin
  if p_try then
    update public.series_members m set
      tries = case when m.tries_since > now() - v_window then m.tries + 1 else 1 end,
      tries_since = case when m.tries_since > now() - v_window then m.tries_since else now() end
    where m.token_hash = p_token_hash;
  end if;
  return query
    select m.invited_email, s.title, s.slug, m.user_id,
      exists (select 1 from auth.users u where lower(u.email) = lower(m.invited_email)),
      m.tries > 10 and m.tries_since > now() - v_window
    from public.series_members m join public.series s on s.id = m.series_id
    where m.token_hash = p_token_hash and m.removed_at is null and (m.accepted_at is not null or m.expires_at > now());
end
$$;
revoke execute on function public.read_invitation from public, anon, authenticated;
grant execute on function public.read_invitation to service_role;

-- Lets one person in, once. Gives the address of the series, or nothing when the link isn't theirs or isn't good.
-- The same person may do it twice: a double click, or a reply that was lost.
create function public.accept_invitation(p_token_hash text, p_user_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.series_members;
  v_slug text;
begin
  -- The lock makes a second one wait, and then see what the first did.
  select * into v_member from public.series_members m where m.token_hash = p_token_hash for update;
  if not found or v_member.removed_at is not null or v_member.owner_id = p_user_id then
    return null;
  end if;
  if v_member.accepted_at is not null then
    if v_member.user_id is distinct from p_user_id then
      return null;
    end if;
  else
    if v_member.expires_at <= now() or not exists (
      select 1 from auth.users u where u.id = p_user_id and lower(u.email) = lower(v_member.invited_email)
    ) then
      return null;
    end if;
    begin
      update public.series_members m set user_id = p_user_id, accepted_at = now() where m.id = v_member.id;
    exception when unique_violation then
      -- Already in, by an invitation to an address they had before.
      return null;
    end;
  end if;
  select s.slug into v_slug from public.series s where s.id = v_member.series_id;
  return v_slug;
end
$$;
revoke execute on function public.accept_invitation from public, anon, authenticated;
grant execute on function public.accept_invitation to service_role;


-- Search ---------------------------------------------------------------------------------------------------------

-- Every word must be there, in any order, and the last one may be unfinished. Episodes come first, then notes, then
-- transcripts, each at most p_limit, the best first. The snippet is the whole title, note or line; the app cuts it. Runs
-- with the caller's rights. Notes are the person's own: those an owner shows are read beside the video.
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
    where public.search_words(e.title) @@ v_query
    order by score desc, s.position, e.position
    limit v_limit
  );
  return query (
    select 'note'::text, e.id, s.title, e.title, n.at_seconds, n.body_md, ts_rank(n.search, v_query) as score
    from public.notes n
    join public.episodes e on e.id = n.episode_id
    join public.series s on s.id = e.series_id
    where n.search @@ v_query and n.owner_id = (select auth.uid())
    order by score desc, n.created_at desc
    limit v_limit
  );
  return query (
    select 'transcript'::text, e.id, s.title, e.title, t.start_seconds, t.text, ts_rank(t.search, v_query) as score
    from public.transcript_segments t
    join public.episodes e on e.id = t.episode_id
    join public.series s on s.id = e.series_id
    where t.search @@ v_query
    order by score desc, s.position, e.position, t.start_seconds
    limit v_limit
  );
end
$$;
