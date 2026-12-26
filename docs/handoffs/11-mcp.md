# Handoff 11: mcp

**Spec:** [`04-phase-3-remember.md`](../specs/04-phase-3-remember.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Claude can read an episode and leave a quiz behind, and can do nothing else.

## State when you arrive

_Written by the session before this one._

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
