# Handoff 22c: the rest of the polish

**Spec:** [`10-phase-9-polish.md`](../specs/10-phase-9-polish.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Install the app, give series and episodes pictures, and use tidier pages that say when they are busy.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

## Tasks

- [ ] **1.** Install card and Settings entry.
- [ ] **2.** Change and remove pictures of one's own series and episodes, with access tests first.
- [ ] **3.** Series actions in a menu on phones; episode rows line up; no scrollbar under tabs.
- [ ] **4.** Sign out asks first.
- [ ] **5.** Spinners on everything that waits.
- [ ] **6.** Run `phase-check` for phase 9.

## Not in this session

- Cropping or editing pictures

## Watch out for

- The install prompt exists only in some browsers, and only when they decide. Test with a made-up event.
- Sign out clears the device (D122, D140). The one dialog must keep that warning.
- Look for every pending state, not only the ones that already say "Saving…".

## Done when

- Phase 9's "Done when" is walked through
- `pnpm check` and `pnpm e2e` pass, and GitHub is green

## Outcome

_Written by this session as it finishes._
