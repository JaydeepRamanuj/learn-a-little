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

- [ ] **1.** Migration: `vector` extension, `transcript_chunks`, matching function that runs as the caller. Access tests first.
- [ ] **2.** Chunking with tests. `pnpm embed`, and embedding after `pnpm transcribe`.
- [ ] **3.** Read the current Gemini embedding and answer docs. Answering on the server with recorded responses in tests.
- [ ] **4.** Checking of cited chunks; "doesn't cover that".
- [ ] **5.** Ask tab, with recent questions kept on the device.
- [ ] **6.** Weekly goal in Settings and on the library.
- [ ] **7.** If a key is set: embed one series, ask one covered and one uncovered question, record both.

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

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
