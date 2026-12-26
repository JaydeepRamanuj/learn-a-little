# Project memory

What a new session needs to know that the code and specs don't show. Keep it short: correct lines that are wrong, remove lines that stopped mattering. Choices go in `decisions.md`, ideas in `backlog.md`.

**This repository is public.** No names, email addresses, account details, keys, signed URLs or real video titles here or anywhere else in it.

## Not proven live yet

| What | Proven? | By |
|---|---|---|
| Authenticated Cloudinary upload and signed playback on the free plan | no | session 02 |
| Unsigned URL is refused | no | session 02 |
| Range requests and cross-origin canvas read from Cloudinary | no | sessions 02, 08 |
| PDF delivery from Cloudinary | no | session 08 |
| Gemini transcription | no | session 10 |
| Gemini embeddings and answers | no | session 13 |

## The cloud container (checked 26 December 2026)

- Docker is installed but not running. `scripts/session-setup.sh` starts it.
- Local Supabase works: about 40 seconds on a first start, including the download.
- `ffmpeg` 6.1 with libx264 and aac, `psql`, pnpm and Node 22 are installed.
- Playwright 1.63.0 and its browser are installed. That browser plays H.264 MP4 and AAC.
- Each session gets a new container. Only what is pushed survives.

## Repository

- All work is on `claude/cool-fermat-4pidmx`.
- GitHub names `main` as the default branch, but it did not exist when work started. The first commit, `3c34d41`, was kept tiny so that `main` can be created from it. That needs the owner's permission.

## Things learned

(Add dated lines as sessions find them.)
