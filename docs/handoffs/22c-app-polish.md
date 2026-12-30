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

- [ ] **1.** Install card and Settings entry.
- [ ] **2.** Change and remove pictures of one's own series and episodes, with access tests first.
- [ ] **3.** Series actions in a menu on phones; episode rows line up; no scrollbar under tabs.
- [ ] **4.** Sign out asks first.
- [ ] **5.** Spinners on everything that waits.
- [ ] **6.** Run `phase-check` for phase 9.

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

_Written by this session as it finishes._
