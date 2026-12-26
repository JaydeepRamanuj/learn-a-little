# Handoff 04: player

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Open the app and be watching where you left off in one or two taps.

## State when you arrive

The library works (session 03): series and episodes can be made, filled, ordered and deleted in the browser. Nothing plays yet: rows link to `/watch/<episode id>`, which doesn't exist.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

From session 03:

- `getSeries(slug)` in `src/server/library.ts` already gives each episode's `position`, `finished`, `duration`, `posterUrl` and `origin`. `listSeries()` gives only counts; add progress there for the cards. There is no query for one episode with its parts yet.
- Episode links have `prefetch={false}` so that the missing page causes no errors. Remove that in `src/app/(app)/series/[slug]/page.tsx` when the page exists.
- `LearningStrip` shows a position without pins. `EpisodeMenu` has the origin dialog; the mockup also opens it from the watch page.
- Actions return `Result`; `useSave()` in `src/hooks/use-save.ts` runs one from a form. `no()`, `SIGNED_OUT` and `TRY_AGAIN` are in `src/server/result.ts`. They call `revalidatePath('/', 'layout')`. **Don't do that when saving progress**: it renders the whole page again.
- Add, edit and delete are the only buttons on the series page. "Resume episode 3" goes first there, as in the mockup.
- `tests/e2e/library-person.ts` has a `test` that signs in as someone new and cleans up their files. Use it whenever a test needs a series; the seeded people must keep an empty library.
- `tests/db/library.test.ts` runs real server actions against the database, with the cookie client replaced by a signed-in one.
- There is a `loading.tsx`, so a page's heading can be there before its content. Wait for what you read.
- A toast sits over the bottom of the screen on a phone, and over dialog buttons. Don't use one while a dialog is open.

Session 02 left the notes below, because it built the player's core.

- `src/components/player/controller.ts` already does loading ahead, quick seeks, speed across parts, a blocked autoplay, headphones, errors and trying again. `tests/e2e/player.spec.ts` covers these in a real browser, so task 1 is mostly checking.
- It loads nothing until the first `seek` or `play`. Call `seek(savedPosition)` on opening, also for 0, or no picture appears.
- `player.state` is the same object until something changes, so it fits `useSyncExternalStore` together with `subscribe`.
- It sets the `hidden` attribute on the element that is behind. Give both elements the same place on the page, and don't set `hidden` or `src` from React. CSS that sets `display` on them must not undo `hidden`.
- For a fresh address after an error, `destroy()` it and make a new one with the new URLs, then `seek` to the old position.
- A state change to `playing` or `paused` can come from outside (headphones, lock screen). Save progress from the state, not from button clicks.
- `tests/helpers/player-page.ts` reads the time from the picture. Playwright's `evaluate` counts as a tap; use `onOpen` for anything that must happen without one.

## Tasks

- [x] **1.** Finish `PlayerController`: preload at 20 seconds, fast repeated seeks, speed kept across parts, errors with a fresh URL on retry. Unit tests with fake media elements.
- [x] **2.** Watch page layout for phone and laptop, with timeline (drag, tap, arrow keys, proper slider role), controls, speed Select.
- [x] **3.** Progress saver as plain TypeScript with tests: every 10 seconds, pause, seek, hidden page, failed save. `POST /api/progress` for normal and beacon saves, with watch time.
- [x] **4.** Resume, `?t=`, completion at 90% by playback, finish and mark as not finished.
- [x] **5.** Next-episode countdown with cancel and play now. End of series.
- [x] **6.** Audio episodes and Media Session.
- [x] **7.** Shortcuts, with a help dialog on `?`.
- [x] **8.** Library: continue watching hero with every rule in the spec. Progress on series cards and episode rows.

## Not in this session

- Notes, marks and the side panel's tabs
- Search

## Watch out for

- Nothing creates a person's `user_settings` row or fills `timezone` yet, except `pnpm owner:create`, which leaves the time zone empty. Watch time needs the person's own day, so do it here, on first load.
- iPhone needs `playsinline`, allows one playing element at a time, and blocks autoplay on an element the person hasn't started. Start both elements inside the first tap.
- A tab that was asleep may save an old position when it wakes. The database ignores it because of `recorded_at`; test that.
- A slider that sends an update on every movement will flood the server.

## Done when

- Reloading or opening on another browser resumes within 10 seconds of where playback stopped
- Playback crosses a join without the person doing anything
- Every shortcut works, and none fires while typing
- The player tests in the spec pass

## Outcome

**Built**

- First, from the coordinator: the day in the origin dialog is chosen in shadcn's Calendar in a Popover (`src/components/date-picker.tsx`, D34).
- `/watch/<id>`: `Watch` puts together `Stage`, `Timeline`, `Controls`, `EndCard` and `ShortcutsDialog`. All behaviour sits in `WatchSession` (plain TypeScript, `src/components/player/session.ts`), which owns the `PlayerController` and the `ProgressSaver`.
- `src/lib/progress`: `ProgressSaver` (when to save), `rules.ts` (continue watching, series progress, where an episode opens), `day.ts` (the person's own day).
- `POST /api/progress`; `saveSpeed` and `noticeTimeZone` in `src/server/settings.ts`; `currentSettings()` in `src/server/person.ts`; `getEpisode()` in `src/server/watch.ts`; `freshParts()` for trying again.
- Library: what to continue with, and progress on every card. Series page: "Resume episode 3".

**How each "Done when" line was checked**

- _Reloading or another browser resumes within 10 seconds:_ `tests/e2e/watch.spec.ts`, first test, with a second browser context. Closing the page right after a jump is saved too.
- _Playback crosses a join without the person doing anything:_ the same test, reading the time from the picture.
- _Every shortcut works, and none fires while typing:_ its own test, plus the one about speed, which found that shortcuts died after the speed list had been used.
- _The player tests in the spec pass:_ seek across a join in `player.spec.ts`; resume, countdown, cancel and shortcuts in `watch.spec.ts`. On laptop and phone size.
- A tab that wakes up with an old place, access by someone else, and the day in two far time zones: `tests/db/watch.test.ts`.
- Screens looked at with `verify-ui`, phone and laptop, light and dark: library, series, watch (video, audio, error, end card, speed list), the calendar. The shortcuts dialog was tested but not looked at.

**Left out, or different**

- Task 1 asked for unit tests with stand-ins for media elements. They stay in a real browser (D30).
- Nothing was tried in Safari or on a real phone. Lock-screen buttons were tested by calling what the page registers with the browser.
- The laptop page is one column until the side panel comes in session 07.
