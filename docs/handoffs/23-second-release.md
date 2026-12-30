# Handoff 23: second release

**Spec:** all of [`docs/specs/`](../specs/00-product.md), above all 07 to 10
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The branch is ready for the owner to merge and deploy over the running app, and nothing is left unsaid.

## State when you arrive

- Phases 6 to 9 are built (17 to 22c). Phase 9's check is in `22c-app-polish.md`, Outcome. `pnpm check`, `pnpm e2e` (393 passed, 13 skipped) and `pnpm test:live` (Cloudinary; Gemini's key isn't set) passed at `5c13654`; only a test changed after it.
- Migrations since `main` are in `supabase/migrations/` from `20261230…`; 22c added none. Pictures use columns that were there from the start (`series.cover_storage_id`, `episodes.poster_storage_id`).
- New in 22c that an upgrade touches: an inline script in `src/app/layout.tsx` (`next/script`, `beforeInteractive`) that catches the browser's install offer; `src/server/pictures.ts`; `Button`'s `pending`. Nothing new to configure.
- The `security-review` skill runs `git diff origin/HEAD...`, which this clone has no `origin/HEAD` for. Run `git remote set-head origin main` first, or review `git diff origin/main...HEAD` by hand.
- `offline.spec.ts` "a new version of the app takes the place of the old one" flakes under load (about 1 in 3 with 4 workers, 0 in 6 alone). If CI shows it red, run it again alone before suspecting the code.
- `share.spec.ts` "the owner shows their notes, and later removes someone…" once failed in CI with "Your library is empty" found twice, both hidden, on the removed person's page after `goto('/')`. Not reproduced locally (30 of 30). If it comes back, look at what renders the library page twice.
- To look at screens yourself: `pnpm start --port 3200` after a build, with `STORAGE_DRIVER=local`. A later `pnpm e2e` rebuilds `.next`, and a server started before it then serves pages without their CSS: restart it.
- First thing: `start-session`, then the live tests, then specs 07 to 10 against the code.

## Tasks

- [ ] **1.** Live tests if keys are set.
- [ ] **2.** Specs 07 to 10 against the code; close gaps or list them.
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
