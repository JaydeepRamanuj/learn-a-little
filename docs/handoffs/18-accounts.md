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

- [ ] **1.** Tests that try to get in, first: codes, registering, the flags nobody may set, a disabled person.
- [ ] **2.** Migration (`new-migration`): `profiles` with its trigger and backfill, `invite_codes`, `password_resets`, `is_active()`, `may_ask()`, taking and giving back a code, the restrictive policy on every table.
- [ ] **3.** `/register`, `src/server/register.ts`, the link from login, `src/proxy.ts`.
- [ ] **4.** `/people`: codes and people, with the Ask switch, Reset password and Disable. `/reset/[token]`.
- [ ] **5.** Settings: username and change password.
- [ ] **6.** A disabled person is refused everywhere the secret key is used, and signed out when they next open the app.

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

_Written by this session as it finishes._
