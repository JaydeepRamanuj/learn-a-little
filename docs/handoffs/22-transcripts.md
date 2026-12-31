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

- [x] **1.** Tests first: subtitle files, ownership, `may_ask()`.
- [x] **2.** Add a subtitle file in the Transcript tab.
- [x] **3.** Transcribe button and preparing for questions, after reading the current limits of Vercel and Gemini.
- [x] **4.** Empty tabs say the right thing to the admin and to others.
- [x] **5.** Run `phase-check` for phase 8.

## Not in this session

- Editing lines of a transcript

## Watch out for

- Google is never asked before the server has checked who is asking and that the episode is theirs.
- No key yet means: built against recorded replies, and listed as unproven.

## Done when

- A person without Ask adds an `.srt` file and reads along
- Phase 8's "Done when" is walked through

## Outcome

Built (D176 to D179):

- **Database:** `save_transcript(p_episode_id, p_segments)` and `save_chunks(p_episode_id, p_transcript_at, p_chunks)`, functions with definer's rights for signed-in people. They take the person from the token and call `replace_transcript` and `replace_chunks`. `save_chunks` also asks `may_ask()`. Migration `20261230200000_transcripts_from_the_app.sql`.
- **Subtitle file:** the empty Transcript tab of one's own episode has **Add a subtitle file** (`.srt`, `.vtt`, up to 2 MB). The text goes to the action `addSubtitles` in `src/server/transcribing.ts`, which reads it with `readSubtitles` and checks it with `fitLines` (`src/lib/transcript/fit.ts`, now shared with `pnpm transcribe`). Server actions take up to 4 MB (`next.config.ts`).
- **Transcribe**, only with `may_ask()`: `src/lib/transcript/sound.worker.ts` takes the sound out of each part with Mediabunny, in pieces of at most 10 minutes (`planPieces`), as mono Opus in Ogg at 32 kbit/s. `listen.ts` sends each piece to `POST /api/transcribe` and keeps the lines of finished pieces in `localStorage`, so "Go on transcribing (n of m done)" or "Start again" follow a stop. The route checks the person, Ask, the size and type, and that the episode is theirs, all before Google is asked. It then calls `listenTo` (`src/lib/gemini/transcribe.ts`: Files API, `gemini-transcribe-1` in the background, polling up to 240 seconds, `maxDuration` 300), and returns lines at their place in the episode. At the end the page saves all lines with `saveTranscribed`.
- **Preparing for questions:** after either kind of save, an owner who may ask has the transcript prepared in the same action. The Ask tab's **Prepare for questions** goes through the episodes listed in `askable().unready` with `prepareForQuestions`.
- **Wording:** laptop commands show only for the admin, below the buttons ("Or on your laptop:"). Others are told to use the Transcript tab, or that the owner of the series can add a transcript.
- Limits read on 30 December 2026: Vercel Hobby allows 300 seconds and request bodies of 4.5 MB. Gemini transcription takes up to 8 hours, and lists Ogg and Opus among its kinds of sound.

### Phase 8 check

| Behaviour | Checked how | Result |
|---|---|---|
| A video over the limit becomes several parts, one episode, that plays through | `large-uploads.spec.ts` (session 21), in this session's full runs | passes |
| Cancel halfway leaves no episode | `large-uploads.spec.ts` "cancelled halfway…" | passes |
| Nobody saves parts that aren't their own pending uploads | `tests/db/library.test.ts` "in parts are refused whole…" | passes |
| Subtitle file: good, broken, huge, someone else's episode | `tests/db/transcribe-in-app.test.ts`; `transcript-add.spec.ts` (wrong kind, no times, too late, over 1 MB, reading along past a join) | passes; the over-1 MB test failed without the new body limit |
| Transcribe and prepare refused without `may_ask()`, before Google | db test counts Google's requests: none. Removing either check makes it fail | passes |
| Gemini from recorded replies | `tests/helpers/transcribe-replies.ts`, shared with the script's unit tests | passes |
| Stopped run goes on, or starts again, without doubling | `transcript-add.spec.ts`, two tests; the database holds 2 lines after each | passes |
| Sound taken out in a worker, also with the service worker in control (D175) | `transcript-add.spec.ts`, with the sound checked as Ogg in the request | passes in Chromium |
| Empty tabs say the right thing to the admin and to others | `ask.spec.ts` (admin and a person with Ask who isn't admin); `transcript-add.spec.ts` (viewer of a public series, guest) | passes |
| "Done when": a person without Ask adds an `.srt` and reads along | `transcript-add.spec.ts`, phone and laptop | passes |
| Phase 8 "Done when": video over 100 MB and a transcript with the app only | in Chromium at the tests' 15 MB limit (session 21) and above. 100 MB to the real Cloudinary, and Gemini, need deployment and a key | not proven live |
| `pnpm test:live` | `GEMINI_API_KEY` missing | not run |
| Screens | `verify-ui`: empty Transcript tab, while listening, and the Ask tab, at 390 and 1280 px, light and dark, with a long Devanagari title; no sideways scrolling, no console errors | looked right |
| `code-review` (medium) | Five findings, all fixed: body limit, an uncaught lost connection, one time limit for all embedding requests, Stop didn't stop the server, an unhelpful message for an impossible save | fixed |
| `security-review` | Only this session's diff | nothing found |

Left out: replacing or editing an existing transcript (backlog). Whether `gemini-transcribe-1` accepts Opus in Ogg is unproven until there is a key. `pnpm e2e`: 353 passed and 7 skipped in 9.4 minutes here, so no slower than before.
