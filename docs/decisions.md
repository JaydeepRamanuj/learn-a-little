# Decisions

Newest last. Add an entry when a choice would surprise someone reading the specs, or when a spec changes. Never rewrite an old entry; add a new one that replaces it.

Format: what was decided, why, and who decided (**owner** or **agent**). The owner can overturn any agent decision.

| # | Date | Decision | Why | By |
|---|---|---|---|---|
| D1 | 2026-12-26 | The app is called Learn-a-little. "Manan" in the mockup was a working name. | Owner's choice | owner |
| D2 | 2026-12-26 | Build all five phases, then one pull request. The pause after phase 2 is dropped. | Owner's choice, knowing later phases are built without feedback from real use | owner |
| D3 | 2026-12-26 | A new Supabase project of its own, created by the owner at deployment. Sessions use local Supabase. | Owner's choice | owner |
| D4 | 2026-12-26 | Compress and split are built in phase 1. | Some videos are over 100 MB | owner |
| D5 | 2026-12-26 | Sessions may test against the owner's real Cloudinary account, with small clips in `learn-a-little-test`, deleted afterwards. | Owner agreed to add the keys | owner |
| D6 | 2026-12-26 | Cloudinary free plan for media; no R2, YouTube, Supabase Storage or HLS. | From the brief | owner |
| D7 | 2026-12-26 | Signed URLs that don't expire. | Cloudinary's expiring tokens need its Advanced plan (docs checked). Its time-limited download link costs double the bandwidth. | agent |
| D8 | 2026-12-26 | A local storage driver with the same ticket shape as Cloudinary. | Every session can test uploads and playback without keys or credits | agent |
| D9 | 2026-12-26 | Posters are captured on the device (browser or ffmpeg), not made by Cloudinary. | Transformations use credits | agent |
| D10 | 2026-12-26 | Origin details are their own table, `episode_origins`. | Row-level security works on rows. In phase 5 viewers must see episodes but not the Google account or prompt | agent |
| D11 | 2026-12-26 | `watch_log` moves to phase 1. | The brief offers this so the weekly goal counts from the beginning | agent |
| D12 | 2026-12-26 | Email and password login. | Supabase's built-in email sends 2 an hour, only to the project's own team, so magic links would lock people out | agent |
| D13 | 2026-12-26 | Phase 5 invitations are links the owner copies and sends. | Same email limit. Custom email sending can be added later | agent |
| D14 | 2026-12-26 | Transcribe each episode in one request with `gemini-transcribe-1`, not 10-minute pieces. | It handles up to 8 hours with word timestamps, so pieces and offset correction aren't needed | agent |
| D15 | 2026-12-26 | "90% watched" means playback reached 90%, not a seek. | Jumping to the end to check something shouldn't finish an episode | agent |
| D16 | 2026-12-26 | The weekly goal counts real time spent, not video time. | 30 minutes of video at 2x is 15 minutes of learning time | agent |
| D17 | 2026-12-26 | Invited people don't get quizzes, tags, Ask or MCP. | Quizzes are written from the owner's private notes and marks; Ask uses the owner's key | agent |
| D18 | 2026-12-26 | No service worker until phase 4. The manifest alone makes the app installable. | A caching worker before it is needed only causes stale pages | agent |
| D19 | 2026-12-26 | A coordinator session starts each build session. | Sessions that start each other can only go 8 deep, and there are 16 | agent |
| D20 | 2026-12-26 | A stored file must be claimed from the person's own pending upload before a row can point to it. | File ids show in playback URLs, so an invited viewer could otherwise attach, and then delete, the owner's video | agent |
| D21 | 2026-12-26 | Next.js `cacheComponents` is off, although new apps start with it on. | Every page is private and different per person, so there is nothing to prerender. It also keeps left pages mounted but hidden, which is a trap for a video player. The next major version turns it on for everyone; revisit then | agent |
| D22 | 2026-12-26 | TypeScript 6.0, not 7.1. | `typescript-eslint` and `eslint-config-next` accept only versions below 6.1 | agent |
| D23 | 2026-12-26 | shadcn/ui on Base UI (`base-nova`), its current default, not Radix. Control sizes, text sizes and radii are changed in `src/components/ui` and `globals.css` to the mockup's. | shadcn's own sizes are 32 px, and touch targets must be 44 px | agent |
| D24 | 2026-12-26 | `storage_deletions.owner_id` does not reference `auth.users`. | Deleting an account must still leave a record of the files to delete | agent |
| D25 | 2026-12-26 | Signing out ends the session on that device only. | Signing out on the laptop shouldn't stop the phone | agent |
| D26 | 2026-12-26 | The policy that lets someone see a series also names the owner directly, beside `can_view_series`. | A row being inserted isn't visible to that function yet, so "insert and return the row" would be refused | agent |
| D27 | 2026-12-26 | Playback URLs carry no file extension, and storage ids no format. | A wrong extension makes Cloudinary convert the file, which costs credits and isn't the original (seen live) | agent |
| D28 | 2026-12-26 | An upload is checked for being the right kind (video, audio, image, PDF), not for the exact type the browser named. | Many `.m4a` and `.mov` files are plain MP4 inside and would be refused | agent |
| D29 | 2026-12-26 | The Cloudinary driver uses the SDK only to sign, and `fetch` for the requests. | Scripts then upload exactly as browsers do, and real answers can be replayed in tests | agent |
| D30 | 2026-12-26 | `PlayerController` is tested in a real browser only, by reading the time from the picture. | Stand-ins for media elements would test themselves; the bugs are in how browsers behave | agent |
| D31 | 2026-12-26 | In "Add episodes" the series is chosen first, above the box for files, and uploads start as soon as files are chosen. Uploads go on after the dialog closes. | In the mockup files come first, but then they could start in the wrong series. A long upload shouldn't hold someone on one screen | agent |
| D32 | 2026-12-26 | Ordering is a separate list behind "Change order", for series and episodes alike, built on `@dnd-kit/core` and `sortable`, not the newer `@dnd-kit/react`. | Handles on every row get in the way of watching, and a phone has no room for them. The newer package is still below 1.0 | agent |
| D33 | 2026-12-26 | Dates are entered in shadcn's `Input` with `type="date"`, not a calendar in a popover. | It is one optional field, and the device's own date entry is better on a phone | agent |
| D34 | 2026-12-26 | Replaces D33: a date is chosen in shadcn's Calendar inside a Popover (`src/components/date-picker.tsx`), with "Clear the day". Its caption is plain text with arrows, because shadcn's dropdown caption is a native `select`. | The owner's rule: shadcn components, never native equivalents | owner |
| D35 | 2026-12-26 | Playing on to the very end also finishes an episode, even when the 90% mark was skipped over. Jumping to the end still doesn't. | Someone who skips the last bit before the outro would otherwise never finish it, and "continue watching" would point at its last second for ever | agent |
| D36 | 2026-12-26 | "Continue watching" follows the series watched last: its latest episode if unfinished, otherwise its next unfinished one, wrapping round to skipped ones. Only when that series is finished does it offer another. | The spec's two sentences disagree when episode 1 of A was finished today and B was left halfway last week. Going on with A is what someone expects | agent |
| D37 | 2026-12-26 | A save sends its age in milliseconds, not the time it was made. The server works out `recorded_at`. | A device with a wrong clock would otherwise be refused, or would overwrite newer places | agent |
| D38 | 2026-12-26 | The two media elements are made once and kept from one episode to the next, outside React (`src/components/player/media.ts`). Audio has its own pair of `audio` elements. | Safari lets an element start by itself only if it was there during a tap, and the next episode starts by itself. Phones stop videos when the screen locks | agent |
| D39 | 2026-12-26 | "Finish episode" shows the same card with the 5-second countdown as a natural ending. | The mockup opens the recap dialog there, which comes in session 10 | agent |
| D40 | 2026-12-26 | Dragging the timeline moves the video when it is let go, and shows the time meanwhile. | Every step on the way would download another piece of the video, and bandwidth costs credits | agent |
| D41 | 2026-12-26 | The time zone is taken from the browser only while none is known. | A journey shouldn't move someone's days; Settings can change it (session 06) | agent |
| D42 | 2026-12-26 | Every save names its browser tab and the newest place that tab has heard of. The database refuses the place when another tab or device has saved since, and answers with the newer one; the tab stops, moves there and says so. A tab saves as soon as it plays again, so waking up and pressing play need nothing special. | Noticing a long sleep would miss a tab that was only paused, a device without network, and two devices playing at once. Here the database decides, whatever the tab does | agent |
| D43 | 2026-12-26 | The script goes by what is inside a file. An `.mp4` with only sound becomes an audio episode, converted to `.m4a`. Shrunk video is always 8-bit colour. | The browser refuses such files; a laptop can just fix them. Browsers don't play the 10-bit video some recorders make | agent |
| D44 | 2026-12-26 | A file that failed and is added on a later run goes in front of the files after it, not last. `reorder_episodes` therefore also works with the secret key. | The browser keeps name order too, whatever finishes first | agent |
| D45 | 2026-12-26 | An episode deleted in the app is added again by the next run while its file is still in the folder. | The spec skips "an episode that exists". The other choice would hide files for good, for a reason nobody remembers. The guide says so | agent |
| D46 | 2026-12-26 | Settings offers three themes: same as device, light, dark. The mockup has one switch. | The button in the top bar already switches. Once used, nothing could make the app follow the device again | agent |
| D47 | 2026-12-26 | Before an upload would pass 80%, "Add episodes" asks "Upload anyway?" and sends nothing until then. It counts the files chosen, those still uploading, and those added since a day before the provider's report. Without an answer in 5 seconds files are added without asking. | The provider counts about once a day, so its report misses today's files. Counting some twice only asks early. A warning must never block uploading | agent |
| D48 | 2026-12-26 | In the storage meter, "streamed" is a lighter brand colour, not the mockup's amber. | Amber means "unclear" and nothing else | agent |
| D49 | 2026-12-26 | The daily job answers 500 when a step failed, after running the others. A file that couldn't be deleted isn't a failed step. | A failed run is visible in Vercel's log, and nobody reads the counts. Single files are tried again anyway | agent |
