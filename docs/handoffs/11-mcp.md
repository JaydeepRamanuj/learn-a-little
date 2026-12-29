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

- [x] **1.** Check the current docs for how claude.ai connectors and Claude Code authenticate to an MCP server. Record the choice.
- [x] **2.** Migration for `questions`, `attempts`, `review_items`, `mcp_tokens`. Access tests first.
- [x] **3.** Tokens: create, show once, list, revoke. Settings section with instructions and a ready-made prompt.
- [x] **4.** The five tools. For each, a test with two owners.
- [x] **5.** `save_quiz` checks, all or nothing, with messages that name the question.
- [x] **6.** `get_instructions` text.
- [x] **7.** Test the endpoint with a real MCP client, not only by calling functions.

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

**Built**

- `/api/mcp` (`src/app/api/mcp/route.ts`), with five tools in `src/server/mcp.ts` and the parts without a database in `src/lib/mcp/`. A personal token in the `Authorization` header is enough for claude.ai and Claude Code; OAuth isn't needed (D83).
- Tables `questions`, `attempts`, `review_items`, `mcp_tokens`; functions `save_quiz()` and `weak_questions()`.
- Settings, "Claude": make a token, see it once, revoke it, what to paste where, and a ready-made question (`src/components/settings/claude-access.tsx`).

**Done when**

| Line | Checked how | Result |
|---|---|---|
| An MCP client lists episodes, reads one, and saves a quiz that appears in the database | `claude` (browser), phone and laptop: a token made in Settings, then the official MCP client over the network | works |
| A revoked token gets 401 | The same test after "Revoke"; `mcp` (database) also for missing, unknown and malformed tokens | works |
| The MCP tests in the spec pass | `mcp`, `quiz` and `every-table` (database), `mcp-quiz`, `mcp-pages`, `mcp-token` (unit) | pass |

Claude Code itself was added with the command that Settings shows, and `claude mcp list` said "Connected". No model has used the tools yet, so nobody has seen how good its questions are.

Policies were loosened, and owner filters taken out one by one, to see the tests fail. The Claude section was looked at on phone and laptop size, light and dark: without a token, with a new one, with several, with a long title, and the question before revoking. That found that Escape there didn't give the focus back; corrected.

**Left out, or not tried**

- A claude.ai connector. It can only reach the app once it is deployed. In `docs/memory.md`.
- The page size rests on an estimate of tokens from bytes, not on a count.
- `GEMINI_API_KEY` was missing again, so transcribing by listening is still unproven.
