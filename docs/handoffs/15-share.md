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

- [ ] **1.** Access tests first, as a grid: five kinds of person, every table, every operation, every function.
- [ ] **2.** Migration: `series_members`, wider `can_view_series`, `is_app_owner` on creating series and upload tickets, owner's notes rule.
- [ ] **3.** Invitations: create, copy, renew, cancel. `/join/[token]` for new and existing people.
- [ ] **4.** Share dialog from the mockup.
- [ ] **5.** Viewer version of library, series and watch pages.
- [ ] **6.** Removing someone, and removing their downloads.
- [ ] **7.** Run `phase-check` for phase 5.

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

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
