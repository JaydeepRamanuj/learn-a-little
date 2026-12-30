# Handoff 17: shrink trial

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Know, with numbers, whether a browser can make a large video fit, before anything is built on it.

## State when you arrive

- All of phases 1 to 5 is built and merged into `main`. This branch starts from that merge. [Handoff 16](16-release.md) says what was checked and what isn't proven.
- Nothing of phases 6 to 8 exists yet. Specs 07 to 09 and `docs/plan.md` describe them.
- First thing to do: `./scripts/session-setup.sh`, then `pnpm check`, and `pnpm e2e` after it, not beside it.

## Tasks

- [ ] **1.** Read Mediabunny's current docs. Add it as a dependency only if the answer is go.
- [ ] **2.** A throwaway page or script, in Chromium through Playwright, on generated media (`tests/helpers/media.ts`, ffmpeg): answer the four questions of the spec. Try the full browser (`channel: 'chromium'`) if the small one can't encode.
- [ ] **3.** Play the parts in the app's player with the local storage driver.
- [ ] **4.** Write go or no go with the numbers in Outcome, add a decision, and correct spec 09 and handoff 21 to match. Delete the throwaway code.

## Not in this session

- Building the feature

## Watch out for

- A generated video is not the owner's video. Say what was and wasn't shown.
- Chromium's test browser may lack encoders that a person's browser has. That is not a no go by itself: find out which.

## Done when

- The four questions are answered in Outcome, each with how it was found out
- The decision is recorded and handoff 21 matches it

## Outcome

_Written by this session as it finishes._
