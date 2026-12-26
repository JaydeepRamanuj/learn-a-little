# Handoff 10: recap and transcript

**Spec:** [`04-phase-3-remember.md`](../specs/04-phase-3-remember.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The end of an episode asks what was learned, and the words of the video can be read, searched and clicked.

## State when you arrive

_Written by the session before this one._

## Tasks

- [ ] **1.** Recap dialog before the countdown, saved as a note, shown at the start of the next episode.
- [ ] **2.** Migration for `transcript_segments`, with replace-all function. Access tests first.
- [ ] **3.** SRT and VTT import with tests. This makes the rest testable without a key.
- [ ] **4.** Read the current Gemini transcription docs, then `pnpm transcribe`, tested with recorded responses.
- [ ] **5.** Transcript tab: current line, follow, back to now, tap to jump, filter.
- [ ] **6.** Transcripts in search.
- [ ] **7.** If a Gemini key is set: transcribe a short spoken clip and compare the times. Extend `docs/guides/`.

## Not in this session

- Quiz, MCP, embeddings

## Watch out for

- Word times may come back as text to parse. Check the real shape of the response.
- An hour of transcript is hundreds of rows. Keep scrolling smooth.
- Following playback must not fight a person who is scrolling.

## Done when

- A transcript imported from SRT follows playback, and tapping a line lands within a second
- Recap comes before the countdown and shows in the next episode
- The live result is recorded, or left as unproven

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
