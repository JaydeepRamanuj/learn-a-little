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

- [ ] **1.** Grid tests first: public viewer and saver, public and private.
- [ ] **2.** Migration: `visibility`, `series_saves`, nullable `invited_email`, `can_view_series`, `in_my_library`, `share_with`, `leave_series`, email invitations for the admin only, `search_all`.
- [ ] **3.** Share dialog: usernames, Everyone with its warning, the admin's email links.
- [ ] **4.** `/discover`, Add to my library, Remove, Leave; library order.
- [ ] **5.** Downloads and delete warnings for viewers who aren't invited by email.
- [ ] **6.** Run `phase-check` for phase 7.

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

_Written by this session as it finishes._
