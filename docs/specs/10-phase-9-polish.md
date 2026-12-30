# Phase 9: comfortable on a phone

**Done when:** on a phone, a person watches full screen, writes down what they didn't get without the keyboard hiding it, and finds the pages uncluttered.

Sessions 22b (watching and writing) and 22c (the rest of the app), before the second release. Asked for by the owner after using the app on an Android phone.

React Query is not used, by the owner's choice. Pages load on the server; notes and downloads have their own handling on the device.

## Watching

- **Full screen**, on phones: a button on the player, and turning the phone sideways. It is the app's own view over the whole screen, so that episodes in several parts keep playing across joins. Use the browser's Fullscreen API and an orientation lock where they exist; check current browser support first. Only the picture shows until it is tapped.
- A tap shows play, 10 seconds back and forward, the timeline, speed, Note, "Didn't get this" and exit. They go again after 3 seconds, and stay while paused or while one of them is in use. The back button and Escape leave full screen, not the page.
- **Double tap** left or right: 10 seconds back or forward. **Press and hold:** 2× until let go. A single tap must still do what it did (outside full screen: play and pause).
- **Timeline:** while dragging, the time under the finger shows above it. The area to grab is at least 44 px high.
- **Swipe** left and right goes between the Notes, Unclear, Transcript and Materials tabs. It must not fight scrolling or a text that is being selected.

## Writing

- **"Didn't get this"** records the time at the moment of the press and opens a dialog with a text area: what wasn't clear. The video pauses, and goes on when the dialog closes if it was playing. Save; Skip (the mark stays, without words); Undo (no mark). Closing any other way is Skip. Pressing again near a mark opens its words, as before.
- After the dialog, or from the mark, **Play that again** goes 10 seconds before the mark and plays.
- **On a phone** the note box is not on the page. A **Note** button beside "Didn't get this" opens a sheet (shadcn Sheet) with the text area; the time is the moment it was opened. "Pause while typing" works there too. A draft stays if the sheet is closed. Laptops keep the box as it is.
- **Note text areas** (new note, editing a note, a frame's note, a mark's reason, recap): at least 3 lines. Enter adds a line everywhere. Ctrl or Cmd + Enter saves, as does the Save button. The shortcuts dialog says so.
- **Saving a frame** opens its note's text box at once, empty, with a placeholder. Left empty, it keeps "Saved frame".
- **The keyboard never covers the box being written in**, nor its Save button, on any page or dialog, in the browser and installed, on Android and iPhone. `layout.tsx` already asks for `resizes-content`, and only the watch page runs `followKeyboard`, yet the owner saw inputs covered on Android. Reproduce and find the cause before changing anything.

## Installing

- The app offers to install itself: a small card that can be dismissed, and stays dismissed on that device.
- Settings has **Install app**. Where the browser gives an install prompt, it opens it; on iPhone and iPad it says how (Share, then Add to Home Screen); elsewhere it says where the browser keeps it. Installed already: it says so.

## Pictures for series and episodes

- One's own series and episodes get **Change picture** and **Remove picture** (back to the drawing, or the picture taken from the video). Images up to `LIMITS.imageBytes`, uploaded with a ticket, confirmed by the server, claimed as every stored file is. `series.cover_storage_id` and `episodes.poster_storage_id` exist already.
- Everyone who may watch sees them. The replaced file is deleted.

## Tidier pages

- **Series page on a phone:** Resume stays; Add episodes, Share, Export notes, Edit and Delete move into one menu. Laptops keep the buttons.
- **Episode rows:** picture, title, time left and the menu button line up at the top, with long titles too.
- **Tabs** show no scrollbar under them.
- **Signing out asks first** (AlertDialog). The existing warning about unsaved work is part of that one dialog, not a second one.
- **Every button that waits for the server** shows a spinner (shadcn Spinner), keeps its words and can't be pressed twice: signing in, registering, joining, resetting, saving, sharing, deleting and every other. Moving to a page that takes a moment shows something at once.

## Tests this phase must have

Browser, at phone size: full screen in and out, controls appear and go, skips · double tap and hold change the time and speed, a single tap still plays · mark opens the dialog with the time of the press; Save, Skip, Undo · Note sheet saves at the time it was opened · several lines kept and shown · a box stays above a keyboard imitated both ways (Android's and Safari's) · Install in Settings with and without the prompt · a picture changed, seen by a viewer, removed; someone else's series refused, in the database too · the menu holds every action · sign out asks, and "Stay" stays · a slow server (held request) shows the spinner and a second press does nothing · accessibility checks on the new dialogs and sheets.
