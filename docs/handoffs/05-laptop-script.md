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

- [ ] **1.** Command line, checks before work starts, `--dry-run`. Clear message for missing `ffmpeg`, values or series.
- [ ] **2.** Pure planning with tests: name order, thresholds, part length retry down to 30 seconds. The size limit is a parameter so that tests use small files.
- [ ] **3.** ffmpeg and ffprobe wrappers, run without a shell so that any file name is safe.
- [ ] **4.** State file with atomic writes, and the rerun rules.
- [ ] **5.** Upload and save through the storage module and `create_episode`. Posters and audio.
- [ ] **6.** Tests against local Supabase and the local driver: under, near and over the limit; run twice; stop halfway through parts and continue; one bad file among good ones; Ctrl-C cleans up.
- [ ] **7.** A short guide in `docs/guides/ingest.md` for the owner's laptop, including installing ffmpeg on each system.
- [ ] **8.** If keys are set: one live run with a small limit, then delete it.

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

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
