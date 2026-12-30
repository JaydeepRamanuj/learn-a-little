# Architecture

Read this before touching code in any session. Phase specs say what to build; this says how the pieces fit.

## Shape

```mermaid
flowchart LR
  L[Owner's laptop] -->|pnpm ingest: compress, split, upload| C[(Cloudinary)]
  L -->|episode rows| S[(Supabase)]
  B[App in browser] -->|direct upload, signed| C
  B <-->|downloads, unsent notes| I[(On the device)]
  C -->|video, audio, PDF, images| B
  B <-->|pages, actions| N[Next.js on Vercel]
  N <-->|row-level security| S
  A[Claude] <-->|MCP| N
```

Files never pass through Vercel. The server signs uploads and playback URLs, nothing more.

## Stack

Next.js 16 (App Router), TypeScript strict, Tailwind 4, shadcn/ui, Supabase (Postgres, Auth), Cloudinary, Vitest, Playwright, pnpm. Versions seen on 26 December 2026: next 16.5, react 19.3, @supabase/ssr 0.12, supabase CLI 3.8, cloudinary 2.12, vitest 5.1, zod 4.6.

Things in this stack that catch people out:

- Next 16 uses `proxy.ts` with an exported `proxy`, not `middleware.ts`. It must sit beside `app/` (so `src/proxy.ts`). In the wrong folder it silently never runs.
- `params`, `searchParams`, `cookies()` and `headers()` are async only.
- Supabase keys are named publishable (`sb_publishable_…`) and secret (`sb_secret_…`). There is no need for the old anon and service-role JWT keys.
- The Supabase CLI writes `supabase/config.jsonc`.
- **Pin `@playwright/test` to exactly 1.63.0.** That is the version whose browser is already in the container. Do not run `playwright install`. The browser does play H.264 MP4 (checked).

## Folders

```
src/app/                 routes only; thin
src/components/ui/       shadcn components
src/components/<area>/   player, library, capture (notes and unclear moments), ask, materials, tags, search, review, settings, offline, join
src/lib/storage/         the ONLY place that knows Cloudinary
src/lib/supabase/        server, browser and admin clients
src/lib/timeline/        part and episode time arithmetic (pure)
src/lib/capture/         notes and unclear moments in the browser: rules, saving, the draft
src/lib/search/          marking the words that were found, by the same rules as the database (pure)
src/lib/transcript/      lines of a transcript: from files, from words, and which one is being said (pure)
src/lib/gemini/          asking Google: vectors, and answers from given pieces (no database, the key is passed in)
src/lib/export/          a series as markdown (pure)
src/lib/share/           the token in an invitation (no database)
src/lib/mcp/             for Claude: the token, pages of an answer, checking a quiz, the instructions (no database)
src/lib/uploads/         sending files, pictures taken from a video, and making a file over the limit smaller in a worker (D149, D171 to D175)
src/lib/offline/         downloads in the browser's database, and sending what was kept without a connection
src/app/sw.ts            the service worker: the app's own files and /offline, nothing else
src/lib/progress/        when to save a place, what to continue with, whose day it is, time zones
src/lib/review/          when a question comes back, and in which order its options stand (pure)
src/server/              queries and server actions, one file per area
scripts/                 ingest and transcribe and embed (their parts in folders of the same name), owner:create, docs check
supabase/migrations/     schema, append-only once pushed
tests/unit  tests/db  tests/e2e  tests/live
```

## Storage module

`src/lib/storage/index.ts` exports one `storage: StorageDriver`, chosen by `STORAGE_DRIVER` (`cloudinary` or `local`). No other file builds a media URL or imports the Cloudinary SDK.

