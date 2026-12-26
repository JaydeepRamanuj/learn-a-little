# Handoff 03: library

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The owner can build their library from the browser: series, episodes, uploads and where each video came from.

## State when you arrive

_Written by the session before this one._

## Tasks

- [ ] **1.** Server functions for series: create, edit, delete, reorder, with slug rules. Tests for clashes and titles with no Latin letters.
- [ ] **2.** Library page with series cards and generated covers. Create and edit in a Dialog.
- [ ] **3.** Series page: header, Episodes tab, learning strip component without pins, edit, delete with confirmation.
- [ ] **4.** Reordering by drag, touch and keyboard, saved through the database functions. A failed save puts the order back and says so.
- [ ] **5.** Upload queue as plain TypeScript with tests: two at a time, progress, cancel, retry, natural name order, title from file name, over-limit files never sent.
- [ ] **6.** Add episodes dialog, following the mockup, with poster capture and the `pnpm ingest` hint.
- [ ] **7.** Origin details dialog, copy prompt, apply to all episodes in the series.
- [ ] **8.** Browser tests: upload two small videos and one oversized, close and reopen, reorder, rename, delete a series and see its files gone from storage.

## Not in this session

- Playing videos: rows link to the watch page, which session 04 builds
- The ingest script itself

## Watch out for

- Make the oversized file in the test without writing 100 MB if possible, for example a sparse file.
- Poster capture can fail for codecs the browser can't decode. The upload must go on.
- Phones may give a file no useful name or type.

## Done when

- A series can be made and filled from an empty library, on both sizes
- The upload tests in the spec pass, including a ticket used by another person
- Deleting a series leaves no files behind

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
