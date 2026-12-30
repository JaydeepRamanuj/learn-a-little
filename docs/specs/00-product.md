# Product spec

Status: agreed with the owner on 26 December 2026. Source: the owner's project brief and clickable mockup (`docs/design/mockup.html`).

## Why it exists

The owner generates video series with Google's notebook tool and downloads them by hand. Today they can only be watched inside Google's app, and notes, related material and progress have nowhere to live.

**The goal is to learn from these videos, not to run a video platform.** When a choice comes up, pick the option that helps with understanding and remembering.

## Success

- Open the app on phone or laptop and continue the current episode in one or two taps.
- Every episode has its notes, materials and unclear moments in one place.
- A month after finishing a series, the main ideas are still there, because the app brought them back.

## Not building

- Comments, public profile pages or social features (a username and sharing a series are all there is)
- Streaks, or any penalty for missed days
- Playlists that mix episodes from different series
- Automatic import from Google
- Open sign-up. Accounts only with a code or an invitation from the admin (phases 5 and 6).
- Editing a series together

New ideas go in `docs/backlog.md`. They are not built.

## Features by phase

| # | Feature | Phase | Session |
|---|---|---|---|
| 1 | Login | 1 | 01 |
| 2 | Series and episodes: create, edit, reorder, delete | 1 | 03 |
| 3 | Bulk upload in the browser; laptop script for large files | 1 | 03, 05 |
| 4 | Player: speed, resume, automatic next episode | 1 | 04 |
| 5 | Audio episodes in the same player | 1 | 04 |
| 6 | Progress per series, continue watching | 1 | 04 |
| 7 | Origin details | 1 | 03 |
| 8 | Keyboard shortcuts | 1 | 04 |
| 9 | Storage meter | 1 | 06 |
| 10 | Timestamped notes | 2 | 07 |
| 11 | "Didn't get this" and the revisit list | 2 | 07 |
| 12 | Frame to note | 2 | 08 |
| 13 | Materials: PDF, image, link, markdown | 2 | 08 |
| 14 | Tags | 2 | 09 |
| 15 | Search | 2 | 09 |
| 16 | Export notes to markdown | 2 | 09 |
| 17 | Recap prompt | 3 | 10 |
| 18 | Transcript | 3 | 10 |
| 19 | MCP server for Claude | 3 | 11 |
| 20 | Quiz per episode, written by Claude | 3 | 11, 12 |
| 21 | Spaced review after 1, 7 and 30 days | 3 | 12 |
| 22 | Ask a series, answers with timestamps | 4 | 13 |
| 23 | Offline download | 4 | 14 |
| 24 | Weekly watch goal | 4 | 13 |
| 25 | Share a series | 5 | 15 |
| 26 | Accounts with invite codes, usernames, password reset, disabling | 6 | 18 |
| 27 | A library for each person; Ask switched on per person | 6 | 19 |
| 28 | Share by username or with everyone; Discover | 7 | 20 |
| 29 | Large videos from the browser | 8 | 17, 21 |
| 30 | Transcripts without a laptop | 8 | 22 |

The brief asked for a pause after phase 2 to watch a full series. The owner chose to build all five phases first (decision D2), so that real-use check happens after deployment.

## Screens

`docs/design/mockup.html` is the reference for layout, wording and behaviour. Open it in a browser. Its text and numbers are sample data. Build it with shadcn components, not by copying its HTML.

| Screen | Route | Holds |
|---|---|---|
| Library | `/` | Continue watching, due for review, still unclear, series cards, weekly goal |
| Series | `/series/[slug]` | Header with resume, tabs: Episodes, Notes, Unclear, Materials, Ask |
| Watch | `/watch/[episodeId]?t=` | Player, timeline with note and unclear pins, side panel: Notes, Unclear, Transcript, Materials |
| Review | `/review` | Questions due today, one at a time |
| Settings | `/settings` | Storage meter, Claude access, weekly goal, theme, offline episodes |
| Search | dialog on `/` key | Episodes, notes, transcripts |
| Login | `/login` | Email and password |
| Offline | `/offline` | Downloaded episodes (phase 4) |
| Join | `/join/[token]` | Accept an invitation (phase 5) |

A section whose feature is not built yet is left out, never shown empty or disabled.

### Visual rules taken from the mockup

- Font Anek Latin. Teal brand, amber only for "unclear" marks. Light and dark themes. Exact token values are the `:root` blocks of the mockup.
- **The learning strip is the app's signature:** a progress rail with note ticks above it and amber diamonds for unclear moments below it. It appears on the home hero, episode rows and, enlarged, as the player timeline.
- Phone: bottom dock (Library, Review, Search, Settings), video sticks to the top of the watch page, 44 px minimum touch targets.
- Series without a cover image get a generated drawing, chosen from the slug so it never changes.
- Reduced-motion settings are respected.