```ts
export type AssetKind = 'video' | 'audio' | 'image' | 'pdf'
/** Opaque outside this module. Stored in the database as text. */
export type StorageId = string

export interface UploadTicket {
  storageId: StorageId
  url: string                       // POST multipart/form-data here
  fields: Record<string, string>    // send all of these, then the file as "file"
}
export interface AssetInfo {
  storageId: StorageId
  kind: AssetKind
  bytes: number
  durationSeconds: number | null    // null for image and pdf
}
export interface StorageUsage {
  creditsUsed: number
  creditsLimit: number
  storageCredits: number
  bandwidthCredits: number
  storageBytes: number
  bandwidthBytes: number            // rolling 30 days
}
export interface StorageDriver {
  readonly limits: Limits          // LIMITS, or lower for the local driver (LOCAL_MEDIA_BYTES)
  createUploadTicket(input: { kind: AssetKind; contentType: string; bytes: number }): Promise<UploadTicket>
  /** Asks the provider, never trusts the browser. Throws AssetNotFoundError, or FileTooLargeError for the real size. */
  confirmUpload(storageId: StorageId): Promise<AssetInfo>
  playbackUrl(storageId: StorageId): string
  uploadFile(input: { path: string; kind: AssetKind; storageId?: StorageId }): Promise<AssetInfo>  // Node only
  downloadFile(input: { storageId: StorageId; path: string; signal?: AbortSignal }): Promise<void>  // Node only
  remove(storageId: StorageId): Promise<'deleted' | 'missing'>
  usage(): Promise<StorageUsage>
}
export const LIMITS = { mediaBytes: 100_000_000, imageBytes: 10_000_000, pdfBytes: 10_000_000 } as const
export class FileTooLargeError extends Error {}
export class UnsupportedTypeError extends Error {}
export class AssetNotFoundError extends Error {}
```

Limits use 1 MB = 1,000,000 bytes, which is safe whichever way Cloudinary counts.

**Cloudinary driver.** Every asset is uploaded with `type: 'authenticated'` under the `CLOUDINARY_FOLDER` prefix, with a server-chosen public id. Audio uses resource type `video`. URLs are signed (`sign_url: true, type: 'authenticated'`). Original files only: **no transformations, ever**, because they use credits. That includes posters and thumbnails. Playback URLs have **no file extension**: one that differs from the real format makes Cloudinary convert the file. Each upload counts as one transformation by itself (a thousandth of a credit); that can't be avoided.

**Local driver.** For development and tests. Same ticket shape, pointing at `/api/dev-storage`, which checks signatures like the real one, writes to `.local-storage/`, reads durations with `ffprobe`, and serves files with HTTP range support and `Access-Control-Allow-Origin: *`. Those routes return 404 unless `STORAGE_DRIVER=local`, and the module throws at start-up if `local` is chosen while `VERCEL` is set.

### What signed URLs do and don't protect

Cloudinary's expiring links (`auth_token`) and cookie access need its Advanced plan. The free-plan option is a signature that is **not time-limited**: a URL that has been handed out keeps working until the file is deleted. Consequences:

- Sign only after reading the row through the signed-in person's row-level-security client.
- Never log signed URLs, or put them in the MCP output or an export.
- Removing someone from a shared series stops new URLs, not ones they saved. The share dialog says so.

Cloudinary's docs don't say whether authenticated delivery works on the free plan. It does: session 02 proved it, and `pnpm test:live` checks it again.

## Upload and deletion bookkeeping

One table, `storage_deletions`, handles both failed deletes and abandoned uploads.

1. Creating a ticket inserts `(storage_id, owner_id, not_before = now() + 24 h)`. Only the server can write this table; signed-in people have no grant on it.
2. Saving the episode, note or material confirms the asset with the provider first. Then a `before insert or update` trigger, on every table holding a storage id, **claims** the file: it removes the pending row for that id and owner, and refuses the save if there is none. It acts only when the id is new or changed, and a changed id queues the old file for deletion. A row that is already due can't be claimed, because the file may be on its way out.
3. An `after delete` trigger on every table holding a storage id inserts `(storage_id, not_before = now())`, so cascades are covered. For the picture of a note it is an hour later, because a deleted note can be brought back (D59).
   Each storage id is also unique within its table.
4. After a delete, the app tries the due rows at once. The daily job retries the rest and records `attempts` and `last_error`.

The claim in step 2 is a security rule, not only bookkeeping. File ids are visible inside playback URLs. Without the claim, an invited viewer could attach the owner's file to a row of their own through the API, and deleting that row would delete the owner's video.

## Time

- Everything is stored in **episode seconds**, `numeric(10,3)`. Never part seconds.
- A part's `start_seconds` is the sum of the durations before it, computed by the database function that saves parts, never by the caller.
- Calendar days ("due on", "watched on") use the person's time zone from `user_settings.timezone`, filled from the browser on first load.

## Data access

