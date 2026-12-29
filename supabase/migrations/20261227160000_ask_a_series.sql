-- Pieces of transcripts with what they are about, as a vector, to find the ones that answer a question.

create extension if not exists vector with schema extensions;

create table public.transcript_chunks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  start_seconds numeric(10, 3) not null check (start_seconds >= 0),
  end_seconds numeric(10, 3) not null,
  text text not null check (text ~ '\S'),
  -- No index on it: a series has some hundreds, and comparing them all is exact and takes milliseconds.
  embedding extensions.vector(768) not null,
  check (end_seconds >= start_seconds)
);
create index on public.transcript_chunks (episode_id, start_seconds);
create index on public.transcript_chunks (owner_id);

-- Only for the owner, not for everyone who may watch: asking uses the owner's key (D17).
alter table public.transcript_chunks enable row level security;
grant select, insert, update, delete on public.transcript_chunks to service_role;
grant select on public.transcript_chunks to authenticated;
create policy "ask about own series" on public.transcript_chunks for select to authenticated
  using (public.owns_episode(episode_id));

-- As before, and the pieces made from the old transcript go with it.
create or replace function public.replace_transcript(p_owner_id uuid, p_episode_id uuid, p_segments jsonb) returns int
language plpgsql set search_path = '' as $$
declare
  v_count int;
begin
  -- The lock makes a second run wait. Otherwise both would add their lines.
  perform 1 from public.episodes e where e.id = p_episode_id and e.owner_id = p_owner_id for no key update;
  if not found then
    raise exception 'no such episode' using errcode = '42501';
  end if;
  delete from public.transcript_chunks c where c.episode_id = p_episode_id;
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

-- Puts pieces in place of those that were there, or changes nothing. p_transcript_at is the created_at of the lines they
-- were made from: making them takes a while, and the transcript may have been replaced meanwhile.
-- Pieces: start_seconds, end_seconds, text, embedding (a list of 768 numbers).
create function public.replace_chunks(p_owner_id uuid, p_episode_id uuid, p_transcript_at timestamptz, p_chunks jsonb)
returns int language plpgsql set search_path = '' as $$
declare
  v_count int;
begin
  perform 1 from public.episodes e where e.id = p_episode_id and e.owner_id = p_owner_id for no key update;
  if not found then
    raise exception 'no such episode' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.transcript_segments t where t.episode_id = p_episode_id and t.created_at = p_transcript_at
  ) then
    raise exception 'the transcript was replaced meanwhile' using errcode = '55000';
  end if;
  delete from public.transcript_chunks c where c.episode_id = p_episode_id;
  insert into public.transcript_chunks (owner_id, episode_id, start_seconds, end_seconds, text, embedding)
  select p_owner_id, p_episode_id, c.start_seconds, c.end_seconds, c.text, c.embedding::text::extensions.vector(768)
  from jsonb_to_recordset(p_chunks) as c (start_seconds numeric, end_seconds numeric, text text, embedding jsonb);
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'nothing to save' using errcode = '22023';
  end if;
  return v_count;
end
$$;
revoke execute on function public.replace_chunks from public, anon, authenticated;
grant execute on function public.replace_chunks to service_role;

-- The pieces of one series that are nearest to a question, the nearest first. Runs with the caller's rights, so
-- row-level security leaves only their own.
create function public.match_chunks(p_series_id uuid, p_embedding extensions.vector(768), p_limit int) returns table (
  episode_id uuid, start_seconds numeric, end_seconds numeric, text text, distance double precision
)
language sql stable set search_path = '' as $$
  select c.episode_id, c.start_seconds, c.end_seconds, c.text, c.embedding operator(extensions.<=>) p_embedding
  from public.transcript_chunks c
  join public.episodes e on e.id = c.episode_id
  where e.series_id = p_series_id
  order by 5, c.episode_id, c.start_seconds
  limit least(greatest(coalesce(p_limit, 8), 1), 50)
$$;
revoke execute on function public.match_chunks from public, anon;
grant execute on function public.match_chunks to authenticated;
