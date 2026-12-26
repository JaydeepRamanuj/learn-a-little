# Handoff 05: laptop script

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

One command takes a folder of large downloads and turns it into a series that plays.

## State when you arrive

Episodes can be watched (session 04): resume, several parts as one, the next episode, audio. The script doesn't exist yet.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

From session 04:

- For "an episode made by the script plays across its joins", use `openPaused` and `reaches` from `tests/e2e/watch.spec.ts` (move them to a helper) and `inFront` from `tests/helpers/player-page.ts`, which reads the time from a `makeVideo` picture. Those pictures only tell the time for about 10 seconds.
- `addEpisode(person, seriesId, title, paths, kind)` in `tests/e2e/library-person.ts` does what the script must do: upload each part, leave a pending row, call `create_episode`.
- `create_episode` works with the secret key too; the owner comes from the series.
- `pendingUpload` in `tests/db/helpers.ts` makes ids that look like the local driver's, but there is no file behind them.

Sessions 02 and 03 left the notes below.

- The browser already tells people to run `pnpm ingest ./downloads --series <slug>`. The text is in `src/components/uploads/add-episodes-dialog.tsx`; keep the two the same.
- `titleFrom`, `byName` and `mediaKindOf` in `src/lib/uploads/files.ts` give titles, order and kind. Use them, so that both ways of adding agree. `slugFrom` and `freeSlug` in `src/lib/library/slug.ts` do the same for `--create`.

- To leave a trace of a file before it is sent, call `createUpload(ownerId, …)` in `src/server/uploads.ts`, then `storage.uploadFile({ path, kind, storageId })` with the id it gave. Without that first step the file can't be claimed, and saving the episode is refused.
- `uploadFile` returns what the provider found, real duration included. It throws `FileTooLargeError` or `UnsupportedTypeError` before sending anything.
- A file that was uploaded in an earlier run can be claimed for 24 hours only. After that the daily job may delete it, so a rerun must check with `confirmUpload` and upload it again if it is refused.
- Scripts that import server code need `tsx --conditions=react-server`. Behind a proxy, Node also needs `NODE_USE_ENV_PROXY=1`.

## Tasks

- [x] **1.** Command line, checks before work starts, `--dry-run`. Clear message for missing `ffmpeg`, values or series.
- [x] **2.** Pure planning with tests: name order, thresholds, part length retry down to 30 seconds. The size limit is a parameter so that tests use small files.
- [x] **3.** ffmpeg and ffprobe wrappers, run without a shell so that any file name is safe.
- [x] **4.** State file with atomic writes, and the rerun rules.
- [x] **5.** Upload and save through the storage module and `create_episode`. Posters and audio.
- [x] **6.** Tests against local Supabase and the local driver: under, near and over the limit; run twice; stop halfway through parts and continue; one bad file among good ones; Ctrl-C cleans up.
- [x] **7.** A short guide in `docs/guides/ingest.md` for the owner's laptop, including installing ffmpeg on each system.
- [x] **8.** If keys are set: one live run with a small limit, then delete it.

## Not in this session

- Transcripts (session 10)

## Watch out for

- Part lengths are never what was asked for. Read each part.
- Upscaling a small video wastes space.
- Don't split raw bytes; those pieces can't play.
- Never put the secret key in the state file or the output.

## Done when

- The script tests in the spec pass
- An episode made by the script plays across its joins in the browser
- Running it again uploads nothing

## Outcome

**Built**

- First, from the coordinator: an old tab can't overwrite a newer place (D42). `save_progress` takes the tab and the newest place it knows, and answers with a newer one. `POST /api/progress` then gives 409 with that place; `ProgressSaver` and `WatchSession.catchUp` stop the tab, move it there and say so. The line is gone from the backlog.
- `pnpm ingest`: `scripts/ingest.ts` reads the command and checks everything before starting. The work is in `scripts/ingest/`: `plan.ts` (pure rules), `ffmpeg.ts`, `state.ts`, `run.ts`.
- `reorder_episodes` also works with the secret key, so that a file added on a later run gets its place (D44).
- The owner's guide: `docs/guides/ingest.md`.

**How each "Done when" line was checked**

- _The script tests in the spec pass:_ `tests/unit/ingest-plan.test.ts` and `tests/db/ingest*.test.ts`: at the limit, one byte over, split, stopped halfway, run twice, no state file, a damaged file among good ones, Ctrl-C, names with spaces, quotes, shell signs and Devanagari. One of them runs the real command on a file of 95,000,001 bytes with the real limit.
- _An episode made by the script plays across its joins:_ `tests/e2e/ingest.spec.ts`, laptop and phone size, reading the time from the picture.
- _Running it again uploads nothing:_ `tests/db/ingest-again.test.ts`, and against the real Cloudinary in `tests/live/ingest.test.ts`, which also deletes what it sent.
- An upload that takes longer than 5 minutes isn't cut off by Node: tried once against a slow local server, 95 MB in 351 seconds.
- The message about a newer place was looked at on phone and laptop size, in light only.

**Left out, or not tried**

- macOS and Windows. The script uses no shell and no Unix-only programs, but only ran on Linux.
- A real recording of an hour or more. The clips in the tests are short.
- Nothing shows how far an upload is, only that it is uploading.
