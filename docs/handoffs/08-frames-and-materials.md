# Handoff 08: frames and materials

**Spec:** [`03-phase-2-capture.md`](../specs/03-phase-2-capture.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A picture from the video, a PDF or a link sits next to the notes about it.

## State when you arrive

Notes and unclear moments work on the watch page, the series page and the library. There are no frames and no materials.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

From session 07:

- `Item` (`Note` or `Mark`) and the rules are in `src/lib/capture/items.ts`. `CaptureStore` (`store.ts`) holds one page's items: `put(item, { later })`, `remove(item)`, `receive(items)`, `getState()`. Its tests are the best description.
- Saving goes through `POST /api/capture` to `applyChange()` in `src/server/capture.ts`. `getEpisode()` and `getSeries()` give `captured: Item[]`.
- **`notes` has no `frame_storage_id` yet.** Add it with the claim and deletion triggers. `body_md` must hold words now; give a frame's note a text such as "Saved frame", or change that check.
- **Undo brings a deleted note back under the same id, by adding the row again.** The deletion trigger queues a file as due at once, and a due file can't be claimed. So a deleted frame needs some time first: for instance, a second argument to `queue_stored_file_deletion` for how long to wait.
- `getEpisode()` runs before addresses are signed, so a frame's address belongs in `capturedOf()`. Never put a signed address into local storage; `CaptureStore` keeps whole items there while they are unsaved.
- The watch page's tabs are in `src/components/capture/panel.tsx`, the series page's in `series-capture.tsx`. Add "Materials" to both. `PanelTab` names the first ones.
- `Markdown` (`src/components/capture/markdown.tsx`) is safe to use for a markdown material. It leaves out pictures.
- "Save frame" goes in `controls.tsx`, before "Didn't get this". On a phone that button has a row of its own; the mockup puts the camera beside it.
- On a phone, whatever sticks to the bottom uses `--above-dock` (`globals.css`).

Session 02 left the notes below, about storage.

- **PDF delivery is still switched off in the Cloudinary account** (checked 26 December 2026). Uploading and looking up a PDF works, but its signed URL gives 401 with `x-cld-error: deny or ACL failure`. The owner has to turn the setting on.
- Reading a video's picture through a canvas from a real Cloudinary URL works in Chromium; `tests/live/player.test.ts` does it. The media elements need `crossorigin="anonymous"`.

## Tasks

- [ ] **1.** If keys are set, prove canvas capture and PDF delivery against real Cloudinary URLs first. Record both.
- [ ] **2.** Save frame: `F` and the button, note appears at once, retry on failure.
- [ ] **3.** Migration for `materials`, access tests and the either-or rule first.
- [ ] **4.** Add material dialog for the four kinds. Server checks for link type and size.
- [ ] **5.** Materials tabs on the watch and series pages.
- [ ] **6.** Viewers: PDF with pdf.js on both sizes, image with zoom, markdown read and edit.
- [ ] **7.** Deleting any of these removes its file.

## Not in this session

- Search and tags

## Watch out for

- A tainted canvas throws only when read, not when drawn.
- PDF delivery is off by default in Cloudinary: **Settings → Security → Allow delivery of PDF and ZIP files**. Explain it when a PDF returns 401.
- pdf.js needs its worker file served from this site.

## Done when

- A frame saved during playback appears in the note at the right time
- A ten-page PDF can be read to the end at phone size
- The phase 2 tests about materials pass

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
