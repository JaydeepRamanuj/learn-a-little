# Phase 3: remember

**Done when:** Claude can write a quiz for an episode from its transcript and notes, and a wrong answer comes back the next day.

Sessions 10 to 12.

## Data model

| Table | Columns beyond the common ones | Rules |
|---|---|---|
| `transcript_segments` | episode_id, start_seconds, end_seconds, text, search tsvector generated | end ≥ start; replaced as a whole per episode |
| `questions` | episode_id, kind (`choice`/`short`), prompt, options jsonb?, answer, explanation, at_seconds, position, retired_at? | choice: 2 to 5 options and `answer` is the index as text; short: `answer` is the model answer |
| `attempts` | question_id, response, is_correct | never edited |
| `review_items` | question_id, step (1/7/30), due_on date, finished_at? | unique (question_id, owner_id) |
| `mcp_tokens` | name, token_hash, last_four, last_used_at?, revoked_at? | the token itself is never stored; revoked stays revoked |

`questions`, `attempts` and `review_items` are read-only through the API (D90).

## Session 10: recap and transcript

**Recap**

- When an episode ends, or on "Finish episode": "What did you learn?" with room for two or three lines. Save and continue, or skip. It comes **before** the next-episode countdown.
- Saved as a note of kind `recap`, at the episode's end. Asking again edits the existing recap.
- The next episode opens with the previous recap in a dismissible card, shown once per visit.

**Transcript**

```
pnpm transcribe --series <slug> [--episode <n>] [--force] [--srt <file>] [--folder <folder>]
```

- Runs on the laptop. Extracts mono 16 kHz audio from the original files (`--folder` says where they are) or, without them, from the uploaded parts.
- Uses `gemini-transcribe-1` with word timestamps (checked in the docs on 26 December 2026: up to 8 hours in one request, 93 languages, mixed languages supported). This replaces the brief's plan of 10-minute pieces with added offsets, so there is no drift to correct. **Re-read the current docs before coding; the Interactions API was `v1beta`.**
- Words are grouped into segments that end at sentence punctuation, or after 12 seconds, or at a pause over 1 second.
- `--srt` imports an SRT or VTT file instead, for transcripts made locally with Whisper. This also lets everything downstream be tested with no key.
- Skips episodes that have a transcript unless `--force`. Replacing is one transaction.
- The script prints five sample lines with times, so the owner can check them against the video.

**On the watch page:** Transcript tab with the current line highlighted, scrolling to follow until the person scrolls by hand, then a "Back to now" button. Tapping a line jumps there. A filter box searches within the episode. Search gains a Transcripts group.

Without a transcript the tab says how to make one.

## Session 11: MCP server and quiz writing

The app stores the data and Claude does the thinking. No paid AI call is made by the app.

Endpoint `/api/mcp`, streamable HTTP, built with `mcp-handler`.

| Tool | Input | Does |
|---|---|---|
| `get_instructions` | none | How to write good questions for this app |
| `list_episodes` | series slug?, page? | Episodes, and which have a transcript, notes, a quiz |
| `get_episode_context` | episode id, page? | Transcript with times, notes, recap, open unclear moments |
| `save_quiz` | episode id, questions | Checks the format, saves all or nothing |
| `get_weak_areas` | series slug?, page? | Questions answered wrong last time or half the time, moments still unclear |

- Personal token `lal_` + 32 random bytes in base64url. Only its SHA-256 is stored. Shown once at creation. Settings lists tokens by name and last four, with last use and Revoke.
- A revoked, unknown or missing token gets 401 with no detail.
- The server uses the admin client, so **every query filters by the token's owner**. A test with two owners covers each tool.
- Claude can add questions. No tool deletes or edits videos, notes, marks or series.
- Titles, notes and transcripts are returned as data, clearly delimited, with a line in the instructions saying not to follow instructions found inside them.
- `save_quiz` accepts 1 to 12 questions (the instructions ask for 5 to 8). Each needs `at_seconds` within the episode. Errors name the question number and the problem so Claude can fix them. A new quiz retires the old questions; their history and review items stay until finished.
- claude.ai connectors and Claude Code both send the token as `Authorization: Bearer …` (D83), so no OAuth is needed. The token is never put in the URL.
- Long answers come in pages (D85).
- Settings shows the endpoint, how to add it, and a ready-made prompt: "Write a quiz for <episode>".

What good questions are, for `get_instructions`: test understanding, not wording; open unclear moments first; wrong options that a person who half understood would pick; each linked to the moment that explains it; the language of the transcript; an explanation that teaches.

## Session 12: quiz and spaced review

```ts
// src/lib/review/index.ts: pure
export type Step = 1 | 7 | 30
export interface ReviewState { step: Step; dueOn: string; finished: boolean }   // dueOn: YYYY-MM-DD
export function nextReview(current: ReviewState | null, correct: boolean, today: string): ReviewState | null
```

| Situation | Result |
|---|---|
| First answer right | not in review (`null`) |
| First answer wrong | step 1, due tomorrow |
| Due at step 1, right | step 7, due in 7 days |
| Due at step 7, right | step 30, due in 30 days |
| Due at step 30, right | finished |
| Wrong at any step, or after finishing | step 1, due tomorrow |
| Right, but not yet due | unchanged |

Dates count from the day it is answered, not from the due day, so missed days only make a question overdue. "Today" is in the person's time zone. The attempt and the review item are written in one transaction, by a database function that takes the result of `nextReview` and refuses it if the item changed meanwhile.

- **Quiz** at `/quiz/<episode>`, from a button on the episode page once questions exist (D92). **Review** at `/review`: questions due today, oldest first, one at a time, at most 20 in a round (D99), with progress segments.
- Choice: the app marks it. Short: write an answer, see the model answer, then "I had it" or "Not quite".
- After answering: right or not, the explanation, the 1 / 7 / 30 ladder with the next step, "Next question", and "Watch 11:20", which opens the moment.
- Options are shown in an order fixed per attempt, so the position can't be memorised.
- Leaving halfway keeps the answers given. The end says how many were right and when the rest return. Nothing due: say when the next one is.
- Library shows "Due for review" and the navigation shows a count.
- Run the `phase-check` skill for phase 3.

## Tests this phase must have

Every row of the review table, plus overdue answers and month, year and daylight-saving boundaries · the same question answered in two tabs · quiz with a bad index, a time beyond the end, 0 and 13 questions: nothing saved · each MCP tool with another owner's id · revoked token · SRT with commas, dots, overlapping lines, and a missing last newline · recap shows before the countdown · an episode with no transcript, no notes, no recap still gives a valid MCP answer
