-- Several people, each with an account made from an invite code. The admin (`is_app_owner`) manages them, and reads
-- nothing of theirs. A disabled account gets nothing from the database from its very next request.

-- Profiles -------------------------------------------------------------------------------------------------------

create table public.profiles (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  can_ask boolean not null default false,
  disabled_at timestamptz
);
comment on table public.profiles is 'One per account, made by a trigger. can_ask and disabled_at are written by the server for the admin.';

alter table public.profiles enable row level security;
grant select, insert, update, delete on public.profiles to service_role;
-- Names of everyone, so that a series can be shared by username. The flags only through the functions below.
grant select (owner_id, username) on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
create policy "see usernames" on public.profiles for select to authenticated using (true);
create policy "change own username" on public.profiles for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- A name nobody chose, which they can change. Eight characters of the id, or fifteen in the rare case those are taken.
create function public.make_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plain text := replace(new.id::text, '-', '');
begin
  insert into public.profiles (owner_id, username) values (new.id, 'user_' || left(v_plain, 8))
  on conflict (username) do nothing;
  if not found then
    insert into public.profiles (owner_id, username) values (new.id, 'user_' || left(v_plain, 15));
  end if;
  return new;
end
$$;
revoke execute on function public.make_profile from public, anon, authenticated;
create trigger make_profile after insert on auth.users for each row execute function public.make_profile();

-- Accounts made before: the admin and invited people.
insert into public.profiles (owner_id, username)
select u.id, 'user_' || left(replace(u.id::text, '-', ''), 8) from auth.users u
on conflict do nothing;

-- Whether the person asking may use the app at all. Everyone not signed in, the server included, counts as active:
-- what they may do is decided elsewhere.
create function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.profiles p where p.owner_id = (select auth.uid()) and p.disabled_at is not null
  )
$$;
revoke execute on function public.is_active from public, anon;
grant execute on function public.is_active to authenticated, service_role;

-- The definer's functions that signed-in people call see no row-level security, so each asks for itself.
create or replace function public.is_app_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active()
    and exists (select 1 from public.user_settings u where u.owner_id = (select auth.uid()) and u.is_owner)
$$;

-- Asking uses the admin's Gemini key, so only the admin, and those the admin switched it on for.
create function public.may_ask() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (
    public.is_app_owner()
    or exists (select 1 from public.profiles p where p.owner_id = (select auth.uid()) and p.can_ask)
  )
$$;
revoke execute on function public.may_ask from public, anon;
grant execute on function public.may_ask to authenticated, service_role;

create or replace function public.owns_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.series s where s.id = owns_series.series_id and s.owner_id = (select auth.uid())
  )
$$;

create or replace function public.owns_episode(episode_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.episodes e where e.id = owns_episode.episode_id and public.owns_series(e.series_id)
  )
$$;

