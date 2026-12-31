---
name: start-session
description: Use at the start of every build session, or when asked to continue the build. Finds the current handoff, prepares the container and checks that the project works before anything is changed.
---

# Start a session

1. `git fetch origin claude/gallant-meitner-xdq93h`, then `git checkout -B claude/gallant-meitner-xdq93h origin/claude/gallant-meitner-xdq93h`. If there are local changes, stop and look at them first.
2. Read `docs/handoffs/README.md`. The current handoff is the one named in your prompt; otherwise the first that isn't **done**.
   - If the one before it isn't **done**, do that one instead.
   - If the current one is **in progress**, look at its "Outcome" and the recent commits. If another session pushed to it in the last hour, it may still be running: check with `list_sessions` and stop if it is.
3. Set its status to **in progress** in the table, commit and push. This tells other sessions the work is taken.
4. Read the handoff, `docs/memory.md`, `docs/decisions.md`, `docs/specs/01-architecture.md` and the spec it names.
5. Run `./scripts/session-setup.sh`. It reports which keys are set.
6. If keys are now set for something listed as unproven in `docs/memory.md`, and the live tests for it exist, run them first and record the result.
7. If the project has been set up, run `pnpm check` and `pnpm e2e` **before changing anything**. If something fails, fix it first and note it in the handoff.
8. Turn the handoff's tasks into a task list and begin.

Check the current docs of any library the handoff names before using it.
