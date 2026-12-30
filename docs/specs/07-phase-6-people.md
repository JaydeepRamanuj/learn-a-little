# Phase 6: people

**Done when:** a friend with a code makes their own account and their own library, the owner can manage them, and nobody sees anything of anyone else's.

Sessions 18 and 19. Phase 7 ([sharing](08-phase-7-sharing.md)) and phase 8 ([uploads](09-phase-8-uploads-for-everyone.md)) build on it.

Until now there was one **owner** and invited viewers. From here there is one **admin** (the account made by `pnpm owner:create`) and any number of **people**, each with a library of their own.

## Who may do what

| | Admin | Person |
|---|---|---|
| Own series, episodes, materials, tags, notes, quizzes, Claude tokens | yes | yes |
| Make invite codes and invitation links that create accounts | yes | no |
| See people, turn Ask on, reset a password, disable an account | yes | no |
| Storage meter (it covers the whole Cloudinary account) | yes | no |
| Ask a series of their own | yes | only when switched on; off by default |

The admin sees no one else's series, notes or files. Running the app is not the same as reading it.

## Data

`user_settings.is_owner` and `is_app_owner()` stay as they are and mean **admin**. They are not renamed.

| Table | Columns | Rules |
|---|---|---|
| `profiles` | owner_id (primary key, the person), created_at, username, can_ask (default false), disabled_at? | One per account, made by a trigger on `auth.users`, with a username like `user_1a2b3c4d` that can be changed. Username: `^[a-z0-9_]{3,20}$`, unique. Signed-in people read `owner_id` and `username` of everyone and change only their own `username`. `can_ask` and `disabled_at` are written by the server for the admin alone. Own flags are read through a function |
| `invite_codes` | owner_id (the admin), code_hash, note (up to 100), max_uses (1 to 10), uses, expires_at, revoked_at? | Only the admin reads and makes them. Only the hash is stored, so a code is shown once |
| `password_resets` | owner_id (the person), token_hash, expires_at (24 hours), used_at? | No grant for signed-in people. Server only |

Functions, as built in session 18: `is_active()` and `may_ask()` for signed-in people; `take_code`, `give_back_code` and `account_exists` for the server alone. Every table has the restrictive policy `only while active` (D152). Inviting by email needs `is_app_owner()` too.

## Accounts

- **Public sign-up stays off** in Supabase. Accounts are made by the server with the admin API, after it has checked a code or an invitation. So no code can be skipped by calling Supabase directly.
- `/register`: code, email, username, password (10 characters to 72 bytes, as for invitations). `/register?code=` fills the code in. It opens without signing in, so `src/proxy.ts` leaves it out, and `/reset/…` too.
- A code is 12 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, shown as `XXXX-XXXX-XXXX`. Typed spaces, dashes and small letters don't matter.
- A use is taken in one statement that checks expiry, revoking and the limit, so two people can't share the last one. If the account then isn't made, the use is given back. If the username turns out to be taken, the new account is deleted and the use given back.
- An unknown, used up, expired or revoked code gets one message: `This code doesn't work. Ask for a new one.` An email that already has an account gets: `Couldn't make an account with this email. If you have one, sign in.`
- The email is not verified, because no email can be sent. Nothing trusts it beyond signing in, and nobody but the admin ever sees another person's.
- Accounts that exist already (the owner, invited viewers) get a profile and can use everything a new person can.

## Ask

`may_ask()` is true for the admin, and for a person with `can_ask`. The server checks it before anything goes to Google, and the Ask tab is hidden from those without it. Asking is still only over one's own series (D104).

## Passwords

- **Change password** in Settings, for everyone: current password, then the new one.
- **Reset password** on the People screen: a link `/reset/<token>`, 32 random bytes, hash stored, 24 hours, used once. The admin copies and sends it. A new link cancels the old one. Bad links of every kind show one message. Check in Supabase's current docs how to end the person's other sessions, and do that.

## Disabling an account

- `disabled_at` set on the People screen ends access **at once**, not when the token expires: a `restrictive` policy `is_active()` on every table, `is_active()` inside every function with definer's rights that signed-in people can call, and a check in every place that uses the secret key for a person (upload ticket, MCP token, join, ask).
- The account is also banned in Supabase Auth, so it can't sign in again. Enabling undoes both. Nothing of theirs is deleted.
- The admin can't disable their own account.
- A video address saved earlier keeps working until the file is deleted (D7). The dialog says so.

## Screens

- `/people` (admin only, `notFound()` for others): **Codes** (make with note, uses 1/5/10, lasts 1/7/30 days; shown once with Copy code and Copy link; list with state; revoke) and **People** (username, email, joined, Ask switch, Reset password, Disable or Enable). Reached from Settings. shadcn components only.
- Settings: username, change password. Sections for storage stay with the admin; Claude, tags and review open to everyone.
- Login links to `/register` with "I have a code".

## Own libraries

- Every `isAppOwner()` and `is_app_owner()` that means "has a library" becomes "is signed in and active": series, tags, upload tickets, tokens for Claude, review and quiz pages. Those that mean "runs the app" stay: storage report, codes, people, invitations by email.
- **Series addresses** are unique across everyone. A new series gets four random characters at its end (`physics-k3f9`). Existing addresses don't change. `pnpm ingest --series <name>` finds the person's series by its exact address, or else the one whose address is that name plus an ending, and prints the full address when it makes one.
- `pnpm ingest`, `transcribe` and `embed` keep working for any account through `INGEST_OWNER_EMAIL`, run by the admin.

## Tests this phase must have

`tests/db/share-grid.test.ts` and `every-table` cover every new table and function, with a new kind of person, **disabled** · two people, each with a full library, neither sees or changes anything of the other's, MCP and export included · a code: right, wrong, expired, revoked, used up, the last use taken twice at once, given back after a failure · registering without a code is impossible through the app and through Supabase · a taken username leaves no account and no use spent · a person can't set `can_ask`, `disabled_at` or `is_owner` · Ask refused before Google is asked, for a person without the switch · a reset link used twice, expired, replaced · a disabled person with a still valid session reads and writes nothing · browser: from code to a first uploaded episode, at phone size.