- Server Components read through `src/server/*` using the person's cookie client, so row-level security applies.
- Mutations are server actions. Route handlers exist only for: upload tickets, progress saves (needs `sendBeacon`), notes and unclear moments (must survive a closing page, D51), the room left before an upload (actions wait for each other, and the provider can be slow), search (D68), asking a series (an answer takes a while), what a device keeps (`/api/offline`), export, the daily job, MCP and dev storage.
- Every request that saves a note, an unclear moment or a place says whose it is (`?person=`), and is refused with 401 when someone else is signed in (D121).
- Every action validates input with zod and returns `{ ok: true, data } | { ok: false, message }`. `message` is written for the person using the app.
- The admin client (secret key) is imported only by upload tickets, file deletion, the daily job, the MCP server, invitation acceptance, making accounts (`register`), the People screen, password resets and scripts. Each query there filters by `owner_id` explicitly, except in the daily job and the list of people, which are about everyone. Where it acts for a signed-in person it first checks that their account is active (D153).

## Database rules

- Every table: `id uuid`, `owner_id uuid not null default auth.uid()`, `created_at`. Exceptions keyed by owner alone: `user_settings`, `storage_usage`, `profiles`.
- Row-level security on every table, with explicit `grant`s in the migration; do not rely on new tables being exposed by default.
- Every table also has the restrictive policy `only while active` (`(select public.is_active())`), so a disabled account gets nothing with a token that is still valid. Every definer's function that signed-in people can call asks `public.is_active()` itself (D152).
- On personal tables (`progress`, `notes`, `marks`, `attempts`, `review_items`, `watch_log`) the owner is the person who made the record, not the owner of the series.
- Policies go through `can_view_series(series_id)` and `owns_series(series_id)`, `security definer` SQL functions with `set search_path = ''`. `owns_series` means the owner. `can_view_series` also lets in people who accepted an invitation or were shared with by username and weren't removed, and every active person while the series is public and its owner's account is on (D166). Being allowed to see a public series puts it nowhere: the library, continue watching and `search_all` go through `in_my_library` (own, shared by name, or added with `series_saves`).
- Every active account has a library of its own: series, tags, tokens for Claude and upload tickets need only that (session 19). `is_app_owner()`, or `isAppOwner()` on the server, means the admin, who runs the app: storage reports, invite codes, people, invitations by email, and the laptop commands shown in the app. Nobody can change `user_settings.is_owner` through the API. Series addresses are unique across everyone (D147, D162).
- On `notes` a person may read their own, and those the owner of the series shows them. Every query for "my notes" therefore names `owner_id`.
- A child row's policy checks its parent, so nobody can attach a row to someone else's episode.

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app | |
| `SUPABASE_SECRET_KEY` | server, scripts | |
| `STORAGE_DRIVER` | server, scripts | `local` or `cloudinary` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | server, scripts | in the cloud environment for live tests |
| `CLOUDINARY_FOLDER` | server, scripts | `learn-a-little`; live tests use `learn-a-little-test` |
| `CRON_SECRET` | server | 16 or more random characters. Vercel sends it as `Authorization: Bearer …`. Without it the daily job refuses everyone |
| `INGEST_OWNER_EMAIL` | laptop | whose library the script writes to |
| `GEMINI_API_KEY` | laptop, server | transcripts and asking; optional |
| `LOCAL_MEDIA_BYTES` | browser tests | only with the local driver: a lower limit for videos and recordings (D172). Never above 100 MB |

`src/lib/env.ts` parses them with zod. A missing optional key hides its feature; it never crashes a page.

## Free-plan limits (checked 26 December 2026)

| Limit | Effect |
|---|---|
| Cloudinary: 25 credits; 1 credit = 1 GB stored, or 1 GB streamed over a rolling 30 days, or 1,000 transformations | Original files only; storage meter |
| Cloudinary: 100 MB per video, 10 MB per image or raw file | Compress and split; clear errors |
| Cloudinary: PDF delivery off by default; on in the owner's account since 26 December 2026 | Whoever sets the app up turns it on in Settings → Security. The app says so when a PDF is refused |
| Supabase: paused when database activity is low over 7 days; a few requests a day is enough | Daily job runs several small queries |
| Supabase: built-in email reaches only the organisation's own team, 2 an hour | No feature may depend on email being sent |
| Vercel Hobby: scheduled jobs once a day | One daily job |
