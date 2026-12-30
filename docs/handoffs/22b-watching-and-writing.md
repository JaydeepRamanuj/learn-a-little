# Handoff 22b: watching and writing on a phone

**Spec:** [`10-phase-9-polish.md`](../specs/10-phase-9-polish.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Watch full screen on a phone and write notes and doubts without anything in the way.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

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
