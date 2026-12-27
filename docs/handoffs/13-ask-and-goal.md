# Handoff 13: ask and goal

**Spec:** [`05-phase-4-extend.md`](../specs/05-phase-4-extend.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A question about a series gets an answer that shows where it came from, and a week has a gentle target.

## State when you arrive

Phase 3 is done: quizzes, review and the count of what is due work. `GEMINI_API_KEY` was still missing in session 12, so nothing about Gemini is proven except its refusal of a wrong key.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. A Gemini key now: `pnpm test:live`, and record the result in `docs/memory.md`.

What there is:

- `scripts/transcribe/gemini.ts` talks to Gemini with `fetch`, without its SDK (D80), and stops at answers it doesn't know (D81). It waits when the free limit is reached; reuse that rather than writing it again. The answering here runs on the server, where nobody can wait for minutes.
- `transcriptLines(supabase, episodeId, ownerId?)` in `src/server/transcript.ts` gives all lines, past the 1,000 rows the API gives at once.
- `replace_transcript` deletes and writes a transcript as a whole. Chunks made from an older one must go with it.
- `today()` in `src/server/questions.ts` is the person's calendar day, and `addDays()` in `src/lib/review` counts calendar days without clock changes. `watch_log` has a `day` and `seconds_watched`; `user_settings.weekly_goal_minutes` exists and nothing uses it yet. The goal counts real time (D16).
- The library page has "Due for review" and "Still unclear" side by side. In the mockup the weekly goal comes last, below the series.
- The series page's tabs are in `src/components/capture/series-capture.tsx`. The Ask tab is the fifth; look at it at 390 px.
- `src/lib/mcp/pages.ts` puts material between two lines with a random code, so that what was said in a video isn't taken for an instruction. Do the same for what is sent to Gemini.
- To open a moment: `/watch/<episode>?t=<seconds>`, or `goHere()` when that episode is open.

## Tasks

- [x] **1.** Migration: `vector` extension, `transcript_chunks`, matching function that runs as the caller. Access tests first.
- [x] **2.** Chunking with tests. `pnpm embed`, and embedding after `pnpm transcribe`.
- [x] **3.** Read the current Gemini embedding and answer docs. Answering on the server with recorded responses in tests.
- [x] **4.** Checking of cited chunks; "doesn't cover that".
- [x] **5.** Ask tab, with recent questions kept on the device.
- [x] **6.** Weekly goal in Settings and on the library.
- [x] **7.** If a key is set: embed one series, ask one covered and one uncovered question, record both. _No key was set, so nothing was asked for real. `tests/live/ask.test.ts` does it as soon as there is one._

## Not in this session

- Answers that use anything outside the series

## Watch out for

- Several texts in one embedding request may come back as one combined vector.
- Free API limits are low. Say so kindly when they are hit.
- Choose the distance limit from real examples if a key exists; otherwise record it as a guess.

## Done when

- Every shown answer has at least one moment that opens at the right time
- An uncovered question says so
- The weekly bar is right across a Sunday night

## Outcome

**Built**

- `transcript_chunks`, `replace_chunks` (secret key only) and `match_chunks` (runs as the caller). Only the owner of a series can read its pieces. A new transcript takes the old pieces along.
- `chunksOf()` in `src/lib/transcript/chunks.ts`; `pnpm embed`; `pnpm transcribe` makes what it heard ready by itself, but not a file given with `--srt`, because that promise is that nothing goes to Google.
- `src/lib/gemini`: vectors, and answers from given pieces. `src/server/ask.ts` and `POST /api/ask`: one try, 40 seconds, a plain message for each thing that can go wrong.
- The Ask tab, with the last 20 questions and answers on the device, and what is missing with the command for it.
- The weekly goal in Settings and at the bottom of the library.

**"Done when", checked**

- _Every shown answer has at least one moment that opens at the right time:_ numbers that weren't given are dropped, and an answer without any is shown as not covered (`tests/unit/ask-gemini.test.ts`, `tests/db/ask.test.ts`). In a browser, at both sizes, pressing a moment opened that episode at that second (`tests/e2e/ask.spec.ts`). Answers kept on the device lose the moments of deleted episodes.
- _An uncovered question says so:_ both ways, when the model says so and when nothing is near enough. With Google's answers written by hand, not real ones.
- _The weekly bar is right across a Sunday night:_ one second before and at midnight in Kolkata, against the real database (`tests/db/week.test.ts`), and for New York in `tests/unit/week.test.ts`.

**By hand:** screenshots of the Ask tab, the library and Settings at both sizes in light and dark, beside the mockup; the app without a key; `pnpm embed` against the real Google with a wrong key, which was refused in plain words. `pnpm test:live`: Cloudinary passed, the two tests for Gemini were skipped.

**Not proven:** no real vector and no real answer has been seen. The distance limit of 0.6 (`TOO_FAR` in `src/server/ask.ts`) is a guess.
