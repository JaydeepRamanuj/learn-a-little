# Handoff 21: large uploads

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A video over 100 MB can be added in the browser.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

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
