---
name: finish-session
description: Use when a build session's tasks are done, when context is running low, or when the session is blocked. Verifies the work, writes the handoff, pushes, and starts the next session.
---

# Finish a session

## 1. Verify

Run `pnpm check` and `pnpm e2e` now, and read the output. Go through the handoff's "Done when" list and check each line by using the app, not by remembering. For screens, use `verify-ui`.

If something isn't done, finish it, or split it: copy `docs/handoffs/TEMPLATE.md` to `NNb-<name>.md`, move what's left there, and add a row to the table. Never mark work done that isn't.

## 2. Write it down

- **This handoff, "Outcome":** what was built, how each "Done when" line was checked, what was left out and why.
- **Next handoff, "State when you arrive":** what exists, names and signatures it will use, what surprised you, the first thing to do. Write for someone who has never seen this work.
- `docs/memory.md`: update the "not proven live" table; add what you learned; remove what is no longer true.
- `docs/decisions.md`: any choice that would surprise someone reading the spec.
- If the work showed the spec to be wrong, correct the spec and record a decision.
- Status table: this one **done**, with the last commit.

## 3. Push

Look through the diff for secrets and personal details. Commit, push, and check that `git status` is clean and the branch matches the remote. If GitHub Actions is running, wait for it with a background check; a red result is not finished.

## 4. Start the next session, or stop

**Stop, and tell the owner plainly what is needed, when:**

- this was session 16
- the next step needs something only the owner can give or decide, and no other work can go ahead
- the same problem has survived three different attempts
- continuing would mean deploying, spending money, pushing to `main`, or changing a decision marked **owner**
- 24 build sessions have been started. Something is wrong if it takes that many

A missing Cloudinary or Gemini key is **not** a reason to stop. See "If a key is missing" in `docs/plan.md`.

**Otherwise start exactly one session:**

1. Use `list_sessions` to make sure no session titled `learn-a-little NN` for the next number is already active.
2. Call `create_session` with:
   - `title`: `learn-a-little NN <name>`
   - `source_url`: `https://github.com/JaydeepRamanuj/learn-a-little`
   - `source_revision` and `outcome_branch`: `claude/cool-fermat-4pidmx`
   - `tags`: `["learn-a-little"]`
   - `prompt`: the text under "Prompt for the next session" in `docs/handoffs/README.md`, with the number filled in
   - Leave model, effort, environment and permission mode alone, so they carry over.
3. End the turn. Push nothing after creating it, because the new session starts from the branch at once. Don't watch it or do its work.

The next session must never start before everything is pushed.
