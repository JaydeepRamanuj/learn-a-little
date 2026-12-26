# Handoff 09: find and export

**Spec:** [`03-phase-2-capture.md`](../specs/03-phase-2-capture.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Any note can be found again and opened at its moment, and everything can be taken out.

## State when you arrive

Notes, unclear moments, saved frames and materials work on the watch and series pages. There are no tags, no search and no export.

**First thing to do:** `./scripts/session-setup.sh`, then `pnpm check` and `pnpm e2e`.

From session 08:

- `Material` is in `src/lib/materials.ts`. `getSeries()` gives `materials` (the series' own first, then by episode) and `captured`, which is nearly all an export needs. For a file, `url` is a **signed address**: an export must name it by title and kind, and may print `url` only when `kind` is `link`. `pictures` holds signed addresses too.
- A note with a saved frame has `frame` set, and the words "Saved frame" unless someone changed them. In an export, mention the picture by its time.
- The search column goes by `body_md`, so notes that say only "Saved frame" are all found by "frame".
- Dialogs with something unsaved in them stay open on Escape: see `onOpenChange` in `material-dialog.tsx`.
- The watch page's shortcuts wait while a dialog is open (`isElsewhere`). `/` needs the same care.

From session 07:

- `notes` has no `search` column yet. Add it with this session's migration, generated with `to_tsvector('simple', body_md)`, and its index.
- `plainText()` in `src/lib/capture/items.ts` takes the marks of markdown out of a note, for one-line results. `placeOf(item)` is where an item opens.
- `?t=` works only on opening a page. A result in the episode that is already open must call `session.seek`.
- Shortcuts: `src/components/player/shortcuts.ts`. They work on the watch page only; `/` must work everywhere.

## Tasks

- [ ] **1.** Migration for tags and `search_all`, access tests first.
- [ ] **2.** Tags on episodes, filter, rename, delete with a count.
- [ ] **3.** Search dialog with groups, highlights, recent notes, keyboard use, `/` shortcut and the dock button.
- [ ] **4.** Export route for a series.
- [ ] **5.** Run `phase-check` for phase 2.

## Not in this session

- Transcript search

## Watch out for

- Build the query so that nothing typed is treated as search syntax.
- Fast typing brings answers back out of order. Show only the latest.
- Titles in an export can contain markdown characters.

## Done when

- The search and export tests in the spec pass
- Phase 2's "Done when" is walked through and recorded

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
