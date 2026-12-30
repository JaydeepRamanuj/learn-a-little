# Handoff 23: second release

**Spec:** all of [`docs/specs/`](../specs/00-product.md), above all 07 to 09
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The branch is ready for the owner to merge and deploy over the running app, and nothing is left unsaid.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

## Tasks

- [ ] **1.** Live tests if keys are set.
- [ ] **2.** Specs 07 to 09 against the code; close gaps or list them.
- [ ] **3.** `security-review` and `code-review` on everything since `main`. Fix what is real.
- [ ] **4.** Walk through from an empty database, and once over a database with data from `main`, to check the upgrade.
- [ ] **5.** `docs/guides/deploy.md`: a section for upgrading, in order, with how to roll back. `README.md`.
- [ ] **6.** **Stop.** No pull request unless the owner asks, no merge, no deploy. Report to the coordinator.

## Not in this session

- Deploying
- New features

## Watch out for

- The owner's data is real: migrations must keep series, members, notes and the admin's Ask.

## Done when

- `pnpm check` and `pnpm e2e` pass, GitHub Actions is green
- The guide is enough to upgrade by hand
- No next session was started

## Outcome

_Written by this session as it finishes._
