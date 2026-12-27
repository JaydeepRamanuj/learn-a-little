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

- [ ] **1.** Service worker with the app shell and `/offline` only. Test that signed URLs and personal pages are never cached.
- [ ] **2.** Download manager over IndexedDB with tests: progress, cancel, failed part, free space.
- [ ] **3.** `/offline` page with the same player.
- [ ] **4.** Queue for notes, marks and progress, with ids from the device. Tests for double sync, refused items and older positions.
- [ ] **5.** Settings: downloads, sizes, remove.
- [ ] **6.** Browser test with the network off, including a seek across a join and a cleared download.
- [ ] **7.** Run `phase-check` for phase 4.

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

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
