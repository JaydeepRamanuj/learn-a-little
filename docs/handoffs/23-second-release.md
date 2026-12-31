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
- A text found twice right after a load is React's streamed copy, hidden outside `main` until it is swapped in. Look for it inside `getByRole('main')` (22c did so for "Your library is empty").
- To look at screens yourself: `pnpm start --port 3200` after a build, with `STORAGE_DRIVER=local`. A later `pnpm e2e` rebuilds `.next`, and a server started before it then serves pages without their CSS: restart it.
- First thing: `start-session`, then the live tests, then specs 07 to 10 against the code.

## Tasks

- [x] **1.** Live tests if keys are set.
- [x] **2.** Specs 07 to 10 against the code; close gaps or list them.
- [x] **3.** `security-review` and `code-review` on everything since `main`. Fix what is real.
- [x] **4.** Walk through from an empty database, and once over a database with data from `main`, to check the upgrade.
- [x] **5.** `docs/guides/deploy.md`: a section for upgrading, in order, with how to roll back. `README.md`.
- [x] **6.** **Stop.** No pull request unless the owner asks, no merge, no deploy. Report to the coordinator.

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

Done. The branch is ready for the owner to merge and deploy over the running app, through [pull request 2](https://github.com/JaydeepRamanuj/learn-a-little/pull/2), which was already open. Nothing was merged or deployed, and no session was started.

**What was done**

- **Live tests.** Cloudinary: 25 passed. Gemini: 2 skipped, there is still no key. Unchanged from 22c.
- **Specs 07 to 10 against the code.** Each phase had its full check in 19, 20, 22 and 22c (`phase-check`). Here every line of "Tests this phase must have" of 07 to 09 was looked up again by name (codes, the last use twice, no account without a code, a taken username, `can_ask`, reset links used, expired and replaced, a disabled person's valid session, no email for username shares, only the admin invites by email, Leave and share again, private again, subtitles good, broken, huge and someone else's, Ask and Transcribe refused before Google). All there. 10's table is in 22c's Outcome. No gap.
- **Security review,** by hand (the skill would start subagents): all six new migrations, the grants of every function (none for `anon`; the definer's functions that signed-in people call ask `is_active()`), the transcribe route, pictures, resets, and the first lines of every new server action (each asks who is asking first, except `register` and `resetPassword`, which go by a code or a token). Nothing found.
- **Code review** (`code-review`, medium, `origin/main...HEAD`). Six findings:

| Finding | Verdict |
|---|---|
| A saved frame's note opened again, empty, after going to another tab and back; typing then replaced what was written | Real. Fixed (`watch.tsx` forgets `opening` once another tab is chosen); `materials.spec.ts` watched it fail |
| Deleting warned only about others' notes, not their unclear moments | Real. `20261231000000_marks_are_kept_too.sql`, the dialogs say "notes and unclear moments" (D193) |
| A person can choose a short series address through the API | Not harmful (D192) |
| `unique (slug)` fails the push if two accounts share an address | Can't happen with real data: before phase 5 only the owner had an account. The guide says what to do if it does |
| A reset whose sign-in fails leaves the old sessions | Not so: Supabase Auth ends them when the password is set. A test now shows it (D194) |
| Reset and invitation links take their host from request headers | Would need the admin's own request forged. Not real |

- **Upgrade, tried locally.** `main`'s migrations, then data like the owner's (two series, parts, notes, a frame, an unclear moment, an invited viewer with a note and a place, a transcript, Ask's pieces, a tag, a token, a question), then this branch's migrations. **Found:** the backfill in `20261230130000_people.sql` gives existing accounts a name from 8 characters of their id and skips one whose 8 are taken, so that account had no profile (the seeded ids clash; real ones almost never will). Fixed by `20261231010000_every_account_has_a_profile.sql`, with `profile-backfill.test.ts`, watched failing. After that every count was the same before and after, and the new app showed everything to the admin and the viewer ("Shared with you by …", their note at 0:40, their place at 0:41). Then `main`'s own app on the upgraded database: it reads, saves a note and makes a series. So going back in Vercel alone is safe.
- **From an empty database:** `pnpm e2e` does it on every run (`accounts.spec.ts`: from a code to a first uploaded episode, at phone size, and the rest). No screens changed beyond a sentence in two dialogs, so `verify-ui` wasn't run again.
- **A flaky test mended:** `library.spec.ts` "an order that can't be saved goes back" ended while its second reorder was still being saved, and deleting its person deadlocked with it. It now waits for the saved order.
- **`docs/guides/deploy.md`:** a section "Upgrading a running app": what changes, a copy of the database, `db push` from the pull request's branch, merge, what to check (with a query that every account has a profile), and going back. Lines that were no longer true are corrected (password resets, "New series", inviting), and section 8 has the new things to try on a phone and with a key. **`README.md`** describes the second release.

**Checked:** `pnpm check` and `pnpm e2e` (393 passed, 13 skipped) after the last code change; `pnpm test:live` (25 passed, 2 skipped).

**CI:** on `0043af4` the pull request's run was green; the push run failed once in `pictures.spec.ts` "the owner changes the pictures…" (laptop): before the episode's picture, the cover's menu was still open after 5 seconds (the wait 22c added). Not reproduced here in 78 runs under load (up to 12 workers on 4 cores). The failed job was run again and passed. If it comes back, look at what Base UI's menu does when its item opens a file picker and the trigger is disabled while the picture is sent.

**Left out:** nothing of the tasks. Still unproven, and in `docs/memory.md`: everything on a real phone, Gemini (no key), the hosted Supabase's admin API, a claude.ai connector, the daily job started by Vercel.
