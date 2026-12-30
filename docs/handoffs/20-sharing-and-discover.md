# Handoff 20: sharing and Discover

**Spec:** [`08-phase-7-sharing.md`](../specs/08-phase-7-sharing.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A series can be shared by username or with everyone, and found.

## State when you arrive

- Session 19 gave everyone a library (Outcome of handoff 19, D159 to D163). `is_app_owner()` / `isAppOwner()` now means only the admin. Adding series, tags and tokens needs only one's own `owner_id`; everything inside a series still goes through `owns_series` and `can_view_series`.
- Series addresses are unique (`series_slug_key`), so `getSeries(slug)` uses `maybeSingle()`. New ones come from `newSlug(title)` in `src/lib/library/slug.ts`.
- The Share button is hidden for non-admins (`runsApp` in `src/app/(app)/series/[slug]/page.tsx`), because inviting by email needs `is_app_owner()`. Sharing by username is what opens it to everyone; remove that condition then.
- `askable()` (`src/server/ask.ts`) returns null without `may_ask()`; `Askable.runsApp` tells the tab whether to show laptop commands. `UploadsProvider` and `Watch` take `runsApp` too.
- Tests: `tests/db/two-libraries.test.ts` has two people who aren't the admin and the admin, each with a full library (`makeEverything(person, asAdmin)`; cases marked `adminOnly` are skipped for others). Add a public series there and check it is visible only through Discover, never in `listSeries` or search. `share-grid.test.ts` has `OWN_LIBRARY` for tables everyone keeps rows of.
- A person made with `createGuest` has no `user_settings` row until they change a setting; insert one with `upsert(…, { ignoreDuplicates: true })` when a test needs it.
- `capture.spec.ts:296` failed once at phone size (a toast over a button) and passed alone; watch it.
- `pnpm check` and `pnpm e2e` pass (326 passed, 7 skipped, plus that one).

## Tasks

- [x] **1.** Grid tests first: public viewer and saver, public and private.
- [x] **2.** Migration: `visibility`, `series_saves`, nullable `invited_email`, `can_view_series`, `in_my_library`, `share_with`, `leave_series`, email invitations for the admin only, `search_all`.
- [x] **3.** Share dialog: usernames, Everyone with its warning, the admin's email links.
- [x] **4.** `/discover`, Add to my library, Remove, Leave; library order.
- [x] **5.** Downloads and delete warnings for viewers who aren't invited by email.
- [x] **6.** Run `phase-check` for phase 7.

## Not in this session

- Editing together
- Anything for people without an account

## Watch out for

- `listSeries` reads whatever row-level security allows, which will include every public series. It must ask for the library only. So must search.
- A username share must not leak an email through any column, function or error.

## Done when

- Two browsers: share by name, then by public, then private again, and see it appear and go
- Phase 7's "Done when" is walked through

## Outcome

Phase 7 is built: a series can be shared with a person by username, by anyone who owns it, or with everyone who has an account, and found in Discover. Phase check done.

**Built**

- Migration `20261230180000_sharing_by_username_and_with_everyone.sql`: `series.visibility` and `public_since` (trigger), `series_saves`, nullable `invited_email` and `token_hash` on `series_members` (null together; a row has an address or a person), `can_view_series` with the public branch, `in_my_library`, `my_library()` (the library, own first), `discover_series(p_query, p_offset)`, `share_with`, `leave_series`, `others_keep_notes`, and `search_all` limited to the library. Correcting migration `20261230190000_one_reason_in_a_library.sql` after code review (D165, D166).
- Server: `src/server/discover.ts` (`discover`, `PAGE`), `src/server/saves.ts` (`addToLibrary`, `removeFromLibrary`, `leaveSeries`), `shareWith`, `findPeople`, `shareWithEveryone` in `share.ts`; `invite` refuses non-admins itself. `listSeries` reads `my_library()` and gives `sharer`; `getSeries` gives `relation` (`own`, `shared`, `saved`, `visiting`), `isPublic`, `sharer`. `membersOf` gives `username`; `othersKeepNotes` replaces `wasShared`.
- Screens: share dialog for every owner (username Combobox that shares at once, Everyone switch that asks first, email links for the admin only); `/discover` in the top bar and the dock; library with "Shared with you"; series page with "Shared with you by …" / "Shared with everyone by …" and Add to my library, Remove from my library or Leave.
- Fixed on the way: the login page said twice that an account is turned off (the phone failure in the baseline run).

**Phase 7 check**

| Behaviour | Checked how | Result |
|---|---|---|
| Visibility changed only by the owner | `share-by-name.test.ts` (action, a non-owner), grid "can't change" | ✓ |
| Saves: own rows, only a series one may watch and doesn't own, once | grid (`series_saves` for all kinds, both visibilities), `two-libraries.test.ts` | ✓ |
| Public viewer and saver in the grid, public and private | `share-grid.test.ts`, 7 kinds × 2; loosening `in_my_library` and the save policy by hand failed 21 and 37 tests | ✓ |
| A public series is in nobody's library or search until added | `two-libraries.test.ts` (listSeries, search) and grid (`my_library`, `search_all`) | ✓ |
| Private again: gone from library, search, Discover, downloads and signed addresses; saves and notes kept and back when public | `two-libraries.test.ts` (`/api/offline` copies too), grid note test, browser test | ✓ |
| Library order: own first in their order, then others; only own reordered | `my_library()`, `two-libraries.test.ts`, page sections | ✓ (others by title, D164) |
| `share_with` by a non-owner, unknown, own, disabled username | `share-by-name.test.ts`, grid calls | ✓ |
| Member list never carries an email for a username share | `share-by-name.test.ts` (row and `membersOf`), browser test | ✓ |
| A non-admin can't make an email invitation, app or API | `share-by-name.test.ts` | ✓ |
| Leave, then share again, brings notes back | `share-by-name.test.ts` | ✓ |
| Public viewers never see the owner's notes, marks, tags, quizzes, origin | grid (reads only series, episodes, parts, materials, transcript) | ✓ |
| Deleting warns when anyone else keeps notes | `others_keep_notes` tests, `share.spec.ts` | ✓ |
| Discover: newest shared first, title, sharer, episodes, length; search by title and username; pages of 24 | `discover.test.ts`, `series-length.test.ts`, browser test | ✓ |
| Done when: two browsers share by name, then public, then private, and see it come and go | `tests/e2e/sharing.spec.ts`, phone and laptop | ✓ |
| Phase 7 "Done when": watches and keeps own notes as a public viewer | grid "keeps rows of their own" for notes, progress, marks; playing a shared episode is in `share.spec.ts` | ✓ (playing as a public viewer not done in a browser) |
| Security review and code review (medium) | No security finding. Code review found two real bugs, fixed with tests (D165, D166) | ✓ |
| `verify-ui` | Discover, share dialog and its confirm, library "Shared with you", someone else's series page; 390 and 1280, light and dark, 120-character and Devanagari titles; keyboard and Escape; no console errors or sideways scrolling. Found and fixed: focus lost after sharing by keyboard | ✓ |

`pnpm check` (470 unit, 2403 database), `pnpm e2e` (329 passed, 7 skipped), `pnpm test:live` (25 passed, Gemini skipped: no key). The first GitHub run failed: `episodes.test.ts` read every series it could see, and another file's public series was among them (fixed by naming the owner), and `watch.spec.ts:277` failed once (see handoff 21).

**Left out**

- Editing together and anything for people without an account (not in this session).
- The username list may show a turned-off account; choosing it says the same as an unknown name (D169).
