# Handoff 03: library

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The owner can build their library from the browser: series, episodes, uploads and where each video came from.

## State when you arrive

Sign-in, the shell with an empty library and the phase 1 schema (session 01), and storage, upload tickets and a player without a page (session 02). There are no server functions or screens for series and episodes yet.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

What you will use:

- `POST /api/uploads/ticket` with `{ kind, contentType, bytes }`. 201 gives `{ storageId, url, fields }`: send all fields and then the file as `file`, as multipart form data, to `url`. Use `XMLHttpRequest` for progress. 400 and 401 give `{ message }`, ready to show.
- `confirmUpload(ownerId, storageId, kind)` in `src/server/uploads.ts` gives a `Result<AssetInfo>`. Call it for every file (parts, poster, cover) before saving, and pass **its** duration and bytes to `create_episode`. A kind that differs from the one asked for is already refused. Saving claims the file; there is nothing to clear up.
- `processDueDeletions(ownerId)` in the same file: call it after deleting a series or episode, or replacing a cover. The database has already queued the files. It doesn't throw when a file fails, but writes that down for the daily job. Next.js `after()` fits, so that the person doesn't wait.
- `storage.playbackUrl(id)` from `@/lib/storage`, on the server only, after reading the row as the signed-in person.
- In browser code import `LIMITS`, `limitFor` and the types from `@/lib/storage/types`. `@/lib/storage` itself is `server-only`.
- `formatTime` and `totalDuration` in `@/lib/timeline`.
- `tests/helpers/media.ts` makes videos, audio and images with ffmpeg. In a browser test, `createLocalDriver('.local-storage')` reaches the files the app stored; see `tests/e2e/uploads.spec.ts`.

Surprises:

- `createUploadTicket` accepts the content types in `src/lib/storage/formats.ts`. A phone that gives an empty type gets "can't be added", so work the type out from the file name first. `contentTypeOf(kind, name)` in that file does it and is safe in the browser.
- An `.m4a` or `.mov` that is plain MP4 inside is fine. An `.mp4` without a picture is reported as audio, so uploading it as a video is refused.
- A ticket works for one hour with Cloudinary. Ask for it when a file's turn comes, not for the whole queue at once.
- The provider refuses a file whose content is wrong with 400 and `{ error: { message } }`. That text is not written for people.
- With the local driver, uploads skip `src/proxy.ts`, because Next.js cuts off anything over 10 MB that passes through it.
- For an oversized file in a test, make a sparse one with `truncate`.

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
