-- Questions that Claude writes about an episode, what was answered, when a question comes back, and the tokens Claude
-- gets in with.

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  kind text not null check (kind in ('choice', 'short')),
  prompt text not null check (prompt ~ '\S' and char_length(prompt) <= 1000),
  options jsonb,
  answer text not null check (answer ~ '\S' and char_length(answer) <= 2000),
  explanation text not null check (explanation ~ '\S' and char_length(explanation) <= 2000),
  at_seconds numeric(10, 3) not null check (at_seconds >= 0),
  position integer not null check (position >= 0),
  retired_at timestamptz,
  constraint options_and_answer_fit check (
    case
      when kind <> 'choice' then options is null
      when options is null or jsonb_typeof(options) <> 'array' then false
      when jsonb_array_length(options) not between 2 and 5 then false
      when jsonb_path_exists(options, 'strict $[*] ? (@.type() != "string")') then false
      when answer !~ '^[0-4]$' then false
      else answer::int < jsonb_array_length(options)
    end
  )
);
comment on column public.questions.answer is
  'For a choice, the place of the right option as text, counted from 0. For a short question, the model answer.';
comment on column public.questions.retired_at is 'When a newer quiz took its place. Its answers and reviews stay.';

-- Never changed: this is what happened.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  question_id uuid not null references public.questions (id) on delete cascade,
  response text not null check (char_length(response) <= 10000),
  is_correct boolean not null
);

create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  question_id uuid not null references public.questions (id) on delete cascade,
  step integer not null check (step in (1, 7, 30)),
  due_on date not null,
  finished_at timestamptz,
  unique (question_id, owner_id)
);

create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (name ~ '\S' and char_length(name) <= 100),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  last_four text not null check (char_length(last_four) = 4),
  last_used_at timestamptz,
  revoked_at timestamptz
);
comment on column public.mcp_tokens.token_hash is 'SHA-256. The token itself is shown once and never stored.';

create unique index on public.questions (episode_id, position) where retired_at is null;
create index on public.questions (episode_id);
create index on public.questions (owner_id);
create index on public.attempts (question_id);
create index on public.attempts (owner_id, created_at desc);
create index on public.review_items (owner_id, due_on);
create index on public.mcp_tokens (owner_id);

alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.review_items enable row level security;
alter table public.mcp_tokens enable row level security;
grant select, insert, update, delete on public.questions, public.attempts, public.review_items, public.mcp_tokens
  to service_role;

-- Questions come from private notes, so only their owner sees them, whoever may watch the episode.
-- Nothing is written through the API: questions come from Claude, answers will come through a function.
grant select on public.questions, public.attempts, public.review_items to authenticated;
create policy "see own questions" on public.questions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "see own attempts" on public.attempts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "see own review items" on public.review_items for select to authenticated
  using (owner_id = (select auth.uid()));

grant select on public.mcp_tokens to authenticated;
grant insert (owner_id, name, token_hash, last_four) on public.mcp_tokens to authenticated;
grant update (revoked_at) on public.mcp_tokens to authenticated;
create policy "see own tokens" on public.mcp_tokens for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "make own tokens" on public.mcp_tokens for insert to authenticated
  with check (owner_id = (select auth.uid()));
-- Only from working to revoked, never back.
create policy "revoke own tokens" on public.mcp_tokens for update to authenticated
  using (owner_id = (select auth.uid()) and revoked_at is null)
  with check (owner_id = (select auth.uid()) and revoked_at is not null);

-- Puts a quiz in place of the one that was there, or changes nothing. The app checks first, to say what is wrong in
-- words; this makes sure. Questions: kind, prompt, options, answer, explanation, at_seconds.
create function public.save_quiz(p_owner_id uuid, p_episode_id uuid, p_questions jsonb) returns int
language plpgsql set search_path = '' as $$
declare
  v_duration numeric;
  v_count int;
begin
  -- The lock makes a second quiz wait. Otherwise both would be the current one.
  select e.duration_seconds into v_duration
  from public.episodes e where e.id = p_episode_id and e.owner_id = p_owner_id for no key update;
  if not found then
    raise exception 'no such episode' using errcode = '42501';
  end if;
  update public.questions q set retired_at = now() where q.episode_id = p_episode_id and q.retired_at is null;
  insert into public.questions (owner_id, episode_id, kind, prompt, options, answer, explanation, at_seconds, position)
  select p_owner_id, p_episode_id, q.value ->> 'kind', q.value ->> 'prompt', nullif(q.value -> 'options', 'null'::jsonb),
    q.value ->> 'answer', q.value ->> 'explanation', (q.value ->> 'at_seconds')::numeric, q.place - 1
  from jsonb_array_elements(p_questions) with ordinality as q (value, place);
  get diagnostics v_count = row_count;
  if v_count not between 1 and 12 then
    raise exception 'a quiz has 1 to 12 questions' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.questions q
    where q.episode_id = p_episode_id and q.retired_at is null and q.at_seconds > v_duration
  ) then
    raise exception 'a question points past the end of the episode' using errcode = '22023';
  end if;
  return v_count;
end
$$;
grant execute on function public.save_quiz to service_role;

-- Questions someone got wrong last time, or at least half the time. The most often wrong come first.
create function public.weak_questions(p_owner_id uuid, p_series_slug text default null, p_limit int default 20)
returns table (
  question_id uuid, episode_id uuid, series_title text, episode_title text, kind text, prompt text, options jsonb,
  answer text, at_seconds numeric, times_asked int, times_wrong int
)
language sql stable set search_path = '' as $$
  select q.id, e.id, s.title, e.title, q.kind, q.prompt, q.options, q.answer, q.at_seconds, a.asked, a.wrong
  from (
    select t.question_id, count(*)::int as asked, (count(*) filter (where not t.is_correct))::int as wrong,
      (array_agg(t.is_correct order by t.created_at desc, t.id))[1] as last_correct
    from public.attempts t where t.owner_id = p_owner_id group by t.question_id
  ) a
  join public.questions q on q.id = a.question_id and q.owner_id = p_owner_id
  join public.episodes e on e.id = q.episode_id
  join public.series s on s.id = e.series_id
  where (not a.last_correct or a.wrong * 2 >= a.asked) and (p_series_slug is null or s.slug = p_series_slug)
  order by a.wrong desc, a.wrong::numeric / a.asked desc, q.created_at desc, q.position
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;
grant execute on function public.weak_questions to service_role;
