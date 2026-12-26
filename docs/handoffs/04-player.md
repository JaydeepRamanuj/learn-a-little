# Handoff 04: player

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Open the app and be watching where you left off in one or two taps.

## State when you arrive

_Written by the session before this one. Session 02 left the notes below, because it built the player's core._

- `src/components/player/controller.ts` already does loading ahead, quick seeks, speed across parts, a blocked autoplay, headphones, errors and trying again. `tests/e2e/player.spec.ts` covers these in a real browser, so task 1 is mostly checking.
- It loads nothing until the first `seek` or `play`. Call `seek(savedPosition)` on opening, also for 0, or no picture appears.
- `player.state` is the same object until something changes, so it fits `useSyncExternalStore` together with `subscribe`.
- It sets the `hidden` attribute on the element that is behind. Give both elements the same place on the page, and don't set `hidden` or `src` from React. CSS that sets `display` on them must not undo `hidden`.
- For a fresh address after an error, `destroy()` it and make a new one with the new URLs, then `seek` to the old position.
- A state change to `playing` or `paused` can come from outside (headphones, lock screen). Save progress from the state, not from button clicks.
- `tests/helpers/player-page.ts` reads the time from the picture. Playwright's `evaluate` counts as a tap; use `onOpen` for anything that must happen without one.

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
