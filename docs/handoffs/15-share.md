# Handoff 15: share

**Spec:** [`06-phase-5-share.md`](../specs/06-phase-5-share.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

One other person can watch one series and keep their own notes, and sees nothing else.

## State when you arrive

Phases 1 to 4 are built. `GEMINI_API_KEY` was still missing in session 14, so asking and transcribing are unproven with the real service. Sharing needs neither.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check`, and `pnpm e2e` after it, not beside it.


- The storage report (`/settings`, `/api/storage-usage`) covers the owner's whole Cloudinary account, and anyone signed in can ask for it. Give it to the owner of the app only.
- Session 11: the Claude section in Settings and `makeToken()` are open to anyone signed in. Invited people don't get MCP (D17): hide the section, and refuse in the action and the insert policy of `mcp_tokens`. The tools themselves already filter by the owner of the episode, and `tests/db/mcp.test.ts` tries with rows of a second person on the same episode.
- Session 13: hide the Ask tab from invited people (D17). Their questions are already refused before Google is asked, because `transcript_chunks` is readable for the owner only. The weekly goal and `watch_log` belong to the person watching, so they need nothing.
- Session 14, downloads:
  - Removing the downloads of someone who was removed already works: at each start `Downloads.refresh()` asks `/api/offline` for all downloaded episodes, and removes those that are missing from the answer. It rests on `getEpisode()` giving null, so on `can_view_series`. It needs a test with a removed member, and nothing else.
  - `GET /api/capture`, `capturedInAll()` and `deviceCopy()` rely on row-level security leaving only the person's own notes. Once members may read the owner's notes, all users of `CAPTURED_COLUMNS` must filter by `owner_id`, or the owner's notes appear as the member's own, get into their downloads, and are sent back.
  - Members may download. Download is in `EpisodeMenu`, which also has what they may not do. The size comes from `episode_parts.bytes`.
  - Something written offline for a series someone was removed from is set aside in Settings ("Couldn't be saved").
  - A page that anyone may open without signing in, such as `/join`, must be left out in `src/proxy.ts`. The service worker needs no change.
  - Signing out goes through `src/components/offline/sign-out.tsx`, which clears the device. A new way to change accounts must do the same (`forgetEverything`).

## Tasks

- [x] **1.** Access tests first, as a grid: five kinds of person, every table, every operation, every function.
- [x] **2.** Migration: `series_members`, wider `can_view_series`, `is_app_owner` on creating series and upload tickets, owner's notes rule.
- [x] **3.** Invitations: create, copy, renew, cancel. `/join/[token]` for new and existing people.
- [x] **4.** Share dialog from the mockup.
- [x] **5.** Viewer version of library, series and watch pages.
- [x] **6.** Removing someone, and removing their downloads.
- [x] **7.** Run `phase-check` for phase 5.

## Not in this session

- Sending email
- Public links

## Watch out for

- Hiding a button isn't access control. The grid test is the real check.
- Functions with definer's rights must check membership themselves.
- Search, export, offline and MCP were written for one owner. Look at each again.

## Done when

- The whole grid passes
- An invited person goes from link to watching at phone size
- Phase 5's "Done when" is walked through

## Outcome

**Built**

- `supabase/migrations/20261227180000_share_a_series.sql`: `series_members`, a wider `can_view_series`, `is_app_owner`, `is_shown_notes`, `read_invitation` and `accept_invitation` (these two for the server only), and stricter rules on notes, marks, progress, series, tags, tokens and storage reports.
- `src/server/share.ts` (invite, new link, remove, show my notes), `src/server/join.ts` (accepting, with or without an account), `src/server/member-rows.ts` (who is invited, what a link is for).
- `/join/[token]`, and "Share" on the page of a series.
- What an invited person sees: no way to add, change, order, tag or delete; no Review, Ask, storage, Claude, saved frames or origin. The owner's notes, when shown, stand in a list of their own.
- `isOwn` on series and episodes, and `isAppOwner()`, decide what a page shows. The database decides what is allowed.

**"Done when"**

- _The whole grid passes:_ `tests/db/share-grid.test.ts`, 325 tests: a member, a removed member, an invited person and a stranger against every table and function the database lists. `every-table.test.ts` does the owner and a signed-out visitor. To be sure they can fail, membership was loosened to anyone with a row (15 failed), and then the rules on series and marks as well.
- _From link to watching at phone size:_ `tests/e2e/share.spec.ts`, at both sizes, from the owner's dialog to a note under a playing video.
- _Phase 5's "Done when":_ the table below.

**Phase check**

| Behaviour | Checked how | Result |
|---|---|---|
| Every table and function, for each kind of person | `share-grid`, `every-table` (database) | right |
| The owner's storage id on a member's row, claimed or waiting | `tests/db/share.test.ts` | refused |
| Owner's notes off and on; owner's unclear moments | `tests/db/share.test.ts`, `tests/e2e/share.spec.ts` | read only while shown; never |
| Shown notes in downloads, search, export, or changed by the reader | `tests/db/share.test.ts` | nowhere, and refused |
| Signed addresses only for rows they can read | `tests/db/share.test.ts` | right |
| Link used twice, expired, renewed, taken back, made up | `tests/db/share.test.ts`, `tests/e2e/share.spec.ts` | the same message; the one who used it goes to the series |
| A double click | both of the above | one account, both answers succeed |
| Many tries at a password | `tests/db/share.test.ts` | stops after 10, for a quarter of an hour |
| An address that differs only in case | `tests/db/share.test.ts` | the same person |
| Words from another series | `tests/db/share.test.ts` | not found |
| A member's notes read by Claude with the owner's token | `tests/db/share.test.ts` | never |
| Removed: access, download, and notes after a new invitation | `tests/db/share.test.ts`, `tests/e2e/share.spec.ts` | gone at once, gone at the next start, back again |

The security review and the code review were done by reading, in this session and without subagents, as `CLAUDE.md` asks; the `code-review` skill itself wasn't run, because session 16 runs it on the whole branch. The security review found nothing. The tests and the reading led to three changes: a double click failed for a new person; pictures of shown notes got into downloads; the link of a new invitation was out of sight on a phone.

Two older browser tests changed. The one about the order of options in a quiz read the page before it was complete; it now waits. The one about dragging episodes scrolls first, because the Share button makes the buttons wrap on a phone and pushed the last episode under the bar.

`pnpm check` and `pnpm e2e` pass, and `pnpm test:live` for Cloudinary. The live tests for Gemini were skipped: there is still no key.

**By hand:** screenshots at both sizes in light and dark of the share dialog with and without a link, `/join` for a new person, a dead link and someone else's, and library, series, notes and watch page of an invited person, with a long Devanagari and English title. No errors in the console, nothing scrolls sideways.

**Left out:** a way to set a new password (backlog). The app never had one; with invited people it is likelier to be missed.

**Not proven:** joining against the hosted Supabase, and anything on a real phone.
