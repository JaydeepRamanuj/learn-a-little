# Handoff 04: player

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Open the app and be watching where you left off in one or two taps.

## State when you arrive

_Written by the session before this one._

## Tasks

- [ ] **1.** Finish `PlayerController`: preload at 20 seconds, fast repeated seeks, speed kept across parts, errors with a fresh URL on retry. Unit tests with fake media elements.
- [ ] **2.** Watch page layout for phone and laptop, with timeline (drag, tap, arrow keys, proper slider role), controls, speed Select.
- [ ] **3.** Progress saver as plain TypeScript with tests: every 10 seconds, pause, seek, hidden page, failed save. `POST /api/progress` for normal and beacon saves, with watch time.
- [ ] **4.** Resume, `?t=`, completion at 90% by playback, finish and mark as not finished.
- [ ] **5.** Next-episode countdown with cancel and play now. End of series.
- [ ] **6.** Audio episodes and Media Session.
- [ ] **7.** Shortcuts, with a help dialog on `?`.
- [ ] **8.** Library: continue watching hero with every rule in the spec. Progress on series cards and episode rows.

## Not in this session

- Notes, marks and the side panel's tabs
- Search

## Watch out for

- Nothing creates a person's `user_settings` row or fills `timezone` yet, except `pnpm owner:create`, which leaves the time zone empty. Watch time needs the person's own day, so do it here, on first load.
- iPhone needs `playsinline`, allows one playing element at a time, and blocks autoplay on an element the person hasn't started. Start both elements inside the first tap.
- A tab that was asleep may save an old position when it wakes. The database ignores it because of `recorded_at`; test that.
- A slider that sends an update on every movement will flood the server.

## Done when

- Reloading or opening on another browser resumes within 10 seconds of where playback stopped
- Playback crosses a join without the person doing anything
- Every shortcut works, and none fires while typing
- The player tests in the spec pass

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
