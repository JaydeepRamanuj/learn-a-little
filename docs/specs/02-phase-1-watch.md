# Phase 1: watch

**Done when:** a series can be uploaded from the browser and from the laptop script, and watched on phone and laptop, resuming correctly on either.

Sessions 01 to 06. Read `01-architecture.md` first.

## Data model

Column types: seconds are `numeric(10,3)`, sizes `bigint`, times `timestamptz`.

| Table | Columns beyond the common ones | Rules |
|---|---|---|
| `series` | title, slug, description, cover_storage_id?, position int | slug unique per owner |
| `episodes` | series_id, title, kind (`video`/`audio`), position int, duration_seconds, poster_storage_id? | duration is the sum of its parts, set by the database |
| `episode_parts` | episode_id, part_index int, storage_id, start_seconds, duration_seconds, bytes | unique (episode_id, part_index); index from 0 with no gaps |
| `episode_origins` | episode_id unique, google_account, notebook_url, prompt, generated_at date | separate table so that phase 5 viewers never see it |
| `progress` | episode_id, position_seconds, completed_at?, recorded_at, tab? | unique (episode_id, owner_id) |
| `watch_log` | episode_id, day date, seconds_watched | unique (episode_id, owner_id, day). Here from phase 1 so the weekly goal has history |
| `user_settings` | owner_id pk, is_owner bool (set only by `owner:create`), timezone, playback_speed, pause_while_typing bool, weekly_goal_minutes | created on first load |
| `storage_deletions` | storage_id, not_before, attempts, last_error | see architecture |
| `storage_usage` | owner_id pk, payload jsonb, fetched_at | cache for the meter |

Database functions, all running as the caller unless noted:

```sql
create_episode(p_series_id uuid, p_title text, p_kind text, p_parts jsonb, p_poster text default null) returns uuid
  -- p_parts: [{storage_id, duration_seconds, bytes}] in order. Triggers compute start_seconds and duration.
  -- Also works with the secret key: the owner is taken from the series. So does reorder_episodes (D44)
reorder_series(p_ids uuid[]) returns void            -- must be exactly the owner's series
reorder_episodes(p_series_id uuid, p_ids uuid[]) returns void
save_progress(p_episode_id uuid, p_position numeric, p_recorded_at timestamptz, p_complete boolean default null,
              p_tab uuid default null, p_known timestamptz default null)
  returns table (position_seconds numeric, recorded_at timestamptz, finished boolean)   -- a row only when left behind (D42)
log_watch(p_episode_id uuid, p_day date, p_seconds numeric) returns void
```

A new series or episode always goes last: a trigger sets `position`, whatever the caller sends. Parts can be added but not changed, and `duration_seconds` of an episode can't be written through the API.

Not allowed is error code `42501`; a wrong argument is `22023`; a file that can't be claimed, or a part number that leaves a gap, is `23514`.

`save_progress` ignores a save whose `recorded_at` is older than the stored one, clamps the position to the episode, rejects a `recorded_at` more than 5 minutes in the future, and never clears `completed_at` unless `p_complete` is explicitly false.

## Session 01: foundation

- Next.js app with strict TypeScript, Tailwind 4, shadcn/ui, ESLint, Prettier. Theme tokens from the mockup mapped onto shadcn's variables, plus `--mark`, `--mark-soft`, `--mark-ink`. Anek Latin through `next/font`.
- App shell: top bar, phone dock, theme switch, skip link. Navigation lists only screens that exist.
- Supabase: `config.jsonc` with `enable_signup: false`, the migration for every table above, seed with two people for tests.
- `/login` with email and password. Errors: wrong details, and network failure, in plain words. `src/proxy.ts` refreshes the session and sends signed-out visitors to `/login?next=`. `next` accepts only same-site paths starting with a single `/`.
- `pnpm owner:create <email>` creates the owner with the admin API, prompting for the password without echoing it.
- `pnpm check` = lint + typecheck + unit + database tests + docs check. GitHub Actions runs `pnpm check` and `pnpm e2e` with local Supabase.

## Session 02: storage and the risky parts

