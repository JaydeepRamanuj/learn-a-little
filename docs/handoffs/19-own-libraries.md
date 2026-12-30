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

- [x] **1.** Grid tests for two people with full libraries, MCP, export, search and offline included.
- [x] **2.** Migration: series, tags, usage, tokens and uploads move from `is_app_owner()` as the spec says; series addresses unique.
- [x] **3.** Server and screens: replace `isAppOwner()` where it means "has a library"; review and quiz open to everyone.
- [x] **4.** Addresses with endings, in the app and in `pnpm ingest`.
- [x] **5.** Ask only with `may_ask()`, in the server and the tab.
- [x] **6.** Run `phase-check` for phase 6.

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

Built:

- Migration `20261230160000_everyone_has_a_library.sql`: adding series, tags and Claude tokens needs only that the row is one's own (and `only while active`); `storage_usage` stays the admin's (D159). `series_slug_key` makes addresses unique across everyone, in place of `(owner_id, slug)`.
- `newSlug` and `findByAddress` in `src/lib/library/slug.ts`: new addresses end in four characters (`physics-k3f9`), in the app and in `pnpm ingest --create`, which prints the whole address. `ingest`, `transcribe` and `embed` find a series by its name without the ending when only one matches (D162). `getSeries` no longer chooses between owners.
- Server and screens: upload tickets, tokens, review and quiz are for everyone; Review is in the navigation for all; New series and Add episodes for all. `isAppOwner()` now means the admin only: storage meter, People, the Share button (D161), and the laptop commands (`runsApp`, D160). `askable()` gives null without `may_ask()`, so the Ask tab isn't drawn. The upload dialog doesn't ask non-admins about storage room (D163).
- Tests: `tests/db/two-libraries.test.ts` (two people who aren't the admin, and the admin, each with a full library: every table, functions, MCP, export, search, device copies; failed before the migration). `share-grid` now expects everyone active to keep series, tags and tokens of their own. `accounts.spec.ts` goes from a code to a first uploaded episode, and the admin sees neither.

Phase 6 check:

| Behaviour | Checked how | Result |
|---|---|---|
| A friend with a code makes an account and a library of their own, and uploads a first episode | `accounts.spec.ts`, phone and laptop | passes |
| The admin manages codes, people, Ask, resets, disabling | `accounts.spec.ts`, `people.test.ts`, `disabled.test.ts` (session 18) | passes |
| Nobody sees anything of anyone else's, the admin included | `two-libraries.test.ts`, `share-grid.test.ts`, `every-table.test.ts`; in the browser, the admin opening the friend's series address gets "not found" | passes |
| Every test the spec lists | mapped one by one: grid and every-table, two libraries, codes (wrong, expired, revoked, used up, last use twice, given back), no account without a code through Supabase, taken username, flags, Ask before Google, reset links, disabled sessions, browser from code to episode | all exist and pass |
| Ask only with `may_ask()`, server and tab | `ask.test.ts` | passes |
| Addresses unique, with endings, found by name in the scripts | `slug.test.ts`, `library.test.ts`, `ingest-command.test.ts` | passes |
| Screens for someone who isn't the admin | `verify-ui`: library (empty and with a 120-character Devanagari series), series, settings, review, at 390 and 1280, light and dark; no console errors, nothing sideways | as intended |
| Security review of phase 6 | read inline (no subagents, CLAUDE.md) | nothing found |

- `pnpm check` (463 unit, 1,406 database) passes. `pnpm e2e`: 326 passed, 7 skipped on purpose, 1 failed once: `capture.spec.ts:296` at phone size, a toast over "Show cleared"; it passed 4 of 4 alone and touches nothing changed here.

Left open:

- `code-review` at medium and `pnpm test:live` weren't run: the owner asked to go on to session 20. Nothing in this session touches Cloudinary or Gemini.
- No test runs `pnpm ingest` for an account that isn't the admin; the scripts never ask for the admin, by reading.
- A member opening `/quiz/<episode>` of a shared episode sees "No quiz yet" (questions are the owner's own). Offline, the transcript command isn't shown even to the admin.
