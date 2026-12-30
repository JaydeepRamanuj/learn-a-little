# Handoff 18: accounts

**Spec:** [`07-phase-6-people.md`](../specs/07-phase-6-people.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A friend with a code makes an account, and the admin can manage people.

## State when you arrive

- The app is the finished single-owner build of phases 1 to 5 (merged into `main`); nothing of accounts, profiles or invite codes exists yet. Only the owner of the app makes series, tags and tokens (`is_app_owner`, D128); invited people reach a series through `series_members` and links (handoff 15). Read `tests/db/share-grid.test.ts` first: it lists every table and function and what each kind of person may do, and fails for a new one until it is decided. Your restrictive policies belong there.
- Session 17 was a trial only: converting large videos in the browser is a go (D149, D150). It added `mediabunny` and `@mediabunny/aac-encoder` to `package.json`, unused until session 21. Nothing in this handoff touches them.
- `pnpm check` and `pnpm e2e` pass (315 passed, 7 skipped on purpose). `./scripts/session-setup.sh` brings up Docker and Supabase in about a minute; run it again after the container was paused.
- Seeded local people: `owner@example.com` (owner of the app) and `second@example.com`; password in `supabase/seed.sql`.
- First thing to do: read spec 07 and D143 to D148, which the owner decided on 30 December: invite codes only, no email, username by person, Ask off unless the admin switches it on, a disabled account checked by the database on every request.

## Tasks

- [x] **1.** Tests that try to get in, first: codes, registering, the flags nobody may set, a disabled person.
- [x] **2.** Migration (`new-migration`): `profiles` with its trigger and backfill, `invite_codes`, `password_resets`, `is_active()`, `may_ask()`, taking and giving back a code, the restrictive policy on every table.
- [x] **3.** `/register`, `src/server/register.ts`, the link from login, `src/proxy.ts`.
- [x] **4.** `/people`: codes and people, with the Ask switch, Reset password and Disable. `/reset/[token]`.
- [x] **5.** Settings: username and change password.
- [x] **6.** A disabled person is refused everywhere the secret key is used, and signed out when they next open the app.

## Not in this session

- Letting people make series (session 19)
- Sharing

## Watch out for

- Restrictive policies are easy to forget on a later table: make the grid fail for a table without one.
- A definer function skips row-level security. Look at every one that exists.
- Email invitations by non-admins can't happen yet, because only the admin owns series. Still add the policy now, with its test.
- The admin never reads anyone's series, notes or files.

## Done when

- Register with a code at phone size, sign out, sign in
- The admin disables that account while it is open in another browser, and its next action gets nothing
- `pnpm check` and `pnpm e2e` pass

## Outcome

Built:

- Migration `20261230130000_people.sql`: `profiles` (trigger on `auth.users`, backfill), `invite_codes`, `password_resets`, `is_active()`, `may_ask()`, `take_code`, `give_back_code`, `account_exists`; `is_active()` in every definer's function signed-in people call (`owns_*`, `can_view_*`, `is_app_owner`, `is_shown_notes`, `answer_question`) and in `accept_invitation`; the restrictive policy `only while active` on every table. `20261230150000_…` makes inviting by email need `is_app_owner()`.
- `src/server/register.ts`, `people.ts` (actions), `people-rows.ts` (lists), `reset.ts`, `account.ts`; `isActive`, `mayAsk`, `currentUsername` in `person.ts`; `src/lib/people/` (code, username, password rules; `join.ts` uses the password rule too).
- Screens: `/register` (linked from login as "I have a code"), `/people` (admin only, reached from Settings), `/reset/[token]`, Settings → Account (username, change password). `/signed-out` signs out a disabled account; `src/proxy.ts` leaves `/register`, `/reset/…` and `/signed-out` open.
- Disabled accounts are refused in the upload ticket, `ownerOfToken` (MCP), joining and Ask; Ask also needs `may_ask()` before Google.

Done when, as checked:

- Register with a code at phone size, sign out, sign in: `tests/e2e/accounts.spec.ts`, run in both projects, twice over.
- The admin disables an account open in another browser, and its next action gets nothing: same file; the open page's next navigation lands on the login page with the reason, and signing in is refused. The database side (a valid token reads and writes nothing) is `tests/db/disabled.test.ts` and the `disabled` kind in `share-grid.test.ts`.
- `pnpm check` (461 unit, 1068 database) and `pnpm e2e` (327 passed, 7 skipped on purpose) pass.
- `verify-ui`: `/register`, `/reset/…`, `/login?disabled=1`, `/people` and Settings, at 390 and 1280, light and dark; no console errors, nothing sideways. Axe runs on all of them (`accessibility.spec.ts`).

Left out: the browser test from a code to a first uploaded episode (D157), because only the admin can make series until session 19. At the start, `share.spec.ts:120` failed once in the baseline run (a page with the old and the new empty state at once); it passed in every later run.