1. `src/lib/timeline` (pure), then the storage module with both drivers, then `/api/dev-storage/*`.
2. Live proof with real keys (`pnpm test:live`): upload a small authenticated MP4 through a ticket, exactly as a browser would; play it from its signed URL; confirm the unsigned URL is refused; confirm range requests return 206; confirm `Access-Control-Allow-Origin` allows a canvas read; read the usage report; delete it.
3. A two-part episode plays as one timeline in a real browser test.

Record the outcome of each live check in `docs/memory.md`. If authenticated delivery does not work on the free plan, stop and ask the owner: the alternative (unsigned, unguessable URLs) is a privacy decision.

```ts
// src/lib/timeline/index.ts
export interface TimelinePart { index: number; startSeconds: number; durationSeconds: number }
export function totalDuration(parts: TimelinePart[]): number
export function locate(parts: TimelinePart[], episodeSeconds: number): { partIndex: number; offsetSeconds: number }
export function toEpisodeSeconds(parts: TimelinePart[], partIndex: number, offsetSeconds: number): number
export function formatTime(seconds: number): string   // 0:05, 12:40, 1:02:03
```

`locate`: a time exactly on a join belongs to the **later** part at offset 0. Below 0 clamps to the start. At or beyond the end gives the last part at its full duration. An empty list throws.

## Session 03: library, series, browser upload

- Library with series cards; create, edit, reorder and delete series and episodes. Reordering works by drag, by touch and by keyboard. Deleting asks for confirmation and names what goes with it.
- Slugs come from the title. A clash adds `-2`. Titles with no Latin letters fall back to `series-<short id>`. Renaming a series keeps its slug.
- **Add episodes** dialog: choose or drop several files, choose a series or make one. The series comes first, then the files (D31). Two uploads at a time, each with its own progress, cancel and retry. Closing the dialog or moving around in the app doesn't stop them. Leaving the page while uploading asks first.
- Files over 100 MB are never sent. Their row shows the size and the command `pnpm ingest <folder> --series <slug>` with a copy button.
- Accepted: mp4, webm, mov, m4a, mp3, wav. Title from the file name: extension removed, `_` and `-` to spaces, leading track numbers such as `03 - ` removed.
- Files are added in natural name order (`2` before `10`), whatever order uploads finish in.
- The browser captures a poster at 10% of the video from the local file and uploads it as an image. If that fails, the episode still saves with a generated drawing.
- `POST /api/uploads/ticket` requires login and checks kind, content type and size. Saving confirms the asset with the provider and takes duration and bytes from there.
- Origin details dialog on the episode: edit all fields, copy the prompt. "Apply to all episodes in this series" is offered.

## Session 04: player

Two media elements, one visible. When about 20 seconds remain in a part, the hidden one loads the next part; at the end they swap. The page shows one timeline.

```ts
// src/components/player/controller.ts: no React, so it can be tested alone
export interface PlayerState { status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'; seconds: number; duration: number; rate: number }
export class PlayerController {
  constructor(a: HTMLMediaElement, b: HTMLMediaElement, parts: Array<TimelinePart & { url: string }>)
  play(): Promise<void>; pause(): void; toggle(): void
  seek(episodeSeconds: number): void; skip(delta: number): void
  setRate(rate: number): void
  subscribe(listener: (s: PlayerState) => void): () => void
  destroy(): void
}
```

- Seeking across a join while playing keeps playing at the same speed. Seeking quickly several times lands on the last target.
- Speeds 0.75, 1, 1.25, 1.5, 1.75, 2, in a shadcn Select. Remembered in `user_settings`.
- **Saving position:** every 10 seconds while playing, on pause, on seek, and when the page is hidden (`sendBeacon`). A failed save retries with the next one.
- **Two devices:** a save from a tab that hasn't seen the newest place is refused, and answered with that place. The tab stops, goes there and says so (D42).
- **Complete** when playback (not a seek) reaches 90% or runs on to the end (D35), or by "Finish episode". Rewatching keeps it complete. "Mark as not finished" clears it.
- Opening an episode resumes at the saved position; a completed one starts from 0. `?t=` wins over both.
- When an episode ends: 5-second countdown to the next, cancellable, with "Play now". The last episode ends with a link back to the series.
- If the browser blocks autoplay, show the play button rather than an error.
- Audio uses the same controller with the series cover in place of video. Lock-screen controls through Media Session, including skip.
- Watch time adds elapsed real time while playing, not content time, to `watch_log`, sent together with progress saves.
- **Series progress** = seconds covered / total seconds, where a completed episode counts in full and others count their position. A series with no episodes shows none.
- **Continue watching** = in the series watched last: its latest episode, or, if that is finished, the next unfinished one. If the whole series is finished, the same for the series watched before it (D36). If nothing was ever watched, the first episode with "Start".
- Shortcuts: `Space` play/pause, `←` `→` 10 s, `<` `>` speed, `/` search when it exists. Off while typing, in dialogs, and with Ctrl, Cmd or Alt. Space on a focused button presses the button.
- A load failure shows "This episode didn't load" with a retry that fetches a fresh URL.

