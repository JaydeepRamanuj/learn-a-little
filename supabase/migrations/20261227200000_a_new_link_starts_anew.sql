-- A new link is a new secret. Whoever guessed at the old one must not keep the person with the new one waiting.

create function public.forget_tries() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.tries := 0;
  new.tries_since := null;
  return new;
end
$$;
revoke execute on function public.forget_tries from public, anon, authenticated;

create trigger series_members_forget_tries before update of token_hash on public.series_members
  for each row when (new.token_hash is distinct from old.token_hash) execute function public.forget_tries();
