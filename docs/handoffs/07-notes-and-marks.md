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

- [x] **1.** Migration for `notes` and `marks`, access tests first.
- [x] **2.** Notes panel: time captured at first key, save, edit in place with autosave, draft kept across reload, delete with undo, markdown.
- [x] **3.** "Didn't get this": button, `M`, toast with "Add why" and undo, no duplicate within 3 seconds.
- [x] **4.** Unclear tab on the watch and series pages, 15 seconds earlier, clear now, show cleared.
- [x] **5.** Pins on the timeline and on every learning strip. Notes tab on the series page.
- [x] **6.** Library: still unclear, and the last note in the continue watching hero.
- [x] **7.** `N` shortcut. "Pause while typing" setting.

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

**Built**

- "Pause while typing" is off by default, by a new migration with a test (D50). The switch is in Settings.
- `notes` and `marks`, with access rules. Loosening three of the rules made five tests fail, so the tests do notice.
- `CaptureStore` and `Draft` in `src/lib/capture`, `POST /api/capture`, and the panel, lists and note box in `src/components/capture`.
- Pins on the timeline and on every learning strip. Notes and Unclear tabs on the series page. "Still unclear" and the last note in the library.
- `N` and `M`. shadcn's Switch and Tooltip, `react-markdown` and `remark-breaks` were added.

**Done when**

| Line | Checked how | Result |
|---|---|---|
| Notes and marks work by keyboard and by touch while the video plays on | `capture` (browser): keys on laptop size, taps on phone size, with the video playing before and after | works |
| No text is lost by a reload or a failed save | `capture-store`, `capture-draft` (unit); in the browser: a reload with half a note, saves that fail and then a reload, closing the page in the middle of a word | nothing lost |
| The phase 2 tests about notes and marks pass | 15 s earlier and never below 0, one mark for a double press, notes on both sides of a join, the draft, someone else's episode, a `javascript:` link, `<script>` and `onerror` | pass |

The watch, series, library and settings pages were looked at on phone and laptop size, light and dark, and the watch page at tablet size and with a phone's keyboard open. No errors in the console.

**Left out, or not tried**

- `frame_storage_id` and the search column are left to sessions 08 and 09, which use them.
- A real phone's keyboard. It is imitated in Chromium; see the table in `docs/memory.md`.
- Enter while a Devanagari word is being put together is handled in code, but no test types that way.
- A time that was saved can't be changed afterwards. The spec asks only for changing it before saving.