## Session 05: laptop script

```
pnpm ingest <folder> --series <slug> [--create "<title>"] [--dry-run]
```

For the owner: [`docs/guides/ingest.md`](../guides/ingest.md). With `--create` alone, the series with that title is used, or made.

For each media file in natural name order:

1. `ffprobe` reads duration and size.
2. 95 MB (95,000,000 bytes) or less: upload as is.
3. Larger: compress. If the result is 95 MB or less, upload it.
   `ffmpeg -i in.mp4 -c:v libx264 -crf 26 -preset slow -pix_fmt yuv420p -vf scale=-2:720 -c:a aac -b:a 96k -movflags +faststart small.mp4`. Never scale up: use `scale=-2:'min(720,ih)'`.
4. Still larger: split the compressed file on keyframes, starting at 600-second parts.
   `ffmpeg -i small.mp4 -c copy -f segment -segment_time 600 -reset_timestamps 1 -segment_format_options movflags=+faststart part_%02d.mp4`
   Check the size of **every** part. If any is over 95 MB, retry with 70% of the length. Below 30 seconds, fail that file with a clear message.
5. Read each part's **real** duration with `ffprobe`. Cuts land on keyframes, so parts are never the length asked for.
6. Upload, then save the episode and its parts in one transaction with `create_episode`.

**Safe to run twice.** A state file `.learn-a-little.json` in the folder records, per file, name, size and modified time, uploaded storage ids and the episode id. An episode that exists is skipped. A run that stopped halfway through a file's parts continues from the first missing part. The state file is written after every upload, atomically. If the state file is lost, the script finds an episode with the same title and a duration within 1 second and skips it with a note.

One failed file does not stop the others. The end prints a table of uploaded, skipped and failed, and exits with 1 if anything failed. Originals are never changed. Temporary files are removed, on Ctrl-C too. Missing `ffmpeg` or environment values are reported before any work starts. Posters come from `ffmpeg` at 10%. Oversized audio is re-encoded at 96 kbit/s, then split the same way.

## Session 06: finishing phase 1

- **Storage meter** in Settings: credits used of 25, split into stored and streamed, warning at 80%. From `storage.usage()`, cached 6 hours in `storage_usage`. If the provider fails, show the last value with its age. The add dialog asks before an upload would pass 80% (D47).
- **Daily job** `GET /api/cron/daily`: constant-time check of `CRON_SECRET`; retries due `storage_deletions`; runs several small queries to keep Supabase awake; returns counts. Scheduled once a day in `vercel.json`. One failing step does not stop the others.
- **Installable:** `app/manifest.ts`, icons (including maskable and Apple touch) drawn from the mockup's logo. No service worker until phase 4.
- Settings: theme (same as device, light, dark), pause while typing (when notes exist), time zone.
- Run the `phase-check` skill for phase 1.

## Tests this phase must have

| Area | Cases |
|---|---|
| Timeline | start, end, both sides of a join, exactly on a join, beyond the end, negative, single part |
| Access | a second person can't select, insert, update or delete any row in any table; can't attach an episode to someone else's series; signed-out reads nothing |
| Progress | older save ignored; future time rejected; completion survives a rewatch |
| Upload | wrong type, over the limit, a ticket used by another person, size claimed differs from the real size, a storage id that belongs to someone else's episode |
| Reorder | missing id, extra id, duplicate id all rejected with order unchanged |
| Script | files under, near and over 95 MB (generated with ffmpeg; the threshold is injectable so tests stay small); run twice; failure halfway through parts; names with spaces, quotes and Devanagari |
| Player (browser) | seek across a join; resume after reload; next-episode countdown and cancel; shortcuts off while typing |
