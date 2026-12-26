# Handoff 02: storage

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Files go up and play back privately, and the two risky ideas in the brief are proven: private playback on the free plan, and several parts playing as one video.

## State when you arrive

_Written by the session before this one._

## Tasks

- [ ] **1.** `src/lib/timeline` with the signatures in the spec. Tests for every timeline case first.
- [ ] **2.** Contract tests that run against any `StorageDriver`: ticket, upload, confirm, play with a range request, remove, remove again gives `missing`, confirm after removal throws, too large, wrong type.
- [ ] **3.** Local driver and `/api/dev-storage/*`, passing the contract. Tests that the routes return 404 with the other driver and that the module refuses `local` when `VERCEL` is set.
- [ ] **4.** Cloudinary driver, unit tested with recorded responses, then the same contract as a live test plus: unsigned URL refused, `Access-Control-Allow-Origin` present, usage report parsed.
- [ ] **5.** `POST /api/uploads/ticket` and the server helper that confirms an asset, checks the pending row's owner and clears it in the saving transaction. `processDueDeletions()` for later use by the app and the daily job.
- [ ] **6.** `PlayerController` with the two-element swap, only as far as proving playback, seeking across a join and speed. Browser test with a two-part ffmpeg fixture that has the time burnt in.
- [ ] **7.** If keys are set: run the live tests and record every result in `docs/memory.md`.

## Not in this session

- The watch page and its controls (session 04)
- Upload screens (session 03)

## Watch out for

- If authenticated delivery fails on the free plan, stop and ask the owner. Unsigned URLs are a privacy decision.
- If keys are missing, continue with the local driver and leave the lines in `docs/memory.md` as not proven.
- The upload signature covers every field sent except the file, the API key, the cloud name and the resource type.
- A size limit can't be put in the signature, so the check after upload is the real one.

## Done when

- Both drivers pass the same contract, or Cloudinary is recorded as unproven because keys are missing
- Every live check in the spec has a recorded result
- A two-part episode plays through its join and seeks both ways across it in the browser test
- No file is left behind by an upload that is never saved, once its 24 hours pass

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
