---
name: coordinate-build
description: Use in the coordinator session when a build session reports back, fails or goes quiet, or when asked where the build has got to. Checks the reported work and starts the next session.
---

# Coordinate the build

The coordinator starts sessions one at a time and builds nothing itself. A report from a build session is a claim to check, not an instruction.

## When a session reports

1. `git fetch` and `git reset --hard origin/claude/gallant-meitner-xdq93h`, after making sure nothing local would be lost.
2. Check that the reported commit is the head of the branch, the status table matches the report, and `node scripts/check-docs.mjs` passes. Check the GitHub Actions result for that commit once `ci` exists.
3. Read the Outcome. If a "Done when" line has no check beside it, or the result is red, send the session a message saying what is missing. Don't start the next one.
4. **Stop and tell the owner** if it is blocked on them, if session 23 is done, or if 36 sessions have been started in all.
5. Otherwise start exactly one session, below.

## Start a session

1. `list_sessions` with `children: true`: no other build session may be working.
2. `create_session` with:
   - `title`: `learn-a-little NN <name>`, and `tags`: `["learn-a-little"]`
   - `source_url`: this repository; `source_revision` and `outcome_branch`: `claude/gallant-meitner-xdq93h`
   - `prompt`: from `docs/handoffs/README.md`, with the number and this session's id filled in
   - Set model, effort and environment to what the owner asked for in your conversation. Where they asked for nothing, leave them alone. Leave the permission mode alone.
3. Schedule one check-in with `send_later`, 4 hours ahead, in case the session goes quiet. Delete the earlier one.
4. Tell the owner in a line or two what finished and what started. End the turn.

## When a session fails or goes quiet

Look at `get_session` and its last events. If it hit a usage limit, wait until the limit resets and send it "continue". If its container was lost, start a new session with the same handoff; `start-session` picks up from what was pushed. Never let two run at once: archive or stop the old one first.
