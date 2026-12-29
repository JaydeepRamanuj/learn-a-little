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

- [x] **1.** Storage meter with 6-hour cache, warning at 80%, and the last value with its age when the provider fails. Tests with a fixed clock.
- [x] **2.** `GET /api/cron/daily` and `vercel.json`. Tests: no secret, wrong secret, one step failing, a retry that succeeds, counts returned.
- [x] **3.** Settings page: storage, theme, time zone. Only what works.
- [x] **4.** Manifest and icons. Check installability in the browser.
- [x] **5.** Add episodes warns before an upload would pass 80%.
- [x] **6.** Run `phase-check` for phase 1.

## Not in this session

- A service worker (phase 4)

## Watch out for

- The usage report's field names differ by plan type. Parse it with care and test a recorded response.
- A daily job that throws on the first bad row never reaches the rest.

## Done when

- Phase 1's "Done when" is walked through on both sizes, and the result is in the Outcome
- Every phase 1 behaviour has a test or a recorded decision

## Outcome

**Built**

- `storageReport()` and `storageRoom()` in `src/server/storage-usage.ts`: the provider's report, kept 6 hours. When the provider fails or takes over 3 seconds, the last report with its age.
- `GET /api/cron/daily` (`src/server/daily.ts`), and `vercel.json` with one run a day.
- `/settings`: storage, theme, time zone. shadcn's Combobox and InputGroup were added.
- Manifest, icons, and the colour of the bar above the installed app.
- "Add episodes" asks before an upload would pass 80% (`src/components/uploads/room.ts`, D47).

**Phase 1's "Done when"**, walked through with one new account, from login on:

| Behaviour | Checked how | Result |
|---|---|---|
| A series is made and a video uploaded in the browser | by script in a real browser, phone size, Devanagari title | works |
| `pnpm ingest` adds a second video; a second run skips it | the real command, local storage | works |
| Laptop stops at 4.5 s, the phone goes on from there | laptop size, then phone size | 4.5 s |
| Phone leaves at 9.4 s, the laptop goes on from there | phone size, then laptop size | 9.2 s |
| Errors in the console | both, all the way | none |

**Phase check**

| Behaviour | Checked how | Result |
|---|---|---|
| Foundation: shell, login, `next`, access, owner's account | `shell`, `login` (browser), `every-table`, `owner-create` (database) | covered |
| Storage: both drivers, tickets, claims, clean-up | `storage-*` (unit), `uploads` (database), `pnpm test:live` run again: 23 of 23 | covered, also live |
| Library: order, slugs, uploads, origin details | `library`, `episodes` (database), `upload-queue`, `file-names`, `slug` (unit), `library` (browser) | covered |
| Player: joins, resuming, two devices, countdown, shortcuts, audio | `player`, `watch` (browser), `progress`, `watch` (database), `timeline`, `watch-rules`, `progress-saver` (unit) | covered |
| Laptop script | `ingest*` (database), `ingest-plan` (unit), `ingest` (browser, live) | covered |
| Storage meter, age, 80% | `storage-usage` (database, fixed clock), `storage-room` (unit), `settings` (browser) | covered |
| Daily job: no or wrong secret, a failing step, a retry, counts | `daily` (database), `install` (browser) | covered |
| Installable | `install` (browser): Chromium finds no problem, and does with a broken manifest | covered; not tried on a real phone |
| Security review of the whole phase | read by hand, without subagents, as `CLAUDE.md` asks | nothing found |
| Code review of this session | six findings, all real, all fixed. Five have a test; the page crash on an unknown time zone is tested in the rule, not in the page | fixed |

Settings and the question in "Add episodes" were looked at on phone and laptop size, light and dark.

**Left out, or not tried**

- `pnpm ingest` gives no warning about space. It is in the backlog.
- "Pause while typing" comes with the notes in session 07.
- The text shown when the provider is away was tested as data, not looked at in a browser.
- Real iPhone and Android: see the table in `docs/memory.md`.
