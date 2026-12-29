-- Tags on episodes, and finding episodes and notes by their words.

-- Tags -----------------------------------------------------------------------------------------------------------

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (
    name ~ '\S' and name = btrim(name) and name is nfc normalized and char_length(name) <= 50
  )
);
-- "RAG" and "rag" are the same tag. This is also the index for owner_id.
create unique index tags_one_name on public.tags (owner_id, lower(name));

create table public.episode_tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  unique (episode_id, tag_id)
);
create index on public.episode_tags (tag_id);
create index on public.episode_tags (owner_id);

alter table public.tags enable row level security;
alter table public.episode_tags enable row level security;
grant select, insert, update, delete on public.tags, public.episode_tags to service_role;

grant select, delete on public.tags to authenticated;
grant insert (id, owner_id, name) on public.tags to authenticated;
grant update (name) on public.tags to authenticated;
create policy "see own tags" on public.tags for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own tags" on public.tags for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own tags" on public.tags for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own tags" on public.tags for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Put on and taken off, never changed. Both the episode and the tag must be the person's own.
grant select, delete on public.episode_tags to authenticated;
grant insert (id, owner_id, episode_id, tag_id) on public.episode_tags to authenticated;
create policy "see own tags on episodes" on public.episode_tags for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "tag own episodes with own tags" on public.episode_tags for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.owns_episode(episode_id)
    and exists (select 1 from public.tags t where t.id = tag_id and t.owner_id = (select auth.uid()))
  );
create policy "take own tags off" on public.episode_tags for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Puts a tag on an episode, and makes the tag if there is none with this name. Doing it twice changes nothing.
create function public.tag_episode(p_episode_id uuid, p_name text) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_name text := btrim(normalize(p_name, nfc));
  v_tag uuid;
begin
  insert into public.tags (name) values (v_name) on conflict (owner_id, lower(name)) do nothing;
  select t.id into v_tag from public.tags t
  where t.owner_id = (select auth.uid()) and lower(t.name) = lower(v_name);
  insert into public.episode_tags (episode_id, tag_id) values (p_episode_id, v_tag)
  on conflict (episode_id, tag_id) do nothing;
  return v_tag;
end
$$;
grant execute on function public.tag_episode to authenticated;


-- Search ---------------------------------------------------------------------------------------------------------

-- The words of a text, the same way for what is searched and for what is typed. Signs become spaces first: Postgres
-- would take "tools/memory" for one file name and the end of "GPT-3.5" for a negative number. "simple", because English
-- rules would harm Hinglish. src/lib/search/words.ts marks the same words on the screen.
create function public.search_words(p_text text) returns tsvector
language sql immutable parallel safe set search_path = '' as $$
  select to_tsvector(
    'pg_catalog.simple'::regconfig,
    translate(
      normalize(p_text, nfc),
      '!"#$%&''()*+,-./:;<=>?@[\]^_`{|}~‘’“”–—…',
      repeat(' ', 39)
    )
  )
$$;
grant execute on function public.search_words to authenticated, service_role;

alter table public.notes add column search tsvector generated always as (public.search_words(body_md)) stored;
create index on public.notes using gin (search);

-- Every word must be there, in any order, and the last one may be unfinished. Episodes come first, then notes, each at
-- most p_limit, the best first. The snippet is the whole title or note; the app cuts it. Runs with the caller's rights.
create function public.search_all(p_query text, p_limit int) returns table (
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
end
$$;
grant execute on function public.search_all to authenticated;
