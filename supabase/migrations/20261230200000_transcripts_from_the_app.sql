-- A transcript, and the pieces that make it ready for questions, saved from the app by the person whose episode it is.
-- The laptop scripts go on using replace_transcript and replace_chunks with the secret key.

-- More lines than this is no episode: an eight hour recording has about 10,000.
create function public.save_transcript(p_episode_id uuid, p_segments jsonb) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_segments) <> 'array' or jsonb_array_length(p_segments) > 20000 then
    raise exception 'too many lines' using errcode = '22023';
  end if;
  -- replace_transcript checks that the episode is theirs, and locks it.
  return public.replace_transcript((select auth.uid()), p_episode_id, p_segments);
end
$$;
revoke execute on function public.save_transcript from public, anon;
grant execute on function public.save_transcript to authenticated;

-- The pieces are made with the admin's Gemini key, so only by those who may ask.
create function public.save_chunks(p_episode_id uuid, p_transcript_at timestamptz, p_chunks jsonb) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active() or not public.may_ask() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_chunks) <> 'array' or jsonb_array_length(p_chunks) > 5000 then
    raise exception 'too many pieces' using errcode = '22023';
  end if;
  return public.replace_chunks((select auth.uid()), p_episode_id, p_transcript_at, p_chunks);
end
$$;
revoke execute on function public.save_chunks from public, anon;
grant execute on function public.save_chunks to authenticated;
