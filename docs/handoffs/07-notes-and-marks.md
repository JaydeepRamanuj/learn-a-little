# Handoff 07: notes and marks

**Spec:** [`03-phase-2-capture.md`](../specs/03-phase-2-capture.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

While watching, a thought or a moment of confusion can be saved without breaking the flow.

## State when you arrive

Phase 1 is complete and checked. There are no notes or marks yet: no tables, no side panel.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

From session 06:

- Settings is `src/app/(app)/settings/page.tsx`. "Pause while typing" is one more `Section` there. The column `pause_while_typing` exists, on by default; add it to `currentSettings()` and an action to `src/server/settings.ts` like `saveSpeed`. shadcn's `switch` isn't installed yet: it comes 18 px high, and touch targets here are 44.
- `tests/db/every-table.test.ts` fails for a new table until it has an entry in `cases`.
- `node_modules/.bin/next start` with a copy of `playwright.config.ts` that has `reuseExistingServer: true` makes trying single browser tests quick. Delete the copy.

Session 04 left the notes below.

- Everything about playing is in `WatchSession` (`src/components/player/session.ts`): `getState()`, `subscribe`, `seek`, `pause`, `play`. The side panel can use the same object as `Timeline` and `Controls` do.
- `Watch` is one column with a largest width that keeps the controls on the screen. The mockup's second column goes beside it from laptop size.
- Shortcuts: add the key to `KEYS` in `src/components/player/shortcuts.ts`, the action in `watch.tsx`, and a line in `shortcuts-dialog.tsx`.
- `?t=` is read when the page opens and then removed from the address. A link to a moment in the episode that is already open must call `session.seek`; the address alone does nothing.
- Pins go inside `Timeline`, whose thumb is centred on its value, so a pin at `at / duration` lines up. `LearningStrip` is used on the series page and in `ContinueWatching`.
- Don't call `revalidatePath` for things saved while watching. It renders the whole page again. The page refreshes itself once when it is left.

## Tasks

- [ ] **1.** Migration for `notes` and `marks`, access tests first.
- [ ] **2.** Notes panel: time captured at first key, save, edit in place with autosave, draft kept across reload, delete with undo, markdown.
- [ ] **3.** "Didn't get this": button, `M`, toast with "Add why" and undo, no duplicate within 3 seconds.
- [ ] **4.** Unclear tab on the watch and series pages, 15 seconds earlier, clear now, show cleared.
- [ ] **5.** Pins on the timeline and on every learning strip. Notes tab on the series page.
- [ ] **6.** Library: still unclear, and the last note in the continue watching hero.
- [ ] **7.** `N` shortcut. "Pause while typing" setting.

## Not in this session

- Frames, materials, search

## Watch out for

- On a phone the keyboard covers the note box. Keep the box and the video visible.
- Autosave and delete can race.
- Undo after a delete must bring back the same id, so links still work.

## Done when

- Notes and marks work by keyboard and by touch while the video plays on
- No text is lost by a reload or a failed save
- The phase 2 tests about notes and marks pass

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
