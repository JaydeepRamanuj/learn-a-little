# Phase 7: sharing and discovering

**Done when:** a person shares a series with another by username, or with everyone, the other finds it, adds it, watches it and keeps their own notes, and nothing else of the sharer's can be seen.

Session 20. Builds on [phase 6](07-phase-6-people.md) and [the first sharing](06-phase-5-share.md), whose table of what a viewer can and can't do **holds for every viewer here too**.

Sharing is view-only. "Everyone" means everyone with an account, never the open internet.

## Data

| Change | Rules |
|---|---|
| `series.visibility text not null default 'private'`, `'private'` or `'public'` | Only the owner of the series changes it |
| `series_saves (owner_id, series_id, created_at)`, unique together | Own rows only. Only for a series one can see and doesn't own |
| `series_members.invited_email` may be null | Null for someone shared with by username. A row has an email or a user |
| `series.public_since timestamptz` (as built) | Set by a trigger when it is made public; Discover's order (D167) |
| `series_members.token_hash` may be null (as built) | Null exactly when the email is: a username share has no link |

- `can_view_series` also lets in every active person when the series is public.
- `in_my_library(series_id)`: own, or shared with me, or saved and still visible. The library, "continue watching" and `search_all` use it. Being *allowed* to see a public series doesn't put it anywhere.
- The library shows own series first, in their order, then the others, by title (D164). Only own series can be reordered.
- A series is in a library for one reason: what is shared by name can't also be added, and sharing by name replaces a save (D165).
- While its owner's account is turned off, a series isn't shared with everyone (D166).

## Sharing with a person

- The share dialog offers a searchable list (shadcn Combobox) of usernames. Choosing one gives access at once: `share_with(series_id, username)`, a definer function for the owner of the series.
- The list of who can watch shows usernames. **No email address** of anyone who was shared with by username is stored in the row or shown.
- The receiver sees it in their library under "Shared with you", and can **Leave** it (`leave_series(series_id)`). The owner can share it again.
- "Show them my notes" stays per person, off by default. Removing stays as it was.
- Invitations by email (a link that can create an account) are for the **admin only**, by policy, not by a hidden button. Otherwise anyone could let strangers in.

## Sharing with everyone

- A switch in the share dialog, off by default. Turning it on asks first, and says that everyone with an account can then watch it, see its materials and links, and that a video address someone saved keeps working until the file is deleted.
- Public viewers never see the owner's notes, unclear moments, tags, quizzes or origin details.
- Made private again: viewers lose access at once, unless also shared with them by name. Their saves and notes are kept and return if it is public again.
- Deleting a series or an episode warns when anyone else keeps notes in it.

## Discover

- `/discover`, in the top navigation and the phone dock: public series of others, newest first, with title, sharer's username, number of episodes and total length. Search by title and username. Pages of 24.
- Opening one shows the series page with **Add to my library**. It can be watched without adding.
- A saved series has **Remove from my library**. Notes are kept.

## Tests this phase must have

The grid gains **public viewer** and **saver**, and runs for a public and a private series · a public series is in nobody's library or search until added · private again: gone from library, search, Discover, downloads and signed addresses · `share_with` by someone who doesn't own the series, with an unknown, own or disabled username · a member list never carries an email for username sharing · a person who isn't the admin can't create an email invitation, through the app or the API · Leave, then share again, brings notes back · browser: share by name and by public, both sides, phone and laptop.
