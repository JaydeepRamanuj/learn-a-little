# Handoff 06: phase 1 finish

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Phase 1 is complete: the free plan is watched, failed deletes are cleaned up, and the app installs on a phone.

## State when you arrive

Everything in phase 1 works except what this handoff lists: library, uploads in the browser, the player, and the laptop script (session 05).

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

- `storage.usage()` gives `StorageUsage` for both drivers. The table `storage_usage` (owner, payload, fetched_at) exists with its policies, and nothing uses it yet.
- `processDueDeletions()` in `src/server/uploads.ts` without an owner does everyone's due files, writes down failures and goes on after one. The daily job calls it. `CRON_SECRET` is already in `src/lib/env.ts`, optional.
- The warning in task 5 belongs in `src/components/uploads/add-episodes-dialog.tsx`, before `queue.add`. The laptop script gives no such warning; if the check is easy to share, `scripts/ingest.ts` can print it before it starts.
- `currentSettings()` in `src/server/person.ts` has the time zone and speed. The time zone is filled in once, from the browser (D41), so Settings is the only way to change it. `src/server/settings.ts` is where the action goes.
- Theme: `src/components/shell/theme-switch.tsx`. Navigation lists only screens that exist: add Settings in `src/components/shell/navigation.tsx`.
- For `phase-check`: point 2 of "Review focus" in `docs/plan.md` is now covered by the test "a laptop left behind…" in `tests/e2e/watch.spec.ts`. It takes about 25 seconds, because a tab may wait 10 seconds before it saves.
- Helpers for watching in a browser test are in `tests/e2e/watching.ts`. A page may or may not start by itself; use `openPaused` and tap Play when it matters.
- Don't run `pnpm test:db` beside `pnpm e2e` with more than 4 workers. The script's tests encode video.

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
