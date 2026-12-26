# Phase 2: capture

**Done when:** a full episode can be studied without opening another app for notes, and any note can be found by search and opened at its moment.

Sessions 07 to 09.

## Data model

| Table | Columns beyond the common ones | Rules |
|---|---|---|
| `notes` | episode_id, kind (`note`/`recap`), at_seconds, body_md, frame_storage_id?, updated_at; `search` (tsvector, generated) in session 09 | body never empty, at most 10,000 characters; a file belongs to one note |
| `marks` | episode_id, at_seconds, reason, resolved_at? | reason may be empty |
| `materials` | series_id?, episode_id?, kind (`pdf`/`image`/`link`/`markdown`), title, storage_id?, url?, body_md? | exactly one of series_id, episode_id; the fields present must match the kind; a text has at most 50,000 characters |
| `tags` | name | unique per owner, ignoring case |
| `episode_tags` | episode_id, tag_id | unique pair; both must belong to the owner |

Search columns use the `simple` configuration, because content may be Hinglish and English word rules would hurt it.

## Session 07: notes and unclear moments

**Notes**

- `N` or focusing the box captures the current time then, not when it is saved. The box shows "Note at 12:40", with a way to change it to now.
- Typing does not pause the video unless "Pause while typing" is on. If it paused the video, saving or leaving the box resumes it.
- Enter saves, Shift+Enter adds a line. On touch keyboards Enter adds a line and the button saves.
- Existing notes are edited in place and save automatically 800 ms after typing stops and on blur, with a quiet "Saved" or "Not saved, retrying".
- An unsent draft survives a reload (local storage, per episode). A failed save never loses text.
- Markdown renders without raw HTML. Links open in a new tab.
- Tapping a time jumps there. Deleting shows an undo toast instead of a question.

**"Didn't get this"**

- One tap or `M` saves the moment, without pausing. A toast offers "Add why" and "Undo".
- A second press within 3 seconds of episode time does not make a duplicate; it opens the reason.
- **Unclear** tab on the watch page and on the series page lists open moments. Each opens the video **15 seconds earlier** (not below 0) and can be marked "Clear now", with undo. Cleared ones sit behind "Show cleared".
- Notes and marks appear as pins on the timeline and on every learning strip. Pins closer than their own width still have separate entries in the side list.
- Library shows "Still unclear": the latest three.

## Session 08: frame to note, materials

**Test frame capture against a real Cloudinary URL before building the feature.** It needs `crossorigin="anonymous"` on the media element and a permissive header from Cloudinary. If the canvas is tainted, stop using the canvas and record a decision; the fallback, a Cloudinary-made frame, costs credits.

- `F` or "Save frame" draws the current frame to a canvas, encodes WebP (JPEG where unsupported) at most 1280 px wide, uploads it as an image, and saves a note at that time. The note appears at once with a local preview while the upload runs. If the upload fails, the note stays with a retry.
- Not offered for audio.
- Materials on a series or an episode. The watch page shows the episode's own, then the series'.
- PDFs open inside the app with pdf.js, all pages, zoom, phone included. An `<iframe>` is not enough: iPhone shows only the first page. Images open in a dialog with zoom. Links open in a new tab, `https` and `http` only. Markdown opens in the app and is editable.
- Files over 10 MB are refused with the size and the limit.
- PDF delivery is off by default in Cloudinary. If a PDF returns 401, say which setting to turn on.

## Session 09: tags, search, export

- Tags on episodes: pick or create in a Command popover; filter the episode list by tag. Deleting a tag asks and says how many episodes use it.
- **Search** is one dialog: `/`, the top bar, or the dock. Groups: Episodes, Notes (transcripts join in phase 3). Empty box shows recent notes. Words match in any order, and the last word matches as a prefix. Results show the episode and time and open at that moment. Matches are highlighted. No results: say so and suggest a shorter word.
  `search_all(p_query text, p_limit int) returns table (kind text, episode_id uuid, series_title text, episode_title text, at_seconds numeric, snippet text, rank real)`, running as the caller. Punctuation and operators in the query are treated as text, never as search syntax.
- **Export** a series as one markdown file: series, then each episode in order with its notes and times, recaps, open unclear moments, and materials as a list. Frames are mentioned by time, not linked, because their URLs are signed. File name `<slug>-notes.md`.
- Run the `phase-check` skill for phase 2.

## Tests this phase must have

Mark opens 15 s earlier and never below 0 · double press makes one mark · note placed just before and just after a join opens in the right part · draft survives reload · a note on someone else's episode is refused · a material with both or neither parent is refused by the database · `javascript:` link refused · markdown with `<script>` and an `onerror` image is inert · search with `'`, `:`, `&`, `%`, Devanagari, and only spaces · export of a series with no notes · export with markdown special characters in titles
