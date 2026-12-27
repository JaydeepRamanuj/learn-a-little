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

- [x] **1.** Migration for tags and `search_all`, access tests first.
- [x] **2.** Tags on episodes, filter, rename, delete with a count.
- [x] **3.** Search dialog with groups, highlights, recent notes, keyboard use, `/` shortcut and the dock button.
- [x] **4.** Export route for a series.
- [x] **5.** Run `phase-check` for phase 2.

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

**Built**

- `tags` and `episode_tags`, with `tag_episode()`, `src/server/tags.ts` and `src/components/tags`: tags from the episode's menu on the series page, a row of tags to narrow the list, and "Edit tags" to rename and delete, which says how many episodes use one (D70).
- `search_words()`, `notes.search` and `search_all()`; `GET /api/search`; `src/components/search`, opened by `/` on every page, the top bar and the dock. A result in the open episode moves the player (`src/components/player/here.ts`).
- `GET /api/export/<slug>` and "Export notes" on the series page (`src/lib/export/markdown.ts`).
- shadcn's `command` (which brings `cmdk`) and `badge` were added.

**Phase 2, behaviour by behaviour**

| Behaviour | Checked how | Result |
|---|---|---|
| Done when: an episode studied without another app, any note found and opened at its moment | `study` (browser), phone and laptop: from an empty library through upload, note, frame, unclear moment, search and export | works |
| A note keeps the time it was begun; Enter, Shift+Enter, touch keyboards; pausing only if asked | `capture` (browser), `typing-setting` (database) | pass |
| Edited in place, saved by itself, undo, never lost by a reload or a failed save | `capture-store`, `capture-draft` (unit), `capture` (browser) | pass |
| Unclear moments: 15 seconds earlier, never below 0, no duplicates, cleared and back | `capture-items` (unit), `capture` (browser) | pass |
| Pins, learning strips and "Still unclear" in the library | `capture` (browser) | pass |
| A note just before and just after a join | `capture` (browser), and `search` for a result in the second file | pass |
| Saved frames, with retry; not for audio | `capture-frames` (unit), `materials` (browser and live) | pass |
| Materials: four kinds, one parent, viewers, 10 MB, `javascript:` refused | `materials` (database, browser and live) | pass |
| `<script>` and `onerror` do nothing in a note, a text and a search result | `markdown` (unit), `capture`, `materials`, `search` (browser) | pass |
| A note on someone else's episode, and every other attempt to break in | `every-table`, `capture`, `tags`, `search`, `export` (database). Loosening the new rules made nine tests fail | refused |
| Tags: pick, make, narrow, rename, delete with a count | `tags` (database and browser) | pass |
| Search: any order, unfinished last word, `'` `:` `&` `%`, only spaces, Devanagari, late answers, keyboard | `search-words` (unit), `search` (database and browser) | pass |
| Export: no notes, special characters in titles, order, no signed address | `export` (unit and database), `tags` (browser, the saved file) | pass |

The security review found nothing. The code review found eight real mistakes, all corrected and, but for the lost focus after deleting the last tag, tested: among them a recap of several lines that broke the rest of an export, and a note at the very end of the open episode that finished it. The live tests passed (24).

Series page with tags, the box for tags, "Edit tags" and the search dialog were looked at on phone and laptop size, light and dark, with a very long and a Devanagari title; the top bar also at 768 px.

**Left out, or not tried**

- Reasons of unclear moments and materials aren't searched. The spec names episodes and notes; the idea is in the backlog.
- A note that hasn't reached the server yet isn't found or exported.
- A real iPhone. See the table in `docs/memory.md`.
