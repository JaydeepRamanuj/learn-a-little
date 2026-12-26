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

- PDF delivery was off in the Cloudinary account when this was written. It has been on since 26 December 2026.
- Reading a video's picture through a canvas from a real Cloudinary URL works in Chromium; `tests/live/player.test.ts` does it. The media elements need `crossorigin="anonymous"`.

## Tasks

- [x] **1.** If keys are set, prove canvas capture and PDF delivery against real Cloudinary URLs first. Record both.
- [x] **2.** Save frame: `F` and the button, note appears at once, retry on failure.
- [x] **3.** Migration for `materials`, access tests and the either-or rule first.
- [x] **4.** Add material dialog for the four kinds. Server checks for link type and size.
- [x] **5.** Materials tabs on the watch and series pages.
- [x] **6.** Viewers: PDF with pdf.js on both sizes, image with zoom, markdown read and edit.
- [x] **7.** Deleting any of these removes its file.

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

**Built**

- `F` and "Save frame" (`WatchSession.frame()`, `drawFrame()`, `Frames`). The note is there at once with the picture from this device; a failed upload keeps both and offers "Try again".
- `notes.frame_storage_id`, with the claim trigger and a deletion trigger that waits an hour, so undo brings the picture back (D59).
- `materials`: table, rules, `addMaterial`, `changeMaterial` and `deleteMaterial` in `src/server/materials.ts`, and `src/components/materials` with the tab, the dialog and the viewers.
- `pdfjs-dist` was added. `sendFile()` and `UploadRefused` moved to `src/lib/uploads/send.ts`.

**Proved first, against the real Cloudinary** (`tests/live/materials.test.ts` and the storage contract): a WebP picture from a private video, a private PDF read by a page of another site with identical bytes, and a 401 whose status the page can see.

**Done when**

| Line | Checked how | Result |
|---|---|---|
| A frame saved during playback appears in the note at the right time | `materials` (browser), phone and laptop: the time drawn in the saved picture is compared with the note's, before and after a reload | within 0.3 s |
| A ten-page PDF can be read to the end at phone size | `materials` (browser): pages 1, 5 and 10 are drawn and have their words; zoom in and out keeps the place | works |
| The phase 2 tests about materials pass | both or neither parent refused by the database, `javascript:` link refused by the app and the database, `<script>` and `onerror` do nothing, file over 10 MB refused with its size | pass |

Deleting: the file of a material goes at once, also with its episode; the file of a note goes an hour later, at the next clean-up. Loosening the new rules and triggers made eleven tests fail.

The watch and series pages with their new tabs, the dialog and the three viewers were looked at on phone and laptop size, light and dark, with a very long and a Devanagari title. No errors in the console, and nothing scrolls sideways.

**Left out, or not tried**

- Links inside a PDF can't be pressed; its words can be selected.
- A picture that wasn't sent before a reload is gone, and its note stays (D58).
- A real iPhone. See the table in `docs/memory.md`.
