# Handoff 10: recap and transcript

**Spec:** [`04-phase-3-remember.md`](../specs/04-phase-3-remember.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The end of an episode asks what was learned, and the words of the video can be read, searched and clicked.

## State when you arrive

Phase 2 is done: notes, unclear moments, saved frames, materials, tags, search and export.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. `GEMINI_API_KEY` was missing in session 09.

For the recap:

- A recap is a note with `kind: 'recap'`. The store, the lists ("Recap" above the words), the database and the export know it already; nothing makes one yet. `at` is the episode's end.
- "Finish episode" and a natural ending show `src/components/player/end-card.tsx` with its countdown (D39). The recap comes before it.
- `isElsewhere()` keeps the player's keys and `/` quiet while a dialog is open.

For transcripts in search:

- Add a third part to `search_all` in a **new** migration (`create or replace`, same columns): `kind` = `transcript`. Generate the table's `search` column with `public.search_words(text)`, never with `to_tsvector` alone (D66).
- `src/server/search.ts` turns rows into `Found`, and `src/components/search/search.tsx` draws one `Group` for each kind. Add the group there and in `Results`, and in the `showFirst` choice. "Search notes and episodes" is written in `search.tsx` three times and once in `shortcuts-dialog.tsx`.
- `marked(text, query)` and `excerpt()` in `src/lib/search/words.ts` mark words by the same rules, also for the filter box in the transcript tab.
- Choosing a result calls `goHere(episodeId, seconds)` in `src/components/player/here.ts`, which seeks when that episode is open. Tapping a line in the tab can use `session.seek`.
- `tests/db/every-table.test.ts` fails until the new table has a case.

Deleting a note, a tag or an episode needs nothing extra for search: the column is generated.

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
