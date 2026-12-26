-- Pictures from a video in notes, and files, links and texts beside a series or an episode.

-- Pictures in notes ----------------------------------------------------------------------------------------------

alter table public.notes add column frame_storage_id text unique check (frame_storage_id <> '');
comment on column public.notes.frame_storage_id is 'A picture from the video, taken at at_seconds.';
grant insert (frame_storage_id), update (frame_storage_id) on public.notes to authenticated;

-- The second argument, which may be left out, says how long to wait. A deleted note can be brought back, and a file
-- that is already due can't be claimed again.
create or replace function public.queue_stored_file_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old text := to_jsonb(old) ->> tg_argv[0];
  v_due timestamptz := now() + coalesce(tg_argv[1], '0')::interval;
begin
  if v_old is not null then
    insert into public.storage_deletions (storage_id, owner_id, not_before) values (v_old, old.owner_id, v_due)
    on conflict (storage_id) do update set not_before = excluded.not_before;
  end if;
  return null;
end
$$;

create trigger claim_frame before insert or update on public.notes
  for each row execute function public.claim_stored_file('frame_storage_id');
create trigger queue_frame_deletion after delete on public.notes
  for each row execute function public.queue_stored_file_deletion('frame_storage_id', '1 hour');


-- Materials ------------------------------------------------------------------------------------------------------

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  series_id uuid references public.series (id) on delete cascade,
  episode_id uuid references public.episodes (id) on delete cascade,
  kind text not null check (kind in ('pdf', 'image', 'link', 'markdown')),
  title text not null check (btrim(title) <> '' and char_length(title) <= 300),
  storage_id text unique check (storage_id <> ''),
  url text check (url ~* '^https?://' and char_length(url) <= 2000),
  body_md text check (body_md ~ '\S' and char_length(body_md) <= 50000),
  constraint materials_one_parent check (num_nonnulls(series_id, episode_id) = 1),
  constraint materials_fit_kind check (
    (storage_id is not null) = (kind in ('pdf', 'image'))
    and (url is not null) = (kind = 'link')
    and (body_md is not null) = (kind = 'markdown')
  )
);
comment on table public.materials is 'Beside a whole series or one episode, never both.';

create index on public.materials (series_id);
create index on public.materials (episode_id);
create index on public.materials (owner_id);

create trigger claim_material before insert or update on public.materials
  for each row execute function public.claim_stored_file('storage_id');
create trigger queue_material_deletion after delete on public.materials
  for each row execute function public.queue_stored_file_deletion('storage_id');

alter table public.materials enable row level security;
grant select, insert, update, delete on public.materials to service_role;

-- Where it belongs, what kind it is and its file stay as they were made.
grant select, delete on public.materials to authenticated;
grant insert (id, owner_id, series_id, episode_id, kind, title, storage_id, url, body_md) on public.materials to authenticated;
grant update (title, url, body_md) on public.materials to authenticated;
-- One of the two parents is always empty, and asking about nothing gives false.
create policy "see materials" on public.materials for select to authenticated
  using (public.can_view_series(series_id) or public.can_view_episode(episode_id));
create policy "add materials to own things" on public.materials for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (public.owns_series(series_id) or public.owns_episode(episode_id))
  );
create policy "change own materials" on public.materials for update to authenticated
  using (public.owns_series(series_id) or public.owns_episode(episode_id))
  with check (
    owner_id = (select auth.uid()) and (public.owns_series(series_id) or public.owns_episode(episode_id))
  );
create policy "delete own materials" on public.materials for delete to authenticated
  using (public.owns_series(series_id) or public.owns_episode(episode_id));
