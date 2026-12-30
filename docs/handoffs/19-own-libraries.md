# Handoff 19: own libraries

**Spec:** [`07-phase-6-people.md`](../specs/07-phase-6-people.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Each person makes and fills their own series and sees only their own.

## State when you arrive

- Session 18 added accounts: `profiles` (username, `can_ask`, `disabled_at`), invite codes, password resets, `/register`, `/people`, `/reset/[token]`, Settings → Account. Read its Outcome and D151 to D158.
- `is_app_owner()` still means both "admin" and "has a library". Every table has the restrictive policy `only while active`; a new table must get it too, or `every-table.test.ts` fails. A new definer's function that signed-in people call must ask `public.is_active()` (a test reads the source).
- `src/server/person.ts` has `isAppOwner()`, `isActive()`, `mayAsk()`, `currentUsername()`. `askSeries` already refuses without `may_ask()` (`NOT_SWITCHED_ON` in `src/server/ask.ts`); the Ask tab doesn't hide yet.
- In tests, `createPerson` makes an app owner (admin) and `createGuest` someone without a library. A test of a person with a series but not admin makes them with `createPerson`, then sets `user_settings.is_owner` to false with the admin client (see the end of `tests/db/ask.test.ts` and `people.test.ts`).
- Inviting by email already needs `is_app_owner()`; that stays (spec).
- Add the browser test "from a code to a first uploaded episode, at phone size" (D157) once people can make series: `tests/e2e/accounts.spec.ts` has the first half.
- `pnpm check` and `pnpm e2e` pass (327 passed, 7 skipped).

## Tasks

- [ ] **1.** Grid tests for two people with full libraries, MCP, export, search and offline included.
- [ ] **2.** Migration: series, tags, usage, tokens and uploads move from `is_app_owner()` as the spec says; series addresses unique.
- [ ] **3.** Server and screens: replace `isAppOwner()` where it means "has a library"; review and quiz open to everyone.
- [ ] **4.** Addresses with endings, in the app and in `pnpm ingest`.
- [ ] **5.** Ask only with `may_ask()`, in the server and the tab.
- [ ] **6.** Run `phase-check` for phase 6.

## Not in this session

- Sharing by username, public series, Discover
- Large files

## Watch out for

- `getSeries` picks by address and prefers one's own. With unique addresses that can go.
- Storage report and warnings cover the whole Cloudinary account: admin only.
- The empty states that told the owner to run a script are wrong for other people. Say what they can do now.

## Done when

- A second person adds a series and an episode in the browser, and the first sees neither
- Phase 6's "Done when" is walked through

## Outcome

_Written by this session as it finishes._
