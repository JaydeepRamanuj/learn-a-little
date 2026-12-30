---
name: phase-check
description: Use at the end of the last session of each phase (06, 09, 12, 14, 15, 19, 20, 22), before moving to the next phase.
---

# Check a phase

1. Read the phase spec from the top. For **every** behaviour, find the code and the test. List the gaps and close them, or record a decision for each one left open.
2. Read "Tests this phase must have". Each case names a real test.
3. Walk through the "Done when" line as a person would, in a real browser, from login to the end, at phone size and laptop size. If a part of it needs a live service and the key is missing, say so and leave it in the "not proven live" table.
4. Run the `security-review` skill on the phase's changes, and `code-review` at medium. Fix what is real.
5. `pnpm check`, `pnpm e2e`, and `pnpm test:live` if keys are set.
6. Correct any spec, decision or memory line that no longer matches.
7. Write the result in the handoff's Outcome as a table: behaviour, checked how, result.
