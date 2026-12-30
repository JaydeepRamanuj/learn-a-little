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

- [ ] **1.** Reproduce the covered input, find the cause, test first, fix it everywhere.
- [ ] **2.** Text areas: 3 lines, Enter adds a line, Ctrl/Cmd+Enter saves. A saved frame opens its box.
- [ ] **3.** "Didn't get this" dialog and Play that again.
- [ ] **4.** The Note button and sheet on phones.
- [ ] **5.** Full screen, with its controls.
- [ ] **6.** Double tap, press and hold, the time while dragging, swiping between tabs.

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

_Written by this session as it finishes._
