# Handoff 21: large uploads

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A video over 100 MB can be added in the browser.

## State when you arrive

- Phase 7 is done (Outcome of handoff 20, D164 to D170). Everyone can own series, share them by username or with everyone, and add others' public series from `/discover`. Nothing about uploads changed: tickets need only one's own `owner_id` (session 19), and the 100 MB limit is where it was.
- Who may watch a series is `can_view_series` (owner, shared by name or invitation, or public with an active owner). What is in a library is `in_my_library`; the library itself is `my_library()`, read by `listSeries`. An upload always goes into one's own series (`owns_series`), so the large-upload work doesn't touch sharing.
- `tests/db/every-table.ts` has a case for every table; a new table fails `every-table.test.ts` and `share-grid.test.ts` until it has one. `somePublicSeries()` there makes one public series per test file. Database test files run side by side and see each other's public series: filter them out where a test reads everything (`withoutPublic`).
- The baseline phone failure in `accounts.spec.ts:142` was the login page showing its notice twice; fixed. `capture.spec.ts:296` didn't fail this time.
- On GitHub, `watch.spec.ts:277` ("every shortcut works…") failed once at laptop size: after Space paused, the Play button didn't show within 5 seconds. Session 20 didn't touch the player and the test passes here. If it fails again, find the race, as memory says about such tests.
- `pnpm check` and `pnpm e2e` pass here (329 passed, 7 skipped). First thing: read D149, D150 and the Outcome of handoff 17, then write the tests of task 1.

## Tasks

- [x] **1.** Tests first: a lowered limit in the browser tests, cancel halfway, parts that aren't the person's own.
- [x] **2.** Convert and split in a worker (`src/lib/uploads/`) with Mediabunny, as D149 and spec 09 say: one conversion per part with `trim`, into the origin private file system, 1.5 Mbit/s H.264 and 96 kbit/s AAC, at most 720 lines. Refuse when a track would be left out (D150).
- [x] **3.** The upload queue handles one episode in several parts, with progress and Cancel.
- [x] **4.** Messages: the tab must stay open; a browser that can't convert gets the laptop command.

## Not in this session

- Transcripts

## Watch out for

- Session 17 said go (D149, D150). Its Outcome has the numbers and what wasn't shown.
- Mediabunny leaves out a track it can't encode or decode, without an error. Check `discardedTracks` before `execute()`.
- Chromium on Linux, the test browser included, has no AAC encoder: the extension (`@mediabunny/aac-encoder`, about 1 MB) is needed there. Import it only when `canEncodeAudio('aac')` is false.
- Playwright's usual context is off the record, so its origin private file system is in memory. A test of memory needs `launchPersistentContext`.
- The local storage driver, serving a file of 90 MB, printed `ERR_INVALID_STATE: Controller is already closed` as an uncaught exception when the browser dropped a range request (`Readable.toWeb` in `serve`). The server went on. Browser tests with large parts will show it; mend it in `src/lib/storage/local.ts` with a test.
- Mediabunny's own sizes: about 750 KB minified. Load it in the worker only.
- Don't hold a whole large file or output in memory.

## Done when

- A file over the (test) limit becomes an episode that plays past every join
- What is unproven on real phones and Safari is in `docs/memory.md`

## Outcome

Built:

- **Planning** (`src/lib/uploads/plan.ts`, pure): `planParts(seconds, limit, { video })` cuts into equal parts of at most the limit's worth at 1.5 Mbit/s + 96 kbit/s, less a tenth; `splitEvenly`, `shorterPart` for a part that came out too large; `heightFor` (at most 720, even, never enlarged); `CannotShrink` with a reason.
- **Worker** (`shrink.worker.ts`, Mediabunny only there): one `Conversion` per part with `trim`, both tracks encoded anew, written with a sync access handle into `shrink-<uuid>/` in the origin private file system (`fastStart: 'reserve'`). Refuses before anything is sent when the file can't be read or a track would be left out (D150). Loads `@mediabunny/aac-encoder` only when `canEncodeAudio('aac')` is false. Waits for `next` before making the following part. `shrink.ts` is the page's side: an async generator for the queue, which reads each part from disk, deletes it when the next is asked for, and stops the worker and clears the folder when cancelled.
- **Queue**: new states `large` (offered, nothing done) and `shrinking`; `queue.shrink(id)`; one file made smaller at a time beside two ordinary sends (D171); `step` says which part is made or sent; progress is of the whole file. `saveEpisode` takes `storageIds` and refuses the whole episode if one part isn't the person's pending upload (D173).
- **Dialog**: "Make it smaller" with what it costs, "Making / Sending part n of m" and a bar, Cancel, the reason it can't be done with the laptop command for the admin or plain advice for others; "Keep this tab open" while one is made smaller; focus stays in the row.
- **Storage**: each driver has `limits`; the local one takes `LOCAL_MEDIA_BYTES` (browser tests: 15 MB, `tests/e2e/limits.ts`) (D172). The local driver reads files with `readPart`, which opens nothing until asked and never touches a closed controller, instead of `Readable.toWeb`.
- **Found by checking by hand:** `new Quality(number)` is not a bit rate (D174); the service worker broke the worker's start (D175); a worker error before the listeners were set was lost.

Checked:

- `pnpm check` and `pnpm e2e` pass: 339 passed, 7 skipped (329 before; 10 new browser tests). No `ERR_INVALID_STATE` in the server's log.
- "A file over the (test) limit becomes an episode that plays past every join": `large-uploads.spec.ts` makes 150 seconds over 15 MB into three parts of 50 seconds, each H.264 and AAC by ffprobe, each under the limit, nothing left in the browser's storage, then plays across both joins, at laptop and phone size. Also by hand: 150 seconds of 640×360 (23 MB) took about 5 seconds.
- Cancel halfway: no episode, parts sent wait in `storage_deletions`, nothing left in the browser. A broken file and a video with AC-3 sound are refused with the reason and the command; without the D150 check the AC-3 one was saved silent (watched it fail).
- Unit tests for planning, the queue's large-file flow and the local driver's lowered limit; database tests for saving in parts and refusing someone else's part.
- `verify-ui` on the Add episodes dialog: 390 and 1280, light and dark, a 120-character Devanagari series title and a long file name, the offer, making, refused and done states; no sideways scroll, no console errors; keyboard: the button, then focus on Cancel, Escape closes and returns focus to Add episodes.
- "What is unproven on real phones and Safari is in `docs/memory.md`": yes, three rows.

On GitHub, `ask.spec.ts:163` failed once at phone size: the Ask tab was pressed before React had taken the page over. `openTab` there now waits for that (`takenOver`).

Left out: going on after a stop from the parts already sent, and making one part while sending the last (backlog). The unit test of a dropped range request passes with the old code too: the crash never showed outside the real server, so it is a test of behaviour, not of that bug.
