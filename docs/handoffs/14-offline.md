# Handoff 14: offline

**Spec:** [`05-phase-4-extend.md`](../specs/05-phase-4-extend.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

An episode downloaded at home plays on the train, and notes made there come back.

## State when you arrive

Asking a series and the weekly goal work. `GEMINI_API_KEY` was still missing in session 13, so nothing about Gemini is proven except its refusal of a wrong key. Offline needs none of it.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`. A Gemini key now: `pnpm test:live`, record the result in `docs/memory.md`, and choose `TOO_FAR` in `src/server/ask.ts` by the distances it prints.

What there is:

- `PlayerController` (`src/components/player/controller.ts`) takes `PlayablePart[]` with a `url` each, so object URLs fit without a change. The media elements live outside React (D38).
- `CaptureStore` (`src/lib/capture/store.ts`) already keeps unsaved notes and marks on the device, by person and episode, with ids made there; `POST /api/capture` can be sent twice without harm (D51, D52). Build the queue on that rather than beside it. What it doesn't do: send from any page, or set aside what is refused for good.
- Progress goes through `src/lib/progress/saver.ts` and sends its **age**, not its time (D37), and names its tab (D42). A place saved offline for hours needs its age worked out when it is sent. The database already refuses an older place.
- `transcriptLines()` is in `src/server/transcript-rows.ts` now. `getTranscript()` is what a page asks.
- On the device there are now, all in local storage under `learn-a-little:`: drafts, unsaved notes and marks, and `learn-a-little:asked:<person>:<series>` with the last questions and answers. **Signing out must clear them too**; today it leaves them.
- Watching offline counts for the weekly goal: the server takes the calendar day from the age that is sent (`src/server/progress.ts`). Time watched on two days must therefore be sent as two saves, each with its own age.
- `src/proxy.ts` sends people who aren't signed in to `/login`. `/offline`, the service worker and its files must be left out there.
- The Ask tab needs a connection. Offline it says "Couldn't reach Learn-a-little" and keeps the question.

## Tasks

- [x] **1.** Service worker with the app shell and `/offline` only. Test that signed URLs and personal pages are never cached.
- [x] **2.** Download manager over IndexedDB with tests: progress, cancel, failed part, free space.
- [x] **3.** `/offline` page with the same player.
- [x] **4.** Queue for notes, marks and progress, with ids from the device. Tests for double sync, refused items and older positions.
- [x] **5.** Settings: downloads, sizes, remove.
- [x] **6.** Browser test with the network off, including a seek across a join and a cleared download.
- [x] **7.** Run `phase-check` for phase 4.

## Not in this session

- Background sync features that only some browsers have

## Watch out for

- Service workers keep old versions alive. Test an update from one build to the next.
- iPhone clears storage that isn't used, and limits it.
- Signing out on a shared device must leave nothing behind.

## Done when

- An episode plays with the network off in a real browser
- A note made offline appears once after reconnecting
- Phase 4's "Done when" is walked through

## Outcome

**Built**

- `src/app/sw.ts`, built by `src/app/serwist/[path]/route.ts`: keeps the app's files and `/offline`, and shows `/offline` when a page can't be reached (D110, D111).
- `src/lib/offline`: `Downloads` (fetching, cancel, what is lost, bringing up to date), `Shelf` (IndexedDB), `Places` (where someone got to), `sync` (sends what was kept). `GET /api/offline` gives what a device keeps; `GET /api/capture` what the server has, before notes are sent.
- `/offline` plays downloads with the ordinary `Watch` page and an `offline` prop, so notes, unclear moments, transcript, recap and the next episode work there too.
- Download in the menu of an episode, "Offline episodes" and "Couldn't be saved" in Settings, and a sign-out that warns and then clears the device.

**"Done when", checked in Chromium, at both sizes**

- _An episode plays with the network off:_ opened at `/`, played, sought to the second file and back, and through the join, with the time read from the picture (`tests/e2e/offline.spec.ts`).
- _A note made offline appears once after reconnecting:_ the same test, and sent three times over the API in `tests/db/offline.test.ts`.
- _Phase 4's "Done when":_ the table below.

**Phase check**

| Behaviour | Checked how | Result |
|---|---|---|
| An answer citing a chunk that wasn't given; not covered; a transcript that gives instructions | `tests/unit/ask-gemini.test.ts`, `tests/db/ask.test.ts` | right, with answers written by hand |
| Another owner's series | `tests/db/ask.test.ts` | nothing, and Google isn't asked |
| A question gets an answer with correct timestamps | `tests/e2e/ask.spec.ts` | the moments open at their second. **Not proven with real Gemini**: no key |
| Week boundary ahead of UTC | `tests/db/week.test.ts`, `tests/unit/week.test.ts` | right |
| Nothing personal and no signed address is cached | `tests/e2e/offline.spec.ts`, `tests/unit/downloads.test.ts` | right |
| Download broken off, too short, refused, cancelled, device full | `tests/unit/downloads.test.ts`; broken off also by hand | leaves nothing, says why |
| Play offline, across a join | `tests/e2e/offline.spec.ts` | right |
| Offline note synced twice | `tests/unit/offline-sync.test.ts`, `tests/db/offline.test.ts` | one note |
| Refused for good | `tests/unit/offline-sync.test.ts`, `tests/e2e/offline.spec.ts` | set aside, shown, not sent again |
| Older place against a newer one | `tests/db/offline.test.ts` | the newer stays, both count for the week |
| Download cleared by the browser | `tests/e2e/offline.spec.ts` | "Removed by the browser", and can be had again |
| From one build to the next | `tests/e2e/offline.spec.ts`, with a server that imitates a second build | the new one takes over, nothing old is left |
| Signing out | `tests/e2e/offline.spec.ts` | warns, then no record or key is left |

The security review and the code review were done in this session without subagents, as `CLAUDE.md` asks. No security problem was found. The reviews and the tests led to these changes: another tab's files were deleted by a cancelled download; the notice about a refused note was lost when its page was left; nothing was tried again when the first request after a lost connection failed.

**By hand:** screenshots at both sizes in light and dark of the menu, the question before a download, a download on its way and failed, Settings, the sign-out warning, the list, an episode and its end offline, with a 120-character and a Devanagari title.

**Left out:** covers (they are drawn), materials and saved frames offline (D115), and exact watch time when an answer is lost (D119).

**Not proven:** anything on a real iPhone, and a download from the real Cloudinary into the browser's database.
