# Handoff 22c: the rest of the polish

**Spec:** [`10-phase-9-polish.md`](../specs/10-phase-9-polish.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Install the app, give series and episodes pictures, and use tidier pages that say when they are busy.

## State when you arrive

- Session 22b finished watching and writing on a phone (D180 to D185). Pages and parts you will meet:
  - `src/components/ui/sheet.tsx` (shadcn Sheet, fixed: `cn` import, 44 px close, a `container` prop) and `container` on `DialogContent`, for putting them inside the full screen view.
  - `src/hooks/use-phone.ts`: `usePhone()`, narrower than 48rem or lower than 30rem. Use it for anything that is a phone's choice in script; Tailwind's `md:` for layout.
  - `src/components/shell/keyboard.ts`: run on every page from the root layout; sets `--keyboard`, `--pushed`, `--seen`, `data-keyboard` and `data-typing` on `<html>`. `globals.css` uses them for the dock, dialogs (`top` and `max-height`) and bottom sheets. A new dialog or sheet gets this for free.
  - The dock hides while any text field has focus (`:root[data-typing]`).
- Browser tests at phone size write a new note through `noteBox(page, info)` (`tests/e2e/watching.ts`), and press Skip after "Didn't get this". Enter adds a line everywhere; Ctrl+Enter saves.
- CI runs the browser tests in two shards (`.github/workflows/checks.yml`); locally `pnpm e2e --workers=4` took about 8 minutes.
- Sign out (task 4): its dialog will be an AlertDialog; dialogs already stay above the keyboard by `globals.css`, nothing to add.
- First thing: `pnpm check` and `pnpm e2e`, then the install card. `docs/memory.md` says Playwright's small browser reports no install problems; `tests/e2e/install.spec.ts` starts the full one.

## Tasks

- [x] **1.** Install card and Settings entry.
- [x] **2.** Change and remove pictures of one's own series and episodes, with access tests first.
- [x] **3.** Series actions in a menu on phones; episode rows line up; no scrollbar under tabs.
- [x] **4.** Sign out asks first.
- [x] **5.** Spinners on everything that waits.
- [x] **6.** Run `phase-check` for phase 9.

## Not in this session

- Cropping or editing pictures

## Watch out for

- The install prompt exists only in some browsers, and only when they decide. Test with a made-up event.
- Sign out clears the device (D122, D140). The one dialog must keep that warning.
- Look for every pending state, not only the ones that already say "Saving…".

## Done when

- Phase 9's "Done when" is walked through
- `pnpm check` and `pnpm e2e` pass, and GitHub is green

## Outcome

Done. All six tasks, and phase 9 checked (`phase-check`).

**Built**

- **Install** (D186): `shell/install-offer.ts` runs before React from the root layout and keeps the browser's offer on `window.__installOffer`; `shell/install.tsx` has `useInstallWay()` (`installed`, `offer`, `apple`, `other`, `unknown`), `InstallCard` on the library ("Not now" in `localStorage` key `install-card-dismissed`) and `InstallChoice` in Settings → Install app.
- **Pictures** (D187, D191): `server/pictures.ts` with `changePicture({ of, id, storageId })` and `removePicture({ of, id })`; `coverUrl` on `SeriesSummary`, `SeriesPage` and Discover's `Found`; `PictureOr` in `library/drawing.tsx`; `usePictureChoice` and `SeriesCover` in `library/picture.tsx`; Change and Remove picture in the episode menu. No migration: the columns, grants, claim and deletion triggers were there.
- **Tidier pages** (D188): `library/series-actions.tsx` (buttons on laptops, one menu on phones; one dialog each, focus back to whatever opened it); episode rows aligned at the top at every size; no scrollbar under `line` tabs.
- **Sign out** (D190): always asks, one AlertDialog, the warnings about downloads and unsaved work in it.
- **Spinners** (D189): `Button` has `pending`; every button that waits uses it (sign in, register, join, reset, saves, share, invite, delete dialogs, Ask, Prepare, Try again, review answers, transcript, tokens, codes, people). shadcn Spinner added.

**Phase 9, behaviour by behaviour**

| Behaviour | Checked how | Result |
|---|---|---|
| Full screen in and out, controls come and go, Back and Escape | `full-screen.spec.ts`; walked at 390 px | pass |
| Double tap skips, hold plays 2×, single tap still plays | `full-screen.spec.ts` | pass |
| Timeline time above the finger, swipe between tabs | `watch.spec.ts`, `full-screen.spec.ts` | pass |
| Mark records the press, dialog Save, Skip, Undo, Play that again | `capture.spec.ts`; walked in full screen at 390 px | pass |
| Note sheet on phones at the time it was opened, draft kept | `phone-writing.spec.ts` | pass |
| Several lines, Enter and Ctrl+Enter, frame note opens empty | `phone-writing.spec.ts`, `materials.spec.ts` | pass |
| Box and Save above a keyboard, both ways | `phone-writing.spec.ts`; walked: Save at 286–330 px of a 500 px page | pass, imitated only (memory table) |
| Install card and Settings, with and without an offer, iPhone, installed | `install-card.spec.ts`, `install.spec.ts`; screenshots | pass, real phone not tried |
| Picture changed, seen by a viewer, removed; others refused, database too | `tests/db/pictures.test.ts`, `pictures.spec.ts` | pass |
| Series menu holds every action on phones; laptops keep the buttons | `tidy-pages.spec.ts`; screenshots | pass |
| Episode rows line up; no scrollbar under tabs | `tidy-pages.spec.ts` (watched failing first) | pass |
| Sign out asks, Stay stays, warnings in the one dialog | `login.spec.ts`, `offline.spec.ts` | pass |
| Slow server: spinner, words kept, second press does nothing | `waiting.spec.ts` (held server action) | pass |
| A page that takes a moment shows something at once | `(app)/loading.tsx`, `watch/[id]/loading.tsx` (already there) | pass |
| Accessibility of the new card, menus and dialog | `accessibility.spec.ts`, light and dark (the `region` rule is left out only while a menu floats open) | pass |

**Checked**: `pnpm check` and `pnpm e2e` (393 passed, 13 skipped as before) after the last change; `pnpm test:live` (25 passed, Gemini's 2 skipped without a key). `verify-ui` at 390 × 844 and 1280 × 900, light and dark: library with the install card, series page with a picture, a 120-character title and a Devanagari one, both menus, the sign out dialog, Settings → Install app; no console errors, nothing scrolls sideways; found and fixed the picture button's see-through background in dark. Security review by hand (the skill needs `origin/HEAD`, which this clone hasn't): nothing found. `code-review` at medium found focus going to a hidden button after the series dialogs; fixed and tested.

**Watch**: `offline.spec.ts` "a new version of the app takes the place of the old one" failed once in a full run and once in three under load; 6 of 6 alone, with and without the install script. It was timing-sensitive before (22b gave it more time).

**CI**: two runs on this branch went red once each, on tests that pass locally. `ask.spec.ts` "…shown buttons and never a command" (phone): found and fixed. Base UI's tab list scrolls its chosen tab into view when it first counts its tabs, after the page is taken over; a press in those milliseconds began on the half-hidden Ask tab and ended on Materials. It failed 1 in 36 at the commit before this session too; with `openTab` waiting for the counted tabs, 40 of 40 pass. `share.spec.ts` "…later removes someone…" (laptop) found "Your library is empty" twice: React's streamed copy waits in a hidden `<div id="S:…">` outside `main` for a moment after the load, and a strict-mode clash fails at once instead of waiting. 5 in 80 failed at the commit before this session. Every such check now looks inside `main`; 80 of 80 pass. `pictures.spec.ts` once found the episode menu's item under the page while the cover's menu may still have been closing (not reproduced in 40); it now waits until no menu is open. `capture.spec.ts` "everything about notes fits the screen…" (phone) once measured a Save under 44 px; it now measures only after React has taken the page over, because until then a phone has the laptop's note box (D185). Not reproduced in 70.

**Left out**: cropping pictures (not in this session).
