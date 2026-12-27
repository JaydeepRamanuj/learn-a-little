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

- [x] **1.** Recap dialog before the countdown, saved as a note, shown at the start of the next episode.
- [x] **2.** Migration for `transcript_segments`, with replace-all function. Access tests first.
- [x] **3.** SRT and VTT import with tests. This makes the rest testable without a key.
- [x] **4.** Read the current Gemini transcription docs, then `pnpm transcribe`, tested with recorded responses.
- [x] **5.** Transcript tab: current line, follow, back to now, tap to jump, filter.
- [x] **6.** Transcripts in search.
- [x] **7.** If a Gemini key is set: transcribe a short spoken clip and compare the times. Extend `docs/guides/`. _No key was set, so nothing was transcribed for real. The guide is written._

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

**Built**

- `src/components/capture/recap.tsx`: "What did you learn?" when an episode is over, before the countdown, saved as a note of kind `recap`; and the last recap at the top of the next episode (D72 to D74).
- `transcript_segments`, `replace_transcript()` and a third part of `search_all`; `src/server/transcript.ts`; `src/lib/transcript/` (reading SRT and VTT, making lines from words, which line is being said).
- `pnpm transcribe` (`scripts/transcribe.ts`, `scripts/transcribe/`), with `--srt`, `--folder` and `--force`, and [its guide](../guides/transcribe.md). `StorageDriver` has a new `downloadFile`.
- The Transcript tab (`src/components/transcript/transcript.tsx`): current line, following, "Back to now", tap to go there, filter. "Transcripts" in search.

**Done when**

| Line | Checked how | Result |
|---|---|---|
| A transcript imported from SRT follows playback, and tapping a line lands within a second | `transcript` (browser), phone and laptop: the real command imports a file, the line follows the video, and a tap on a line in the second file shows the picture of that time within 0.3 seconds | works |
| Recap comes before the countdown and shows in the next episode | `recap` (browser), phone and laptop. Nothing counts down while the question is open | works |
| The live result is recorded, or left as unproven | `GEMINI_API_KEY` was missing | **unproven** |

The live half of task 7 waits for a key. `tests/live/transcribe.test.ts` makes a spoken clip itself, sends it, and compares three times to a second; it runs as soon as `pnpm test:live` finds a key. The unit tests use answers written from Google's docs, not recorded ones. Real: Google's refusal of a wrong key, as shown by the command.

The new access rules were loosened to see the tests fail. A transcript of 1,500 lines showed no pause over a quarter of a second in the page while playing. The transcript tab, the filter, the question at the end, the empty state, the last recap and search were looked at on phone and laptop size, light and dark, with a long Devanagari title.

A test in `ingest-command.test.ts` failed now and then because it read episodes without an order. Corrected. So did one in `tags.spec.ts`, on GitHub, which opened a menu while a box was still closing.

**Left out, or not tried**

- Listening to several episodes without touching the phone now stops at each question, as the spec has it. The idea of a setting is in the backlog.
- Words said across two lines are not found together. In the backlog.
- A real iPhone. See the table in `docs/memory.md`.
