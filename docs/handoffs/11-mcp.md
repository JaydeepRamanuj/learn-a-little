# Handoff 11: mcp

**Spec:** [`04-phase-3-remember.md`](../specs/04-phase-3-remember.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Claude can read an episode and leave a quiz behind, and can do nothing else.

## State when you arrive

Recaps and transcripts work. `GEMINI_API_KEY` was missing in session 10, so transcribing by listening is unproven; importing SRT and VTT files works.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. If a Gemini key is set now, run `pnpm test:live` and record the result in `docs/memory.md`. If Supabase says "address already in use", see the end of that file.

For `get_episode_context`:

- `getTranscript()` and `capturedOf()` read with the cookie client and rely on row-level security, so the MCP server can't use them as they are. `capturedOf(row)` only turns rows into items and can be shared; the query needs its own `owner_id` filter.
- `transcript_segments` has `start_seconds`, `end_seconds`, `text` and `owner_id`. **The API gives at most 1,000 rows and doesn't say when there were more**: read page by page, as `src/server/transcript.ts` does. A test with 2,345 lines is in `tests/db/transcript.test.ts`.
- A recap is a note with `kind = 'recap'`, at the episode's end. There can be two if two devices wrote one at the same time; the newest counts.
- For tests, `admin.rpc('replace_transcript', { p_owner_id, p_episode_id, p_segments })` makes a transcript.

For the rest:

- `replace_transcript` is the pattern for `save_quiz`: only the secret key may call it, it takes the owner, refuses an episode that isn't theirs, locks the episode, and does all or nothing.
- `tests/db/every-table.test.ts` fails until each new table has a case. For a table that only the server writes, see `transcript_segments` there.
- `src/lib/same-secret.ts` compares in constant time. `src/proxy.ts` never redirects `/api/…`, so the route answers 401 itself.
- `CopyButton` (`src/components/copy-button.tsx`) and the grey `code` box in `transcript.tsx` fit the instructions in Settings.

## Tasks

- [ ] **1.** Check the current docs for how claude.ai connectors and Claude Code authenticate to an MCP server. Record the choice.
- [ ] **2.** Migration for `questions`, `attempts`, `review_items`, `mcp_tokens`. Access tests first.
- [ ] **3.** Tokens: create, show once, list, revoke. Settings section with instructions and a ready-made prompt.
- [ ] **4.** The five tools. For each, a test with two owners.
- [ ] **5.** `save_quiz` checks, all or nothing, with messages that name the question.
- [ ] **6.** `get_instructions` text.
- [ ] **7.** Test the endpoint with a real MCP client, not only by calling functions.

## Not in this session

- Answering quizzes (session 12)

## Watch out for

- The admin client sees everyone's rows. A missing `owner_id` filter is a leak.
- Long transcripts may pass a client's limit on tool output. Measure, and page if needed.
- No signed URLs in any tool's output.
- If this needs OAuth, it may deserve its own session. Split it.

## Done when

- An MCP client lists episodes, reads one, and saves a quiz that appears in the database
- A revoked token gets 401
- The MCP tests in the spec pass

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
