-- What is said in an episode, line by line, and finding it by its words.

create table public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  start_seconds numeric(10, 3) not null check (start_seconds >= 0),
  end_seconds numeric(10, 3) not null,
  text text not null check (text ~ '\S' and char_length(text) <= 5000),
  search tsvector generated always as (public.search_words(text)) stored,
  check (end_seconds >= start_seconds)
);
create index on public.transcript_segments (episode_id, start_seconds);
create index on public.transcript_segments (owner_id);
create index on public.transcript_segments using gin (search);

-- Whoever may watch an episode may read along. Only the laptop script writes, with the secret key.
alter table public.transcript_segments enable row level security;
grant select, insert, update, delete on public.transcript_segments to service_role;
grant select on public.transcript_segments to authenticated;
create policy "read along where one may watch" on public.transcript_segments for select to authenticated
  using (public.can_view_episode(episode_id));

-- Puts a transcript in place of the one that was there, or changes nothing. Segments: start_seconds, end_seconds, text.
create function public.replace_transcript(p_owner_id uuid, p_episode_id uuid, p_segments jsonb) returns int
language plpgsql set search_path = '' as $$
declare
  v_count int;
begin
  -- The lock makes a second run wait. Otherwise both would add their lines.
  perform 1 from public.episodes e where e.id = p_episode_id and e.owner_id = p_owner_id for no key update;
  if not found then
    raise exception 'no such episode' using errcode = '42501';
  end if;
  delete from public.transcript_segments t where t.episode_id = p_episode_id;
  insert into public.transcript_segments (owner_id, episode_id, start_seconds, end_seconds, text)
  select p_owner_id, p_episode_id, s.start_seconds, s.end_seconds, s.text
  from jsonb_to_recordset(p_segments) as s (start_seconds numeric, end_seconds numeric, text text);
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'a transcript needs at least one line' using errcode = '22023';
  end if;
  return v_count;
end
$$;
grant execute on function public.replace_transcript to service_role;

-- Every word must be there, in any order, and the last one may be unfinished. Episodes come first, then notes, then
-- transcripts, each at most p_limit, the best first. The snippet is the whole title, note or line; the app cuts it. Runs
-- with the caller's rights.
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
    where n.search @@ v_query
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
