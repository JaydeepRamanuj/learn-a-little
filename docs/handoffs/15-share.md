# Handoff 15: share

**Spec:** [`06-phase-5-share.md`](../specs/06-phase-5-share.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

One other person can watch one series and keep their own notes, and sees nothing else.

## State when you arrive

_Written by the session before this one. Session 06 left the note below._

- The storage report (`/settings`, `/api/storage-usage`) covers the owner's whole Cloudinary account, and anyone signed in can ask for it. Give it to the owner of the app only.
- Session 11: the Claude section in Settings and `makeToken()` are open to anyone signed in. Invited people don't get MCP (D17): hide the section, and refuse in the action and the insert policy of `mcp_tokens`. The tools themselves already filter by the owner of the episode, and `tests/db/mcp.test.ts` tries with rows of a second person on the same episode.
- Session 13: hide the Ask tab from invited people (D17). Their questions are already refused before Google is asked, because `transcript_chunks` is readable for the owner only. The weekly goal and `watch_log` belong to the person watching, so they need nothing.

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
