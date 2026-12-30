---
name: finish-session
description: Use when a build session's tasks are done, when context is running low, or when the session is blocked. Verifies the work, writes the handoff, pushes, and reports to the coordinator, who starts the next session.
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

## 4. Report, then end

Your prompt names a **coordinator session**. It starts every build session, because sessions that start each other are limited to 8 deep and these builds are longer. Don't start sessions yourself.

Send it one message with `send_message`:

```
Build session NN: done | split | blocked
Last commit: <hash>, pushed. GitHub Actions: green | red | not run
Checked: <pnpm check, pnpm e2e, and what was tried by hand>
Left over: <or "nothing">
Needed from the owner: <or "nothing">
```

Send it only after everything is pushed, because the next session starts from the branch at once. Then end the turn and push nothing more.

If the message can't be delivered, or no coordinator was named, end with the same report to the owner.

**Report "blocked", with a plain explanation, when:**

- the work needs something only the owner can give or decide, and nothing else in the handoff can go ahead
- the same problem has survived three different attempts
- continuing would mean deploying, spending money, pushing to `main`, or changing a decision marked **owner**

Set the status to `blocked` with the reason, and push what is safe. A missing Cloudinary or Gemini key is **not** a reason to block. See "If a key is missing" in `docs/plan.md`.
