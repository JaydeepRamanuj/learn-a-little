-- Typing a note doesn't pause the video until the person asks for that.
alter table public.user_settings alter column pause_while_typing set default false;
-- Nobody could choose yet, so every "true" came from the old default.
update public.user_settings set pause_while_typing = false where pause_while_typing;
