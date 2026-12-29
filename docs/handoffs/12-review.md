# Handoff 12: review

**Spec:** [`04-phase-3-remember.md`](../specs/04-phase-3-remember.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

What was missed comes back until it sticks.

## State when you arrive

Claude can save quizzes; nothing shows or answers them yet. `GEMINI_API_KEY` was still missing in session 11.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. A Gemini key now: `pnpm test:live`, and record the result in `docs/memory.md`.

What there is:

- `questions`: `kind` (`choice` or `short`), `prompt`, `options` (a list of texts, or null), `answer`, `explanation`, `at_seconds`, `position`, `retired_at`. **For a choice, `answer` is the place of the right option as text, counted from 0**, in the order they were saved. If you show options in another order, compare by the saved place.
- The current quiz is the questions with `retired_at` null, by `position`. Retired ones stay in review until finished, so the review page must not leave them out.
- `attempts` (`question_id`, `response`, `is_correct`) and `review_items` (`question_id`, `step`, `due_on`, `finished_at`, one per question and person). **Signed-in people can only read these three tables.** The function that saves an answer therefore needs definer's rights and must check for itself that the question is theirs; or add grants and policies, with tests. `tests/db/every-table.test.ts` has a case for each table.
- An `answer` is in what the page reads. Whether to send it to the browser before answering is yours to decide; it is the person's own quiz.
- `weak_questions()` reads `attempts`, for Claude's `get_weak_areas`. Its rule is D89.

Useful:

- For tests, `admin.rpc('save_quiz', { p_owner_id, p_episode_id, p_questions })` makes a quiz. For "Done when", save one over MCP: `tests/e2e/claude.spec.ts` makes a token in Settings and connects a real client.
- `at_seconds` may be the very end of the episode. Opening that moment would finish the episode and ask for a recap; notes go to just before the end instead (D74).
- `dayIn(timeZone, moment)` in `src/lib/progress/day.ts` gives someone's calendar day; `currentSettings()` their time zone.

## Tasks

- [x] **1.** `src/lib/review` with a test for every row of the table, and date boundaries.
- [x] **2.** Database function that saves an attempt and its review step together, and refuses a stale one.
- [x] **3.** Quiz on the episode, both question kinds.
- [x] **4.** Review page with progress segments, ladder and end screen.
- [x] **5.** Library: due for review. Count in the navigation.
- [x] **6.** Browser test with a fixed clock: wrong today, due tomorrow, right, due in 7 days.
- [x] **7.** Run `phase-check` for phase 3.

## Not in this session

- Any AI marking of short answers

## Watch out for

- "Tomorrow" depends on the person's time zone.
- Two tabs can answer the same question.
- No streaks, and nothing that scolds.

## Done when

- Every row of the review table is shown by a test
- Phase 3's "Done when" is walked through with a quiz saved over MCP

## Outcome

**Built**

- `src/lib/review/`: `nextReview()` and the words about when something returns; the order of options.
- `answer_question()` in the database keeps an answer and its next step together, and says no when the review changed meanwhile. `answerQuestion()` (`src/server/review.ts`) then looks again. Reading is in `src/server/questions.ts`.
- `/quiz/<episode>` and `/review`, both made of `Round` (`src/components/review/round.tsx`). A button under the video, "Due for review" in the library, and the count in the navigation.

**Done when**

| Line | Checked how | Result |
|---|---|---|
| Every row of the review table is shown by a test | `review` (unit) has the table line by line; `review` (database) goes through a question's life with a fixed clock | works |
| Phase 3's "Done when", with a quiz saved over MCP | `review` (browser), phone and laptop: the official MCP client saves a quiz, a question is missed, comes back a day later, and again after 7 | works. The quiz was written by the test, not by a model |

**Phase 3, behaviour by behaviour**

| Behaviour | Checked how | Result |
|---|---|---|
| Recap before the countdown, and shown in the next episode | `recap` (browser) | works |
| Transcript from SRT or VTT; following, tapping, filter, search | `transcript` (unit, database, browser), `transcribe` (database) | works |
| Transcript by listening | recorded shapes only | **not proven live**: `GEMINI_API_KEY` is missing |
| Five MCP tools, two owners, revoked token, an episode with nothing | `mcp` (database), `claude` (browser) | works |
| Quiz with a bad index, a time past the end, 0 or 13 questions | `mcp-quiz` (unit), `quiz` and `mcp` (database) | nothing saved |
| Overdue answers; ends of months and years, leap day, clock changes | `review` (unit and database) | works |
| The same question in two tabs | `review` (database: at the same moment; browser: one after the other) | both answers kept, one step |
| Options in another order each time, and still while answering | `review` (unit and browser) | works |
| Leaving halfway; nothing due; the end of a round | `review` (browser) | works |

A review of the code found three mistakes, all corrected with a test: two overdue days were both called "today" in one sentence, a hundred due questions were wider than a phone, and an answer sent twice with another choice was reported wrongly. A security review of the phase, done by reading, found nothing to report.

Looked at on phone and laptop size, light and dark: library, question, right, wrong, written answer, end, nothing due, and the button under the video. Long and Devanagari texts are measured by a test.

One browser test (`library`) failed once in a full run. Its press came before React had taken over the page. Shown again with slowed scripts, and corrected in `signIn`.

**Left out, or not tried**

- A real phone, and questions written by a model. See the table in `docs/memory.md`.
- What someone has typed as an answer is lost by a reload before they judge it.
