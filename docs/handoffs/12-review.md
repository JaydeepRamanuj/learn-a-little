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

- [ ] **1.** `src/lib/review` with a test for every row of the table, and date boundaries.
- [ ] **2.** Database function that saves an attempt and its review step together, and refuses a stale one.
- [ ] **3.** Quiz on the episode, both question kinds.
- [ ] **4.** Review page with progress segments, ladder and end screen.
- [ ] **5.** Library: due for review. Count in the navigation.
- [ ] **6.** Browser test with a fixed clock: wrong today, due tomorrow, right, due in 7 days.
- [ ] **7.** Run `phase-check` for phase 3.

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

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