create or replace function public.can_view_series(series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (public.owns_series(can_view_series.series_id) or exists (
    select 1 from public.series_members m
    where m.series_id = can_view_series.series_id and m.user_id = (select auth.uid())
      and m.accepted_at is not null and m.removed_at is null
  ))
$$;

create or replace function public.can_view_episode(episode_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.episodes e where e.id = can_view_episode.episode_id and public.can_view_series(e.series_id)
  )
$$;

create or replace function public.is_shown_notes(episode_id uuid, author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (
    select 1 from public.episodes e
    join public.series s on s.id = e.series_id
    join public.series_members m on m.series_id = s.id
    where e.id = is_shown_notes.episode_id and s.owner_id = is_shown_notes.author
      and m.user_id = (select auth.uid()) and m.accepted_at is not null and m.removed_at is null
      and m.show_owner_notes
  )
$$;

create or replace function public.answer_question(
  p_attempt_id uuid, p_question_id uuid, p_response text, p_is_correct boolean, p_before jsonb, p_after jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_question public.questions;
  v_now jsonb;
  v_before jsonb := nullif(p_before, 'null'::jsonb);
  v_after jsonb := nullif(p_after, 'null'::jsonb);
begin
  if not public.is_active() then
    raise exception 'no such question' using errcode = '42501';
  end if;
  -- The lock makes a second answer to the same question wait.
  select * into v_question from public.questions q where q.id = p_question_id and q.owner_id = v_owner for no key update;
  if not found then
    raise exception 'no such question' using errcode = '42501';
  end if;
  -- Sent again because the reply was lost. The app then reads what was kept, which may be another answer.
  if exists (
    select 1 from public.attempts a
    where a.id = p_attempt_id and a.question_id = p_question_id and a.owner_id = v_owner
  ) then
    return false;
  end if;
  if v_question.kind = 'choice' and (
    p_response !~ '^[0-4]$' or p_response::int >= jsonb_array_length(v_question.options)
    or p_is_correct is distinct from (p_response = v_question.answer)
  ) then
    raise exception 'the answer and its result do not fit the question' using errcode = '22023';
  end if;
  select jsonb_build_object('step', r.step, 'due_on', r.due_on, 'finished', r.finished_at is not null) into v_now
  from public.review_items r where r.question_id = p_question_id and r.owner_id = v_owner;
  if v_now is distinct from v_before then
    return false;
  end if;
  if v_after is null and (v_now is not null or not p_is_correct) then
    raise exception 'a question that is in review, or was answered wrong, has a next step' using errcode = '22023';
  end if;
  insert into public.attempts (id, owner_id, question_id, response, is_correct)
  values (p_attempt_id, v_owner, p_question_id, p_response, p_is_correct);
  if v_after is distinct from v_now then
    insert into public.review_items as r (owner_id, question_id, step, due_on, finished_at)
    values (
      v_owner, p_question_id, (v_after ->> 'step')::int, (v_after ->> 'due_on')::date,
      case when (v_after ->> 'finished')::boolean then now() end
    )
    on conflict (question_id, owner_id) do update
      set step = excluded.step, due_on = excluded.due_on, finished_at = excluded.finished_at;
  end if;
  return true;
end
$$;

-- Only the server calls this, for a person it names. A disabled one isn't let in.
create or replace function public.accept_invitation(p_token_hash text, p_user_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.series_members;
  v_slug text;
begin
  if exists (select 1 from public.profiles p where p.owner_id = p_user_id and p.disabled_at is not null) then
    return null;
  end if;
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


-- Invite codes ---------------------------------------------------------------------------------------------------

create table public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  -- The admin who made it.
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  note text not null default '' check (char_length(note) <= 100),
  max_uses integer not null check (max_uses between 1 and 10),
  uses integer not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint invite_codes_uses_in_range check (uses between 0 and max_uses)
);
comment on column public.invite_codes.code_hash is 'Of the code without dashes, in capitals. The code itself is never stored.';
create index on public.invite_codes (owner_id);

alter table public.invite_codes enable row level security;
grant select, insert, update, delete on public.invite_codes to service_role;
-- How often it was used is counted by take_code and give_back_code alone.
grant select on public.invite_codes to authenticated;
grant insert (owner_id, code_hash, note, max_uses, expires_at) on public.invite_codes to authenticated;
grant update (revoked_at) on public.invite_codes to authenticated;
create policy "see own codes" on public.invite_codes for select to authenticated
  using (owner_id = (select auth.uid()) and public.is_app_owner());
create policy "make codes" on public.invite_codes for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_app_owner());
create policy "revoke own codes" on public.invite_codes for update to authenticated
  using (owner_id = (select auth.uid()) and public.is_app_owner())
  with check (owner_id = (select auth.uid()) and public.is_app_owner());

-- Takes one use, in one statement, so that two people can't share the last one. Gives the code's id, or nothing when it
-- is unknown, revoked, expired or used up.
create function public.take_code(p_code_hash text) returns uuid
language sql security definer set search_path = '' as $$
  update public.invite_codes c set uses = c.uses + 1
  where c.code_hash = p_code_hash and c.revoked_at is null and c.expires_at > now() and c.uses < c.max_uses
  returning c.id
$$;
revoke execute on function public.take_code from public, anon, authenticated;
grant execute on function public.take_code to service_role;

-- For when the account couldn't be made after all.
create function public.give_back_code(p_code_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.invite_codes c set uses = c.uses - 1 where c.id = p_code_id and c.uses > 0
$$;
revoke execute on function public.give_back_code from public, anon, authenticated;
grant execute on function public.give_back_code to service_role;

-- Two requests that make the same account at once: the second fails with a plain error, not "email exists".
create function public.account_exists(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where lower(u.email) = lower(btrim(p_email)))
$$;
revoke execute on function public.account_exists from public, anon, authenticated;
grant execute on function public.account_exists to service_role;


-- Password resets ------------------------------------------------------------------------------------------------

create table public.password_resets (
  id uuid primary key default gen_random_uuid(),
  -- The person whose password it sets.
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '24 hours',
  used_at timestamptz
);
create index on public.password_resets (owner_id);
alter table public.password_resets enable row level security;
-- The server's alone. Signed-in people, the admin included, have no grant.
grant select, insert, update, delete on public.password_resets to service_role;


-- Disabled accounts ----------------------------------------------------------------------------------------------

-- On every table, so that a token which is still valid reads and writes nothing. A table added later fails
-- tests/db/every-table.test.ts until it has the same.
do $$
declare
  v_table text;
begin
  for v_table in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  loop
    execute format(
      'create policy "only while active" on public.%I as restrictive for all to authenticated '
      'using ((select public.is_active())) with check ((select public.is_active()))',
      v_table
    );
  end loop;
end
$$;
