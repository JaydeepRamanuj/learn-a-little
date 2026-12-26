# Project memory

What a new session needs to know that the code and specs don't show. Keep it short: correct lines that are wrong, remove lines that stopped mattering. Choices go in `decisions.md`, ideas in `backlog.md`.

**This repository is public.** No names, email addresses, account details, keys, signed URLs or real video titles here or anywhere else in it.

## Not proven live yet

| What | Proven? | By |
|---|---|---|
| Authenticated Cloudinary upload and signed playback on the free plan | seen in a probe, no test yet | session 02 |
| Unsigned URL is refused | seen in a probe, no test yet | session 02 |
| Range requests and cross-origin canvas read from Cloudinary | seen in a probe, no test yet | sessions 02, 08 |
| PDF delivery from Cloudinary | no | session 08 |
| Gemini transcription | no | session 10 |
| Gemini embeddings and answers | no | session 13 |

The probe: on 26 December 2026 the coordinator session uploaded a 4-second H.264 clip to the real free plan the way a browser would, then deleted it. The signed URL gave the original bytes, the unsigned one and a changed signature gave 401, a range request gave 206, and `Access-Control-Allow-Origin` was `*`. Chromium played it with `crossOrigin=anonymous`, seeked, and read a frame through a canvas. Not tried: Safari or a real iPhone.

## The cloud container (checked 26 December 2026)

- Docker is installed but not running. `scripts/session-setup.sh` starts it.
- Local Supabase works: about 40 seconds on a first start, including the download. `supabase db reset` takes 6.
- Seeded people: `owner@example.com` and `second@example.com`, password in `supabase/seed.sql`. Local only.
- `ffmpeg` 6.1 with libx264 and aac, `psql`, pnpm and Node 22 are installed.
- Playwright 1.63.0 and its browser are installed. That browser plays H.264 MP4 and AAC.
- Each session gets a new container. Only what is pushed survives.

## Repository

- All work is on `claude/cool-fermat-4pidmx`.
- `main` exists since 26 December 2026, made from the first commit, `3c34d41`, with the owner's permission. Sessions never push to it. GitHub's default branch is still `claude/cool-fermat-4pidmx`, so the final pull request must name `main` as its base.

## Things learned

- 2026-12-26: Supabase CLI commands wait for input when stdin is open (`migration new` hung). Add `</dev/null`.
- 2026-12-26: ESLint 10 prints unmet-peer warnings for three plugins on install. It works; Next.js ships that combination.
- 2026-12-26: Supabase's own `INSERT … RETURNING` needs the select policy to pass on the new row. See D26 before writing a policy on a table that a `can_view_…` function reads.
- 2026-12-26: PostgREST upsert sets every column sent, so it needs an update grant on the key too. `user_settings` has none on `owner_id`: insert with `ignoreDuplicates`, then update.
- 2026-12-26: Database tests that pass at once prove little. Loosen a policy with `psql` on port 54322, see the test fail, then `pnpm exec supabase db reset`.
