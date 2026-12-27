# Handoff 16: release

**Spec:** all of [`docs/specs/`](../specs/00-product.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The branch is ready for the owner to merge and deploy, and nothing is left unsaid.

## State when you arrive

_Written by the session before this one. Session 11 left the note below._

- A claude.ai connector was never tried: it needs the deployed address. Put it in the deploy guide as a step to check, with "Settings, Claude" in the app. Vercel's Deployment Protection must not cover the address that Claude uses.

## Tasks

- [ ] **1.** If keys are set, run every live test. Update the "not proven live" table.
- [ ] **2.** Read each phase spec against the code once more. Close gaps or list them.
- [ ] **3.** `security-review` and `code-review` on the whole branch. Fix what is real.
- [ ] **4.** Walk through the app from an empty database to a shared series, on both sizes, both themes. Run the `accessibility-review` skill on library, watch and review.
- [ ] **5.** Measure the library and watch pages in a production build. Fix anything a phone would feel.
- [ ] **6.** `docs/guides/deploy.md`, for the owner to follow by hand: Supabase project, migrations, sign-up off, owner account; Cloudinary PDF setting; Vercel project, variables, daily job; first ingest; adding the MCP server; how to roll back.
- [ ] **7.** Update `README.md`: what it is, how to run it, screenshots with sample data only.
- [ ] **8.** Open the pull request into `main`. Top of the description: what is unproven, what the owner must do, what was left out. Then the features by phase.
- [ ] **9.** **Stop.** Don't merge, don't deploy, and report to the coordinator, who tells the owner. No session follows.

## Not in this session

- Deploying anything
- New features

## Watch out for

- `main` exists, made from `3c34d41` with the owner's permission. GitHub's default branch is still `claude/cool-fermat-4pidmx`, so name `main` as the base of the pull request. Never push to it.
- The history is long. Don't rewrite it.

## Done when

- The pull request is open, its checks are green, and it says plainly what isn't proven
- A person who has never seen the project could deploy it from the guide
- No next session was started

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
