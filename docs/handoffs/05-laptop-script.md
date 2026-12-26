# Handoff 05: laptop script

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

One command takes a folder of large downloads and turns it into a series that plays.

## State when you arrive

_Written by the session before this one._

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
