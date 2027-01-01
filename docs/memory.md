# Project memory

What a new session needs to know that the code and specs don't show. Keep it short: correct lines that are wrong, remove lines that stopped mattering. Choices go in `decisions.md`, ideas in `backlog.md`.

**This repository is public.** No names, email addresses, account details, keys, signed URLs or real video titles here or anywhere else in it.

## Checked against the real services

| What | Proven? | By |
|---|---|---|
| Authenticated Cloudinary upload through a ticket, and signed playback, on the free plan | yes, bytes identical | `pnpm test:live`, session 02 |
| Unsigned URL, and one with a changed signature, are refused | yes, 401 | `pnpm test:live`, session 02 |
| Range requests give 206; `Access-Control-Allow-Origin` is `*` | yes | `pnpm test:live`, session 02 |
| Canvas read of a Cloudinary video, and two parts playing as one | yes, in Chromium | `pnpm test:live`, session 02 |
| A page may send a file straight to Cloudinary and follow its progress | yes, in Chromium | `pnpm test:live`, session 03 |
| The laptop script: shrink, split, upload, and nothing sent the second time | yes, with short clips, on Linux. macOS, Windows and long recordings not tried | `pnpm test:live`, session 05 |
| Usage report readable | yes; it is updated about once a day and covers the whole account | `pnpm test:live`, session 02 |
| Deleting, and deleting again | yes: `ok`, then `not found` | `pnpm test:live`, session 02 |
| PDF delivery from Cloudinary | yes, since the owner turned on Settings → Security → Allow delivery of PDF and ZIP files: 200, identical bytes, readable by a page. Before that it was 401 | `pnpm test:live`, session 08 |
| Saving a picture from a private video as WebP; a page can read the status of a refused file | yes, in Chromium | `pnpm test:live`, session 08 |
| Playback in Safari and on a real iPhone, above all past a join, into the next episode, and audio with the screen locked | not tried | needs the owner's phone |
| Uploading, and taking a picture from a video, on a real iPhone | not tried. Without a picture the episode is saved with a drawing | needs the owner's phone |
| Installing the app on a real phone | not tried. Chromium reports no problem with the manifest. The card and Settings are tested with a made-up `beforeinstallprompt`; whether Chrome on Android offers it soon enough, and whether Safari's steps read right, is unknown | needs the owner's phone |
| Writing a note on a real phone: the box above the keyboard, the video still in sight | not tried. Imitated in Chromium at 360 px for Android's way (the page gets shorter) and Safari's (`visualViewport` shrinks, and pushes): the note sheet, a note changed in the list, a dialog, the dock (`phone-writing.spec.ts`). Whether Safari and an installed app report the keyboard as imitated, and whether Android scrolls a focused box above it, is unknown | needs the owner's phone |
| Full screen on a real phone: Android's own full screen and the turn sideways, iPhone's covering view with Safari's bars, Back and the edge swipe, playing past a join | not tried. In Chromium the Fullscreen API works and the view covers the page; turning is imitated by the window's size. iPhone has no Fullscreen API for an element and no orientation lock (D183) | needs the owner's phone |
| Double tap, hold for 2× and swiping tabs with a real finger, beside the browser's own gestures (zoom, the menu of a held video, going back by swiping from the edge) | not tried. Mouse events and CDP touch events in Chromium | needs the owner's phone |
| Saving a frame, and reading a long PDF, on a real iPhone. Safari can't write WebP, so frames become JPEG there | not tried | needs the owner's phone |
| Searching on a real iPhone, with the keyboard over part of the results | not tried | needs the owner's phone |
| The daily job started by Vercel itself | not tried. Works when called with the secret | after deployment |
| Gemini transcription | not tried: `GEMINI_API_KEY` was missing in session 10. The shape of requests and answers comes from its docs; the refusal of a wrong key is real. `tests/live/transcribe.test.ts` is ready. The app's way (session 22: a piece of Opus in Ogg through the Files API) is built against the same recorded shape; whether `gemini-transcribe-1` takes `audio/ogg` with Opus inside, and how long ten minutes take, is unknown | `pnpm test:live`, as soon as there is a key; then Transcribe in the deployed app |
| Questions written by a model over MCP, and answered by a person | not tried: the quizzes in tests are written by hand | after deployment |
| Fetching an uploaded file back for the laptop script | yes, identical bytes | `pnpm test:live`, session 10 |
| Reading along on a real iPhone: the list in its own box, following, and letting go under a finger | not tried | needs the owner's phone |
| Gemini embeddings and answers | not tried: `GEMINI_API_KEY` was still missing in session 13. The names of the fields for embeddings were checked against the real service, which refuses unknown ones before it looks at the key. For answers only the docs were there. `tests/live/ask.test.ts` is ready, and prints distances to choose `TOO_FAR` in `src/server/ask.ts` by | `pnpm test:live`, as soon as there is a key |
| Claude Code connecting to `/api/mcp` with a token | yes: `claude mcp add`, then `claude mcp list` said connected, on this container. No model used the tools | by hand, session 11 |
| Downloading an episode from the real Cloudinary, and playing it without a connection | not tried with a real file. The parts are known: a page may read signed files (session 02), and offline play works with the local driver | after deployment |
| Downloads on a real iPhone: how much room Safari gives, when it clears them, and playing from its database | not tried | needs the owner's phone |
| Joining by a link against the hosted Supabase: whether its admin API and its password rules behave as they do locally | not tried | after deployment |
| A claude.ai connector with a token | not tried: it must reach the app over the internet. The way to sign in comes from Claude's docs | after deployment |
| Converting a large video in the browser with Mediabunny, parts that play as one | yes, with generated 1080p video (MP4 and MOV), in Chromium on Linux: memory flat, 10 minutes in under 3 | trial, session 17 |
| Taking the sound out of an episode in the browser, in pieces of Opus in Ogg, and sending them | yes, in Chromium on Linux, from the local driver's addresses, also with the service worker in control. Not from Cloudinary's, and not in Safari or on phones | `transcript-add.spec.ts`, session 22 |
| Making a file over the limit smaller in the app, sending its parts and saving one episode that plays past every join | yes, in Chromium on Linux, at the browser tests' 15 MB limit, with the AAC extension; also with the service worker in control | `large-uploads.spec.ts`, session 21 |
| Converting in Safari, on phones, in Chrome on Windows or macOS, and with a real recording (a phone's HEVC, rotation, variable frame rate, long talks) | not tried. HEVC can't be read by Chromium here, and is refused with the laptop command. Safari has `createSyncAccessHandle` in workers since 15.2 and Mediabunny uses Baseline H.264 there; whether it is fast enough, and whether a phone keeps the tab running with the screen off, is unknown | needs the owner's devices |
| Splitting a file of up to 300 MB in the app without encoding it anew (D202) | yes, with a generated 23 MB MOV, H.264 and AAC, at the tests' 15 MB limit in Chromium on Linux: every picture identical, plays past the join. Real recordings, Safari and phones not tried | `large-uploads.spec.ts` |
| A real 100 MB part to Cloudinary from a page, and a part that comes out over the limit and is made again shorter | not tried: the browser tests' parts are small, and their picture far simpler than a lesson | after deployment |

| Hindi and Gujarati wording | not read by a native reader | needs one |
| Captions, reading aloud (which voices a phone has), keeping the screen on | not tried on a real phone; the browser's parts are stood in for in tests | needs the owner's phone |

## The cloud container (checked 26 December 2026)

- Docker is installed but not running. `scripts/session-setup.sh` starts it.
- Local Supabase works: about 40 seconds on a first start, including the download. `supabase db reset` takes 6.
- Seeded people: `owner@example.com` and `second@example.com`, password in `supabase/seed.sql`. Local only.
- `ffmpeg` 6.1 with libx264 and aac, `psql`, pnpm and Node 22 are installed.
- Playwright 1.63.0 and its browser are installed. That browser plays H.264 MP4 and AAC. Through WebCodecs both it and the full one (`channel: 'chromium'`, 159) encode H.264, VP8, VP9, AV1 and Opus, but not AAC, and can't decode HEVC.
- Each session gets a new container. Only what is pushed survives.

## Repository

- Phases 1 to 5 were built on `claude/cool-fermat-4pidmx` and are merged into `main`. Phases 6 to 9 are on `claude/gallant-meitner-xdq93h`, in pull request 2 into `main`, ready since session 23.
- `main` exists since 26 December 2026, made from the first commit, `3c34d41`, with the owner's permission. Sessions never push to it. GitHub's default branch is still `claude/cool-fermat-4pidmx`, so the pull request of session 16 names `main` as its base.

## Things learned

- 2026-12-26: Supabase CLI commands wait for input when stdin is open (`migration new` hung). Add `</dev/null`.
- 2026-12-26: ESLint 10 prints unmet-peer warnings for three plugins on install. It works; Next.js ships that combination.
- 2026-12-26: Supabase's own `INSERT … RETURNING` needs the select policy to pass on the new row. See D26 before writing a policy on a table that a `can_view_…` function reads.
- 2026-12-26: PostgREST upsert sets every column sent, so it needs an update grant on the key too. `user_settings` has none on `owner_id`: insert with `ignoreDuplicates`, then update.
- 2026-12-26: Database tests that pass at once prove little. Loosen a policy with `psql` on port 54322, see the test fail, then `pnpm exec supabase db reset`.
- 2026-12-26: Cloudinary goes by content, not by name: an `.m4a` or `.mov` that is plain MP4 inside is reported as `mp4`. Asking for `.m4a` then returned a converted, smaller file.
- 2026-12-26: Cloudinary's lookup doesn't mark all audio as audio. No width means no picture.
- 2026-12-26: The owner's Cloudinary account also holds files that aren't this app's. Never list or delete outside this app's folders.
- 2026-12-26: Node ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set. `pnpm test:live` sets it.
- 2026-12-26: Next.js cuts off request bodies over 10 MB that pass through `proxy.ts`. Only development uploads are that large, and they skip it.
- 2026-12-26: `pnpm check` and `pnpm e2e` can run side by side, except that `typecheck` and the build both write `.next`. `pnpm e2e --workers=4` is steady here. The laptop script's tests encode video, so don't add more workers beside them.
- 2026-12-26: `z.union([...], 'message')` ignores its own message when one option comes close. Put the message on the option.
- 2026-12-26: A dialog opened by its `open` prop doesn't call `onOpenChange` on opening. Put a form's state in a component inside `DialogContent`, which is made anew each time.
- 2026-12-26: `shadcn add` offers to overwrite `button.tsx`, which is changed here (D23). Answer no, or restore it afterwards. New parts come with 32 px controls; make them 44.
- 2026-12-26: `next start` can be left running for several test runs: a copy of `playwright.config.ts` with `reuseExistingServer: true`. Delete the copy afterwards.
- 2026-12-26: Playwright counts as a tap: every `evaluate`, and even a locator check, gives the page permission to autoplay. `openPaused` in `tests/e2e/watch.spec.ts` waits for a message from the page instead. After signing in, Chrome also lets later pages of the same tab start by themselves.
- 2026-12-26: shadcn's `calendar.tsx` came without the `ref` on its day button, so the arrow keys did nothing. Fixed here; mind it if the file is ever added again.
- 2026-12-26: Base UI's Select keeps its closed list in the page, hidden. To ask "is a menu open?", check that it can be seen.
- 2026-12-26: shadcn's Slider draws two thumbs for a single number, and gives no way to name them. Changed here: `thumbProps`.
- 2026-12-26: A screenshot right after switching the theme catches colours halfway. Wait for the transition.
- 2026-12-26: PostgREST gives times with microseconds. Pass `recorded_at` on as the text it came as; through a JavaScript `Date` it gets older, and a tab then seems to be behind.
- 2026-12-26: x264 puts a keyframe at least every 250 pictures: 10 seconds at 25 a second. Video can only be split there, so test clips shorter than that stay whole.
- 2026-12-26: Node's `fetch` doesn't cut off an upload that takes longer than 5 minutes (tried with 351 seconds), although its limit for an answer is 300.
- 2026-12-26: A sparse `free` box makes an MP4 of any size without using the disk (`pad` in `tests/helpers/media.ts`).
- 2026-12-26: Playwright's usual small browser reports no installability problems, whatever the manifest is. `tests/e2e/install.spec.ts` starts the full one (`channel: 'chromium'`) with a profile of its own.
- 2026-12-26: Browsers and Node still list old time zone names (`Asia/Calcutta`). `src/lib/progress/zones.ts` turns them into today's.
- 2026-12-26: Base UI's Combobox leaves its box empty when someone clears it and walks away. `time-zone-choice.tsx` controls `inputValue` to prevent that.
- 2026-12-26: Icons are drawn by `node scripts/make-icons.mjs` from `src/app/icon.svg`. Files a browser asks for without signing in must be left out in `src/proxy.ts`.
- 2026-12-26: The daily job works for everyone, so a test that runs it for real would take files other tests wait for. `tests/db/daily.test.ts` narrows it to one person.
- 2026-12-26: The `security-review` skill needs `origin/HEAD`: `git fetch origin main && git remote set-head origin main`. It changes only this container.
- 2026-12-26: `page.route` in Playwright doesn't catch what a closing page sends with `keepalive`. Replace `window.fetch` in an init script instead (`tests/e2e/capture.spec.ts`).
- 2026-12-26: After `pnpm build`, a `next start` that was already running serves broken pages. Stop it first; its process is called `next-server`.
- 2026-12-26: shadcn's `switch` is 18 px high as it comes. Changed here to the mockup's 30, with a larger area to press.
- 2026-12-26: Markdown takes a line that starts with a tag like `<script>` as HTML to the end of the line, links included.
- 2026-12-26: After switching tabs, the old tab stays in the page for a moment. Going through `locator.all()` then waits for controls that are gone. Measure them in one go with `evaluateAll`.
- 2026-12-26: `expect.poll` fails at once when the function it calls throws; `expect(…).toPass()` tries again. To find such a test before a slow machine does: `Emulation.setCPUThrottlingRate` through a CDP session.
- 2026-12-26: A dialog that is just opening is still growing, so `boundingBox()` inside it is a little too small. Use `offsetWidth`, or compare only after it has settled.
- 2026-12-26: Behind an open dialog everything is hidden from Playwright's `getByRole`, the timeline included.
- 2026-12-26: pdf.js draws in the page and reads in a worker, which Next.js builds from `new URL('…', import.meta.url)`. The API and the worker must come from the same package version.
- 2026-12-27: `supabase db reset` while browser tests run breaks them ("unexpected postmaster exit"). Wait for them first.
- 2026-12-27: In newer Chrome `scrollTo` gives back a promise. `useEffect(() => x.scrollTo(…))` then breaks the page when it cleans up. Use braces.
- 2026-12-27: cmdk (shadcn's `command.tsx`) chooses nothing when its whole list is replaced at once, so Enter does nothing. `search.tsx` chooses the first result itself, with a value that differs in every answer. It also takes every Enter pressed inside it, buttons included.
- 2026-12-27: On Base UI's `DropdownMenuContent`, `finalFocus={() => true}` is not the same as leaving it out: it takes the focus back from a dialog that the menu just opened. Pass `undefined` for the usual behaviour.
- 2026-12-27: A link with `buttonVariants(…)` needs `cn(…)` around it, or `outline` has no border.
- 2026-12-27: After a pause of the container Docker is down, and so is Supabase. Run `./scripts/session-setup.sh` again, and push after every task.
- 2026-12-27: Supabase may fail to start with "address already in use" on 54322 with nothing there: some program's outgoing connection got that port. `SUPABASE_DB_PORT=54422 ./scripts/session-setup.sh` gets round it. Then set the same variable for every `supabase` command, and `TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres` for the tests.
- 2026-12-27: `openPaused` in `tests/e2e/watching.ts` needs the strict autoplay setting at the top of the test file (`document-user-activation-required`). With the loose one it waits for ever.
- 2026-12-27: PostgREST gives at most 1,000 rows, and says nothing when there were more. `getTranscript` asks page by page.
- 2026-12-27: The free Gemini plan takes 100,000 tokens a minute, and a second of sound is 25: about 66 minutes of sound. One longer recording may never fit.
- 2026-12-27: ffmpeg here can speak: `-f lavfi -i "flite=text='…'"`. Good for a test that needs words. Other computers' ffmpeg often can't.
- 2026-12-27: The clone in a new container holds only 50 commits, so the branch may look as if it had split from GitHub's. `git fetch --unshallow origin claude/gallant-meitner-xdq93h` shows that it hasn't.
- 2026-12-27: `mcp-handler` 2 needs `@modelcontextprotocol/server`, not `@modelcontextprotocol/sdk`, and whole zod objects. Its client package can be given a `fetch` that calls the route directly: a real client without a server (`tests/db/mcp.test.ts`).
- 2026-12-27: Taking the owner filters out of `src/server/mcp.ts` one by one shows which tests watch them. Those on the series, transcript and questions of an episode are a second lock; no test can fail without them alone.
- 2026-12-27: A page that was just loaded can be seen before React has taken it over, and a press in between is lost. `signIn` in `tests/e2e/library-person.ts` waits for that. `__reactProps` on a button is there too early to go by.
- 2026-12-27: A test with a fixed `Date` must stand in the past: with a later one the Supabase client takes its session for expired.
- 2026-12-27: Rows inserted in one statement have the same `created_at`, so ordering by it alone is a matter of luck.
- 2026-12-27: After a server action with `revalidatePath`, the page gets new props while its client components keep their state. `Round` therefore keeps the questions it began with.
- 2026-12-27: Google's own list of its API, `https://generativelanguage.googleapis.com/$discovery/rest?version=v1beta`, needs no key and is clearer than its docs. The Interactions API isn't in it.
- 2026-12-27: Browser tests run with `GEMINI_API_KEY=not-a-key` and answer `/api/ask` themselves. What the server does with Google's answers is tested in `tests/db/ask.test.ts`, with only Google's part of `fetch` replaced.
- 2026-12-27: A Server Component can't give a function to a client one, not even `getAriaValueText`. Types don't notice; the page breaks. `aria-valuetext` does the same.
- 2026-12-27: Scripts can use `src/server/*-rows.ts`, which don't touch cookies. `transcriptLines` moved to `transcript-rows.ts` for that.
- 2026-12-27: `context.setOffline` in Playwright lets through what a closing page sends with `keepalive`. Ask the database before reloading, not after.
- 2026-12-27: The service worker is built while pages are generated, from the files in `.next/static`. `next start` serves it; `pnpm dev` doesn't register it.
- 2026-12-27: `makeVideo` can tell its time by the picture for about 10 seconds only. Use two short parts.
- 2026-12-27: Running `pnpm test` beside `pnpm e2e` makes the storage tests time out (5 seconds). They pass alone.
- 2026-12-27: What a Server Component gives must not be the only place a notice is shown: a page that goes away takes its toast along. `told()` in `src/components/offline/device.ts` remembers only what was really read.
- 2026-12-27: Two requests that make the same account at once: the second fails with a plain 500, "Database error creating new user", not `email_exists`. `join` looks whether the account is there now.
- 2026-12-27: A test that removes someone's row in `user_settings` also takes away that they own the app, and they can't make a series afterwards.
- 2026-12-27: Enter adds a line in every note box (D182); Ctrl+Enter saves. At phone size the new note is in a sheet: `noteBox(page, info)` in `tests/e2e/watching.ts` opens it.
- 2026-12-27: axe-core finds in seconds what screenshots don't show: contrast, names, roles. `tests/e2e/accessibility.spec.ts` runs it; it can't tell whether a page makes sense.
- 2026-12-27: Row-level security hides a refused delete: no error and no rows. Ask for the deleted rows back (`.select('id')`), and look whether the person can still see the parent.
- 2026-12-27: `playwright` tests are read as CommonJS here, so `import.meta` doesn't work in them.
- 2026-12-27: On a phone with a slow connection (1.6 Mbit/s, a processor four times slower) the library shows after 1 second on the first visit and 0.3 after that. The first picture of a video took 5 seconds; its poster stands there meanwhile.
- 2026-12-27: A test that fails once on GitHub and never here may be right. "Closing the page right after a jump" failed there because of a real race on the server; making the first of two requests wait showed it.
- 2026-12-27: Chrome looks for a new service worker about 2 seconds after a page was loaded, not at once; 3 when the check of the page before comes first. The test for a new version failed once on GitHub with 5 seconds, was never reproduced here, and waits 15 now.
- 2026-12-30: Playwright's `browser.newPage()` is off the record: the origin private file system is then in memory, and writing 100 MB there costs 100 MB of the browser process. `launchPersistentContext` writes to disk.
- 2026-12-30: Mediabunny leaves out a track it can't encode or decode and still succeeds: look at `discardedTracks`.
- 2026-12-30: A banned account's token stops counting as signed in in `src/proxy.ts` (`getClaims` comes back empty), while a page could still read it a moment before. Routes a disabled person must reach go in its list of open paths.
- 2026-12-30: The seeded people's ids share their first 8 characters, so their usernames are `user_00000000` and `user_000000000000400`.
- 2026-12-30: `profiles` can't be read with `select('*')` by signed-in people (column grants). Name the columns.
- 2026-12-30: A browser's AAC frames make each part about 10 ms longer in sound than in picture. Ten minutes in two parts came out 600.02 seconds long.
- 2026-12-30: Playwright's `setInputFiles` with a path hands the path to the browser, which reads the file while uploading. Delete the folder only after the upload is done.
- 2026-12-30: A new migration's name must sort after the last pushed one; `supabase migration new` uses the clock, which can be earlier than names chosen by hand. Rename it.
- 2026-12-30: A function that returns `setof public.series` can be read with embeds: `rpc('my_library').select('…, episodes (…)')`. `listSeries` does.
- 2026-12-30: An insert with `ON CONFLICT DO NOTHING` (upsert with `ignoreDuplicates`) still runs the insert policy's check, so it fails where the policy refuses a second row. Look first, then insert.
- 2026-12-30: Playwright's own actions count as a tap, so `requestFullscreen` succeeds where a real turn of the phone would be refused, and then `setViewportSize` fails ("restore it to normal state first"). `full-screen.spec.ts` takes the API away for the test of turning.
- 2026-12-30: Behind an open sheet or dialog the player's buttons and timeline are hidden from `getByRole`; ask `[data-status]` or `input[aria-label="Position"]` instead. In full screen the page's timeline is still there, so name the full view (`[data-full]`) in locators.
- 2026-12-30: `inert` doesn't hide elements from Playwright's `getByRole`; the full screen controls are left out of the page while hidden.
- 2026-12-30: A box removed while it has the focus says nothing (`blur` doesn't come). Closing the note sheet calls `typing.closed()` itself, which also forgets a press whose release was never seen (it happened in Chromium under load).
- 2026-12-30: A paused video says `loading` until it has its picture (`controller.ts`). What goes on after a pause must take both.
- 2026-12-30: The browser takes a moment to go full screen; Back can come first. `useFullScreen` leaves it again once it is done (`wanted`).
- 2026-12-30: In the browser tests, the box of a frame's note opens and scrolls itself into view; a click right after can land beside its target at phone size. Tests leave that box first (Escape) unless they write in it.
- 2026-12-30: `pnpm dlx shadcn add sheet` writes `import { cn } from "cn"` and a 28 px close button. Fixed in `ui/sheet.tsx`; answer no to overwriting `button.tsx`.
- 2026-12-30: Database test files run side by side, and a public series of one is visible to the people of all. A test that reads everything a person can see must leave out public series of others (`withoutPublic` in `every-table.test.ts`); Discover tests search by a username of their own.
- 2026-12-30: Base UI's Combobox with answers from the server: `filter={null}`, and ignore `onInputValueChange` with reason `item-press`. Disabling its input while saving throws the focus to the page.
- 2026-12-30: In Mediabunny `new Quality(1_500_000)` is a quality factor, not a bit rate; then no H.264 level fits and the picture is left out without an error. Write `new Quality({ bitrate })`.
- 2026-12-30: `createSyncAccessHandle` exists only inside workers; asked about on the page, it looks missing.
- 2026-12-30: Turbopack's worker bootstrap reads `#params=` from its own address. A copy kept by the service worker loses it. Browser tests block the service worker, so a test with `serviceWorkers: 'allow'` is the only one that sees such a thing.
- 2026-12-30: A worker's `error` event that fires before `onerror` is set is lost: attach the listeners right after `new Worker`, before any `await`.
- 2026-12-30: The old dropped-range crash of the local driver (`Readable.toWeb`) didn't show in a unit test or in a plain Node server. `readPart` in `local.ts` reads only when asked and never touches a closed controller; the browser tests' log shows no `ERR_INVALID_STATE` since.
- 2026-12-30: A test that answers `/api/transcribe` with `page.route` can see the piece's bytes in `postDataBuffer()`: an Ogg file begins with `OggS`.
- 2026-12-30: The Transcribe status says "piece 2" while that piece's sound is still being taken out, before it is sent. A test that stops it "during the second request" must wait for the request itself.
- 2026-12-30: A server action given a function by a test runs `revalidatePath`; tests of actions mock `next/cache`.
- 2026-12-30: The `person` fixture of `library-person.ts` signs in only when a test asks for it. A test that needs to be signed in but not the person: `test.beforeEach(({ person }) => …)` (`install-card.spec.ts`).
- 2026-12-30: `offsetHeight - clientHeight` counts borders too: a tab list with `border-b` looks like a 1 px scrollbar. Take the borders off.
- 2026-12-30: `pnpm dlx shadcn add spinner` gives a Spinner with `role="status"` and `aria-label="Loading"`; inside a button that would change its name. `Button`'s `pending` hides it from screen readers and sets `aria-busy`.
- 2026-12-30: A hidden file input opened from a menu item still fires Playwright's `filechooser` (`pictures.spec.ts`). A browser's install offer can be made up as a plain `Event('beforeinstallprompt')` with a `prompt` method.
- 2026-12-30: Base UI's tab list scrolls its chosen tab into view when it first counts its tabs, a moment after React has taken the page over. Until then every tab has `tabindex="-1"`. A test that presses a tab sticking out past the edge (Ask on a phone) waits for one tab with `tabindex="0"` first (`openTab` in `ask.spec.ts`).
- 2026-12-30: Right after a load, React's streamed part of a page can stand twice for a moment: in place, and in a hidden `<div id="S:0">` outside `main`. `getByText` then fails at once on strict mode instead of waiting. Look inside `getByRole('main')`.
- 2026-12-31: To try an upgrade locally: put `main`'s migrations in `supabase/migrations` (`git archive origin/main supabase/migrations | tar -x`), `db reset`, load data with `psql`, then `git checkout supabase/migrations` and `supabase migration up`. Rows made by hand need storage ids of the local driver's form (`local/<uuid>.mp4`), each with a pending row in `storage_deletions`, and ids that are real version-4 UUIDs, or pages refuse them as not found. A `git worktree` of `origin/main` with its own `.env.local` runs the old app on the same database.
- 2026-12-31: A test that ends while a write it started is still running can deadlock with deleting its person in the cleanup ("Database error deleting user"). Wait for what was written, in the database, before the end.
- 2026-12-31: `pictures.spec.ts` "the owner changes the pictures…" failed once on GitHub with the cover's menu still open 5 seconds after its picture was changed; never here in 78 runs. The test after it in the same file had the same kind of trouble in 22c.
- 2026-12-31: A value only the browser has (`useSyncExternalStore` with another server snapshot), read while the page is arriving, draws it again and it shows twice for a moment. Seen with the sidebar and with the settings cookie; `tests/e2e/shell.spec.ts` watches for it on a slowed phone.
- 2026-12-31: A sentence of the app is found by its English in `src/lib/i18n/words.ts`. Change the wording there and where it is used together; curly and straight apostrophes are different keys.
- 2026-12-31: A name beside an icon is drawn with `data-label` and CSS, so that it isn't part of the page's text.
