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

- [ ] **1.** Tests first: a lowered limit in the browser tests, cancel halfway, parts that aren't the person's own.
- [ ] **2.** Convert and split in a worker (`src/lib/uploads/`) with Mediabunny, as D149 and spec 09 say: one conversion per part with `trim`, into the origin private file system, 1.5 Mbit/s H.264 and 96 kbit/s AAC, at most 720 lines. Refuse when a track would be left out (D150).
- [ ] **3.** The upload queue handles one episode in several parts, with progress and Cancel.
- [ ] **4.** Messages: the tab must stay open; a browser that can't convert gets the laptop command.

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

_Written by this session as it finishes._
