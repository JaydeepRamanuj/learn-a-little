-- How someone wants the app to look and behave, and who they are on the screen. docs/specs/07-new-ui.md
alter table public.user_settings
  add column language text not null default 'en' check (language in ('en', 'hi', 'gu')),
  add column text_size text not null default 'm' check (text_size in ('m', 'l', 'xl')),
  add column control_size text not null default 'm' check (control_size in ('m', 'l', 'xl')),
  add column icon_labels boolean not null default false,
  add column high_contrast boolean not null default false,
  add column simple_view boolean not null default false,
  add column captions boolean not null default false,
  add column read_aloud boolean not null default false,
  add column keep_screen_on boolean not null default true,
  add column less_motion boolean not null default false,
  add column display_name text not null default '' check (char_length(display_name) <= 80),
  -- A small picture kept here rather than in storage: invited people can't upload, and it costs no credits (D145).
  add column avatar text check (
    avatar ~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/=]+$' and char_length(avatar) <= 60000
  );

grant insert (language, text_size, control_size, icon_labels, high_contrast, simple_view, captions, read_aloud,
  keep_screen_on, less_motion, display_name, avatar) on public.user_settings to authenticated;
grant update (language, text_size, control_size, icon_labels, high_contrast, simple_view, captions, read_aloud,
  keep_screen_on, less_motion, display_name, avatar) on public.user_settings to authenticated;
