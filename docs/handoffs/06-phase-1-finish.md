# Handoff 06: phase 1 finish

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Phase 1 is complete: the free plan is watched, failed deletes are cleaned up, and the app installs on a phone.

## State when you arrive

_Written by the session before this one._ Session 03: the warning in task 5 belongs in `src/components/uploads/add-episodes-dialog.tsx`, before `queue.add`.

## Tasks

- [ ] **1.** Storage meter with 6-hour cache, warning at 80%, and the last value with its age when the provider fails. Tests with a fixed clock.
- [ ] **2.** `GET /api/cron/daily` and `vercel.json`. Tests: no secret, wrong secret, one step failing, a retry that succeeds, counts returned.
- [ ] **3.** Settings page: storage, theme, time zone. Only what works.
- [ ] **4.** Manifest and icons. Check installability in the browser.
- [ ] **5.** Add episodes warns before an upload would pass 80%.
- [ ] **6.** Run `phase-check` for phase 1.

## Not in this session

- A service worker (phase 4)

## Watch out for

- The usage report's field names differ by plan type. Parse it with care and test a recorded response.
- A daily job that throws on the first bad row never reaches the rest.

## Done when

- Phase 1's "Done when" is walked through on both sizes, and the result is in the Outcome
- Every phase 1 behaviour has a test or a recorded decision

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
