# New look, ease of use, profile and languages

Approved 31 December 2026. The picture of it is [mockup-v2.html](../design/mockup-v2.html): open it and use the black bar. Where it differs from `mockup.html` in layout or wording, the new one wins. The black bar and the sample data are not part of the app.

## Why

A more modern shadcn look, and an app that older people can use comfortably, in their own language.

## Goals

- Sidebar on laptop (collapsible), bottom bar on phone, smaller controls, the same colours and the Anek font.
- A "Display and ease of use" section in Settings, with one "Easy mode" button.
- A "How to use" screen, the signed-in person in the header with a photo, English, Hindi and Gujarati.

## Not doing

Speaking a note, the Geist font, a helper who sets options for someone else, sign-in without a password, undo after every delete. Ideas go in `docs/backlog.md`.

Never translated: titles, descriptions, notes, unclear reasons, questions, transcripts, materials, exports, anything the laptop script or the MCP server says.

## Sizes

| Setting | Laptop: small, usual, large button | Phone | Icon |
|---|---|---|---|
| Standard | 28, 32, 36 px | 32, 36, 40 px | 16 px |
| Large | 36, 40, 44 px | 40, 44, 48 px | 19 px |
| Largest | 44, 48, 54 px | 48, 52, 58 px | 23 px |

Phone means narrower than 768 px. Text size multiplies every text size by 1, 1.2 or 1.4; spacing does not grow with it.

## Display and ease of use

Kept for each person, so it follows them to any device. The theme stays per device, as now.

| Setting | Values | Usual | What it does |
|---|---|---|---|
| Language | en, hi, gu | en | The app's own words and dates |
| Text size | Standard, Large, Largest | Standard | As above |
| Button size | Standard, Large, Largest | Standard | As above; switches and the timeline grow too |
| Words on buttons | on, off | off | A name beside every icon-only button |
| Stronger contrast | on, off | off | Darker lines and secondary text |
| Simple view | on, off | off | Hides Transcript and Materials tabs, Ask, quiz, share, export, the four numbers and the sidebar's series list. Nothing is blocked, only not shown |
| Captions | on, off | off | The transcript line at the current episode second, over the video. No transcript: no caption, and the button says so |
| Read aloud | on, off | off | "Listen" on notes and questions, with the browser's own voice. No speech in the browser: no button |
| Keep screen on | on, off | on | While a video plays. Where the browser can't or won't, nothing is said |
| Less movement | on, off | off | No animations. The device's own setting still counts too |
| Video speed | the existing speeds | 1× | The setting there already is |

**Easy mode** is on when text and buttons are both at least Large and words, captions, read aloud and simple view are on. Turning it on sets exactly those (text and buttons to Large). Turning it off puts those six back to usual. It leaves the language alone.

## How to use

Six steps, each with "Show me": choose a video, watch, didn't understand, write it down, remember it, make it easier. A step that leads to a screen the person doesn't have (invited people have no Review) is left out.

## Profile

A name (at most 80 characters, may be empty) and a photo. Without a photo, initials from the name, else from the email address. The photo is shrunk on the device to at most 256 × 256 px and 60,000 characters as a data URL, and kept in the database: invited people can't upload to storage, and this costs no credits. A file that isn't a picture the browser can read is refused with a message, and the old photo stays.

## Before signing in

The sign-in and join pages use the last language and sizes used in this browser. Signing in as someone else brings that person's own.

## Library

Adds the four numbers (due, unclear, this week, finished) and an "All episodes" button. Settings gets a section menu on laptop.

## Approaches considered

- **Layout.** Top bar (less work, more room for video) or sidebar. The owner chose the sidebar.
- **Translations.** A library (next-intl) or our own typed dictionaries. Own dictionaries: three languages, no addresses per language, a missing word fails the type check.
- **Photo.** Cloudinary through `src/lib/storage`, or a small picture in the database. The database, for the reason above.

## Changes to earlier rules

Controls may be smaller than 44 px at Standard. The browser tests that ask for 44 change to the table above; Large must still give 44 on phone.

## As built, where it differs

- Hindi and Gujarati use Noto Sans Devanagari and Noto Sans Gujarati; English keeps Anek.
- On a phone, Search stays in the bottom bar and Add stays in the top bar: the top bar is hidden while watching.
- The windows only the owner of the app uses (adding episodes, sharing, tags, storage, Claude access, where an episode came from, materials, the PDF and picture viewers, editing a series, Ask) are still in English, as are browser tab titles. The screens people watch and review with are translated.
- Translations are one list keyed by the English sentence (`src/lib/i18n/words.ts`), not nested per area.
- The video's side panel stands beside it from 1280 px, not 1024: the sidebar takes the room.
- After phases 6 to 9 came in: everyone has Review, Add episodes and all six steps of How to use. Discover is in the sidebar and in the phone's bar. The timeline stays at least 44 px high to take hold of, at every button size.
- Screens those phases added are still in English: Discover, People, making an account, resetting a password, the account and install parts of Settings, picture buttons, and adding a transcript.
