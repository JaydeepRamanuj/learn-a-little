# Handoff 02: storage

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Files go up and play back privately, and the two risky ideas in the brief are proven: private playback on the free plan, and several parts playing as one video.

## State when you arrive

The app runs: sign-in, a shell with an empty library, the whole phase 1 schema, and checks on GitHub. There is no storage, timeline or player code; `src/lib/storage` and `src/lib/timeline` don't exist.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. The coordinator says the Cloudinary keys are now set in the environment; session 01's container started without them. If they are still reported as missing, build against the local driver.

**The big risk looks settled.** The coordinator tried the real free plan on 26 December 2026 with a throwaway script (signed multipart form, `type=authenticated`):

- signed URL: 200, bytes identical to the original
- unsigned URL: 401. The same id as a public upload: 404. A changed signature: 401
- range request: 206, and `Access-Control-Allow-Origin: *`
- Chromium plays it with `crossOrigin=anonymous`, seeks, and a canvas read works
- the usage report is readable. Its top-level keys include `plan`, `credits` (`usage`, `limit`, `used_percent`), `storage`, `bandwidth` and `media_limits`

Your live tests still have to pin this down. PDF delivery, Safari and a real iPhone are untested.

What you will use:

- `src/lib/env.ts`: `env()` gives the parsed server values, `parseEnv(source)` is the testable part. `STORAGE_DRIVER` must be `local` or `cloudinary`. The three Cloudinary keys are optional there, so the storage module has to complain itself if they are missing with that driver.
- `src/lib/supabase/`: `server.ts` `createClient()` (async, acts as the person), `admin.ts` `createAdminClient()`, `browser.ts` `createClient()`. Types in `database.types.ts`, from `pnpm db:types`.
- `src/server/person.ts`: `currentPerson()` for route handlers (null means answer 401), `requirePerson()` for pages. `src/server/result.ts`: `Result<T>` for actions.
- `src/proxy.ts` refreshes the session on `/api/*` but never redirects there: each handler checks for itself.
- `storage_deletions` (`storage_id`, `owner_id`, `not_before`, `attempts`, `last_error`) is reachable only with the admin client. A ticket inserts a row with `not_before` 24 hours ahead. The trigger `claim_stored_file` removes it when a row with that id is saved, so the app never clears it itself. **Task 5's "clears it in the saving transaction" is therefore already done**; what is left is confirming the asset first.
- `create_episode(p_series_id, p_title, p_kind, p_parts, p_poster?)` through `client.rpc`. An unclaimable file gives error code `23514`.
- `tests/db/helpers.ts`: `createPerson`, `removePerson`, `createSeries`, `createEpisode`, `pendingUpload`, `must`. A new table must be added to `cases` in `tests/db/every-table.test.ts`.
- `tests/e2e/people.ts`: `signIn(page, person)`.
- `vitest.config.mts` has the projects `unit`, `db` and `live`. `pnpm test:live` passes with no tests for now; `live` loads no `.env.local`.

Surprises:

- `next.config.ts` has a Turbopack rule for Tailwind. Keep it when adding settings.
- Scripts that import server code need `tsx --conditions=react-server`, because of `server-only`. See `owner:create` in `package.json`.
- `pnpm check` includes Prettier. Run `pnpm format` before committing.
- `pnpm start` for the browser tests runs on port 3100 and always builds first.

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
