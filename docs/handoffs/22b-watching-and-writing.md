# Handoff 22b: watching and writing on a phone

**Spec:** [`10-phase-9-polish.md`](../specs/10-phase-9-polish.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Watch full screen on a phone and write notes and doubts without anything in the way.

## State when you arrive

- Phases 6 to 8 are built. Session 22 added transcripts in the app (D176 to D179): the empty Transcript tab of one's own episode has **Add a subtitle file** and, with Ask, **Transcribe**, in `src/components/transcript/add-transcript.tsx`. Nothing about the player or note writing changed.
- The watch page is `src/components/player/watch.tsx`, which holds the stage, the controls (`controls.tsx`, `timeline.tsx`) and the panel of tabs (`src/components/capture/panel.tsx`: Notes, Unclear, Transcript, Materials). Writing a note is `composer.tsx` and `text-box.tsx` in `src/components/capture/`; "Didn't get this" and its reason are there too. Keyboard shortcuts are `src/components/player/shortcuts.ts`; the lock screen is `lock-screen.ts`.
- `docs/memory.md` lists what was imitated in Chromium for a phone keyboard ("Writing a note on a real phone"). Browser tests press Enter to save in some places and use the button at phone size ("With a finger Enter adds a line", Things learned).
- Browser tests: `pnpm e2e` took about 9½ minutes here and about 13 of 15 on GitHub. Keep new tests short, and run only your files while you work (`pnpm exec playwright test tests/e2e/<file> --trace off`).
- A test that opens a video and stays on the page should use `openPaused` (`tests/e2e/watching.ts`), or the video plays to its end and the recap dialog covers everything.
- `pnpm check` and `pnpm e2e` pass. First thing: reproduce the covered input at 360 px with the keyboard imitated, as `capture.spec.ts` "everything about notes fits the screen and a thumb" does.

## Tasks

- [x] **1.** Reproduce the covered input, find the cause, test first, fix it everywhere.
- [x] **2.** Text areas: 3 lines, Enter adds a line, Ctrl/Cmd+Enter saves. A saved frame opens its box.
- [x] **3.** "Didn't get this" dialog and Play that again.
- [x] **4.** The Note button and sheet on phones.
- [x] **5.** Full screen, with its controls.
- [x] **6.** Double tap, press and hold, the time while dragging, swiping between tabs.

## Not in this session

- Install, pictures, menus, spinners (session 22c)

## Watch out for

- Tests press Enter to save today. Change them to the new rule; don't delete them.
- The player is `src/components/player/`; parts change under it, so full screen must wrap the stage, not one video element.
- iPhone Safari has had no full screen for a page's own element. Check, and say what stays unproven.
- Gestures and the existing tap, keyboard shortcuts and lock screen controls must not get in each other's way.
- The repository is public: no real series or episode titles in tests or pictures.

## Done when

- At 360 px wide: full screen, mark with words, note from the sheet, all with the keyboard open where typing
- What only a real phone can show is listed in `docs/memory.md`

## Outcome

**Built**

- **The covered box (D181).** Reproduced at 360 × 400: the sticky player (≈ 330 px, `z-15`) stood over the note box, and the composer stuck to the page's bottom over a note being changed. Now: on a phone a new note is written in a bottom Sheet opened by **Note** (`panel.tsx`, `composer.tsx` with `inSheet`); the keyboard is measured on every page (`FollowKeyboard` in the root layout, `src/components/shell/keyboard.ts`: `--keyboard`, `--pushed`, `--seen`, `data-keyboard`, and `data-typing`, which goes 300 ms after the focus so that a tap lands before the page changes); dialogs stand in the middle of what is left, sheets sit on the keyboard, the dock goes while typing, and beside the video only a smaller picture stays while a keyboard is up.
- **Text areas (D182).** Three lines at least (`THREE_LINES`), Enter adds a line, Ctrl/Cmd+Enter saves (`isSaveKeys`), in the new note, a changed note, a mark's reason, the recap and the new mark dialog. The shortcuts dialog says so. A saved frame opens its note's box at once, empty, "What this picture shows"; left empty it stays "Saved frame".
- **Didn't get this.** Saves the moment of the press, pauses, and asks in `MarkDialog` (`capture/mark-dialog.tsx`): Save, Skip (also any other way out), Undo. Plays on if it was playing. The message after it, and each moment on the watch page, has **Play that again** (10 s before, playing). Pressing near a mark opens its words, as before.
- **Full screen (D183).** `useFullScreen` (`player/full-screen.ts`) and `FullControls` (`player/full-controls.tsx`): the app's own view around the stage, plus the Fullscreen API and a sideways lock where they exist; a history step so Back leaves it; Escape; turning a phone sideways enters and turning back leaves, not while writing. A tap shows play, ±10, timeline, speed, Note, Didn't get this and Leave; they go after 3 s, stay while paused or in use. The mark dialog and note sheet are put inside the view.
- **Gestures (D184).** `player/use-taps.ts` on the picture: a tap plays/pauses (in full screen shows the controls), double tap on the outer 40 % skips 10 s, holding plays at 2× (`session.hold`, not saved as one's speed). Swiping between the panel's tabs (`capture/use-swipe.ts`, touch events, never upright movement, a field, a wide block or selected text). The timeline's grab area is 44 px and shows the time above the finger (it did already; now tested).
- `usePhone` means narrower than 48rem **or** lower than 30rem (D185), so a phone held sideways keeps the sheet and Note.
- CI: browser tests run in two shards of 25 minutes each (D180).

**How "Done when" was checked**

- *360 px, full screen, mark with words, note from the sheet, keyboard open:* `phone-writing.spec.ts` (both keyboards, at 360 × 760 → 400: note sheet, changed note, a dialog on another page, nothing over them, dock gone), `full-screen.spec.ts` (in, out by Escape, Back and the button; controls come and go; skips past a join; a mark with words and a note from the sheet in full screen; turning; double tap, hold, single tap; swiping), `capture.spec.ts` (mark dialog Save/Skip/Undo/closing, Play that again, sheet saves at the time it was opened, several lines kept and shown), accessibility checks on the mark dialog, note sheet and full-screen controls, light and dark. Screens looked at with `verify-ui` at 390 and 1280, light and dark: watch page, mark dialog, Unclear tab, note sheet, full screen with and without controls; no console errors, nothing sideways. Found and fixed there: a toast over the sheet, the stage's play button showing under the full-screen controls.
- *What only a real phone can show:* in `docs/memory.md`, three rows.
- `pnpm check` and `pnpm e2e` pass (369 tests).

**Left out:** nothing from the tasks. Toasts don't show inside the browser's own full screen (they are outside the full-screen element); the mark's "Saved … to come back to" message is then seen only after leaving. Small; in `docs/backlog.md`.

