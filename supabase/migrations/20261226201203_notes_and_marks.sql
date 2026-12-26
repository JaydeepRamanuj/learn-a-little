-- What a person writes down while watching, and the moments they didn't understand.
-- Both belong to whoever made them, not to the owner of the series. Times are episode seconds.

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'recap')),
  at_seconds numeric(10, 3) not null check (at_seconds >= 0),
  body_md text not null check (body_md ~ '\S' and char_length(body_md) <= 10000)
);

create table public.marks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  episode_id uuid not null references public.episodes (id) on delete cascade,
  at_seconds numeric(10, 3) not null check (at_seconds >= 0),
  reason text not null default '' check (char_length(reason) <= 10000),
  resolved_at timestamptz
);
comment on column public.marks.resolved_at is 'Empty while it is still unclear.';

create index on public.notes (episode_id, at_seconds);
create index on public.notes (owner_id);
create index on public.marks (episode_id, at_seconds);
-- "Still unclear" in the library: a person's latest open moments.
create index on public.marks (owner_id, created_at desc);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;
create trigger touch before update on public.notes
  for each row execute function public.touch_updated_at();

alter table public.notes enable row level security;
alter table public.marks enable row level security;
grant select, insert, update, delete on public.notes, public.marks to service_role;

-- The app chooses the id, so that sending a note twice makes one, and a deleted one can come back as itself.
grant select, delete on public.notes to authenticated;
grant insert (id, owner_id, episode_id, kind, at_seconds, body_md) on public.notes to authenticated;
grant update (body_md) on public.notes to authenticated;
create policy "see own notes" on public.notes for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own notes" on public.notes for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "change own notes" on public.notes for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "delete own notes" on public.notes for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select, delete on public.marks to authenticated;
grant insert (id, owner_id, episode_id, at_seconds, reason, resolved_at) on public.marks to authenticated;
grant update (reason, resolved_at) on public.marks to authenticated;
create policy "see own marks" on public.marks for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "add own marks" on public.marks for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "change own marks" on public.marks for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.can_view_episode(episode_id));
create policy "delete own marks" on public.marks for delete to authenticated
  using (owner_id = (select auth.uid()));
