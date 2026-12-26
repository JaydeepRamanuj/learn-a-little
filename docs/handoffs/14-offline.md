# Handoff 14: offline

**Spec:** [`05-phase-4-extend.md`](../specs/05-phase-4-extend.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

An episode downloaded at home plays on the train, and notes made there come back.

## State when you arrive

_Written by the session before this one._

## Tasks

- [ ] **1.** Service worker with the app shell and `/offline` only. Test that signed URLs and personal pages are never cached.
- [ ] **2.** Download manager over IndexedDB with tests: progress, cancel, failed part, free space.
- [ ] **3.** `/offline` page with the same player.
- [ ] **4.** Queue for notes, marks and progress, with ids from the device. Tests for double sync, refused items and older positions.
- [ ] **5.** Settings: downloads, sizes, remove.
- [ ] **6.** Browser test with the network off, including a seek across a join and a cleared download.
- [ ] **7.** Run `phase-check` for phase 4.

## Not in this session

- Background sync features that only some browsers have

## Watch out for

- Service workers keep old versions alive. Test an update from one build to the next.
- iPhone clears storage that isn't used, and limits it.
- Signing out on a shared device must leave nothing behind.

## Done when

- An episode plays with the network off in a real browser
- A note made offline appears once after reconnecting
- Phase 4's "Done when" is walked through

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
