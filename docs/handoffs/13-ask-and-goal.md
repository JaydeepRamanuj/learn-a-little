# Handoff 13: ask and goal

**Spec:** [`05-phase-4-extend.md`](../specs/05-phase-4-extend.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A question about a series gets an answer that shows where it came from, and a week has a gentle target.

## State when you arrive

_Written by the session before this one._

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
