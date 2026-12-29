-- Two people for local work and browser tests. These accounts exist only on your own machine.
--   owner@example.com   the owner
--   second@example.com  someone else, who must never see the owner's things
-- The password of both is: local-password
with people (id, email) as (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'owner@example.com'),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'second@example.com')
), users as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt('local-password', extensions.gen_salt('bf')), now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}', '', '', '', ''
  from people
  returning id, email
)
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select id, id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now()
from users;

insert into public.user_settings (owner_id, is_owner)
values ('00000000-0000-4000-8000-000000000001', true);
