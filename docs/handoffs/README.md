# Handoffs

One file per session. The brief part (goal, tasks, done when) was written at the start. "State when you arrive" is filled in by the session before, and "Outcome" by the session itself.

## Status

`planned` → `in progress` → `done`. Or `blocked`, with the reason.

| # | Handoff | Status | Last commit |
|---|---|---|---|
| 01 | [foundation](01-foundation.md) | done | c8e8501 |
| 02 | [storage](02-storage.md) | done | edf11f9 |
| 03 | [library](03-library.md) | done | f611b4a |
| 04 | [player](04-player.md) | done | 664df1c |
| 05 | [laptop script](05-laptop-script.md) | done | 8a56a9d |
| 06 | [phase 1 finish](06-phase-1-finish.md) | done | ed3d565|
| 07 | [notes and marks](07-notes-and-marks.md) | done | 8f663f0 |
| 08 | [frames and materials](08-frames-and-materials.md) | done | a91bffc |
| 09 | [find and export](09-find-and-export.md) | done | 16596cb |
| 10 | [recap and transcript](10-recap-and-transcript.md) | done | 3eb0ed7 |
| 11 | [mcp](11-mcp.md) | done | 14b3ea7 |
| 12 | [review](12-review.md) | done | b4f9771 |
| 13 | [ask and goal](13-ask-and-goal.md) | done | 21aa420 |
| 14 | [offline](14-offline.md) | done | 4a7c897 |
| 15 | [share](15-share.md) | done | fc69ed0 |
| 16 | [release](16-release.md) | done | dcddaa6 |
| 17 | [shrink trial](17-shrink-trial.md) | done | 3636fe1 |
| 18 | [accounts](18-accounts.md) | done | 9cbae54 |
| 19 | [own libraries](19-own-libraries.md) | done | fca90cc |
| 20 | [sharing and Discover](20-sharing-and-discover.md) | done | 7e5d762 |
| 21 | [large uploads](21-large-uploads.md) | done | 51d82a3 |
| 22 | [transcripts in the app](22-transcripts.md) | done | 5166685 |
| 22b | [watching and writing](22b-watching-and-writing.md) | done | 36ddea8 |
| 22c | [the rest of the polish](22c-app-polish.md) | done | d0cdf7a |
| 23 | [second release](23-second-release.md) | done | b428fac |

## How sessions follow each other

- One at a time, in number order, 01 to 16 on `claude/cool-fermat-4pidmx`, 17 to 23 on `claude/gallant-meitner-xdq93h`.
- Each session uses `start-session` first and `finish-session` last, and reports to the coordinator session. The coordinator checks the work and starts the next one (`coordinate-build`). Sessions don't start each other, because that is limited to 8 deep.
- The owner asked for this on 26 December 2026: continue in new sessions, one by one, until the app is complete; when it comes to deployment, stop and open a pull request. That build (01 to 16) is done and merged.
- On 30 December 2026 the owner asked for phases 6 to 8 (17 to 23), again in new sessions one by one, without a pull request.
- The brief part of a handoff is a plan, not a law. When the work shows it to be wrong, change it and record why in `docs/decisions.md`.
- To split a session, copy [the template](TEMPLATE.md) to `NNb-<name>.md` and add a row.

## Prompt for the next session

```
Continue building Learn-a-little. This is build session NN. The coordinator session is SESSION_ID.

Check out the branch claude/gallant-meitner-xdq93h, read CLAUDE.md, then use the start-session skill and do handoff NN in docs/handoffs/. When it is done, use the finish-session skill, which pushes the work and reports to the coordinator. The coordinator starts the next session; don't start one yourself. Work on that branch only. Do not deploy, and do not open a pull request.
```

To continue the build by hand, start a session on the branch and say: "Continue the build with the start-session skill."
