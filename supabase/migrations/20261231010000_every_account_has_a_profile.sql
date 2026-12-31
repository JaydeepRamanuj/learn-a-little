-- 20261230130000_people.sql gave accounts that existed before it a profile named by the first 8 characters of their id,
-- and skipped one whose 8 were taken already. Such an account gets the longer name the trigger would have given it, or
-- one made of its whole id when that is taken too.
insert into public.profiles (owner_id, username)
select u.id,
  case
    when not exists (
      select 1 from public.profiles p where p.username = 'user_' || left(replace(u.id::text, '-', ''), 15)
    ) then 'user_' || left(replace(u.id::text, '-', ''), 15)
    else left('u' || replace(u.id::text, '-', ''), 20)
  end
from auth.users u
where not exists (select 1 from public.profiles p where p.owner_id = u.id)
on conflict do nothing;
