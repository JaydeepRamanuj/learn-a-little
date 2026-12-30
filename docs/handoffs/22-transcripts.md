# Handoff 22: transcripts in the app

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A transcript can be added without a laptop.

## State when you arrive

- Large videos are done (Outcome of handoff 21, D171 to D175). A file over the limit is offered "Make it smaller", converted in a worker with Mediabunny into parts, sent, and saved once as one episode. Nothing about transcripts changed.
- The browser tests' server takes videos up to 15 MB only (`LOCAL_MEDIA_BYTES`, `tests/e2e/limits.ts`). A test that needs a video "over the limit" pads one (`pad` in `tests/helpers/media.ts`); one that needs the real 100 MB message must not go through that server.
- `saveEpisode` now takes `storageIds: string[]`, not `storageId`.
- The browser tests block the service worker. Anything new that a page loads in a worker, or by an address with `#`, needs a test with `serviceWorkers: 'allow'` too (D175). Taking the sound out of a video in the browser for Transcribe could reuse `src/lib/uploads/shrink.worker.ts`'s way of reading with Mediabunny (`Input`, `BlobSource`, `canEncodeAudio`), and Mediabunny should stay out of the page's own bundle.
- `GEMINI_API_KEY` is still missing here: build against recorded replies, as spec 09 says.
- `pnpm check` and `pnpm e2e` pass (339 passed, 7 skipped). First thing: read spec 09's Transcripts part, `src/lib/transcript`, `scripts/transcribe`, and `replace_transcript` in the migrations, then write the tests of task 1.

## Tasks

- [ ] **1.** Tests first: subtitle files, ownership, `may_ask()`.
- [ ] **2.** Add a subtitle file in the Transcript tab.
- [ ] **3.** Transcribe button and preparing for questions, after reading the current limits of Vercel and Gemini.
- [ ] **4.** Empty tabs say the right thing to the admin and to others.
- [ ] **5.** Run `phase-check` for phase 8.

## Not in this session

- Editing lines of a transcript

## Watch out for

- Google is never asked before the server has checked who is asking and that the episode is theirs.
- No key yet means: built against recorded replies, and listed as unproven.

## Done when

- A person without Ask adds an `.srt` file and reads along
- Phase 8's "Done when" is walked through

## Outcome

_Written by this session as it finishes._
