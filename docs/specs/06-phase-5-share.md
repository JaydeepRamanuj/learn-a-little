# Phase 5: share

**Done when:** an invited person can watch one shared series and keep their own notes, and cannot see anything else.

Session 15.

## Data model

| Table | Columns beyond the common ones | Rules |
|---|---|---|
| `series_members` | series_id, user_id?, invited_email, token_hash, expires_at, accepted_at?, removed_at?, show_owner_notes bool, tries, tries_since? | owner_id is the series owner; one active row per series and email, ignoring case, and per series and person. Only the owner of the series can read it. Who accepted, and when, is written by `accept_invitation` alone |

## Invitations without email

Supabase's built-in email reaches only the organisation's own team members, so invitations can't depend on it. The owner enters an email address, and the app makes a **link to copy** and send however they like.

- `/join/<token>`: 32 random bytes, only the hash stored, valid for 7 days, used once. The owner can make a new link, which cancels the old one.
- A new person sets a password on that page. The server creates their account with the admin API for exactly the invited email. Public sign-up stays off.
- Someone who already has an account signs in, and the signed-in email must match the invited one.
- An expired, used, removed or unknown link shows the same message, so nothing can be learned from it.
- Accepting is one transaction. A refresh or a double click does not fail or create two accounts. Attempts are rate limited, and a new link starts the count anew.

## What an invited person gets

| They can | They can't |
|---|---|
| See the shared series, its episodes, transcript and materials | See any other series, or search it |
| Keep their own notes, unclear moments, progress, watch time | Add, edit, reorder or delete anything of the owner's |
| Download episodes for offline | Create a series, or upload anything, including saved frames, which would use the owner's storage |
| Read the owner's notes, if "Show them my notes" is on | See origin details, the storage meter, tags, quizzes, Ask or MCP |
| | Ever see the owner's unclear moments |

Quizzes stay private because they are written from the owner's notes and unclear moments. Ask stays private because it uses the owner's key.

This is enforced by the database, not by hiding buttons. `can_view_series` widens to accepted, not removed members. `owns_series` does not change. Creating a series, a tag, a token for Claude, a storage report or an upload ticket now also requires `is_app_owner()`: true only for the account made by `pnpm owner:create`, recorded in `user_settings.is_owner`, which nobody can change through the API. A policy on `notes` adds: readable when the row belongs to the series owner and that member's `show_owner_notes` is true.

## Removing someone

Their access ends at once, and their downloads are deleted when the app next opens online. Their own notes are kept, unreachable, and return if they are invited again. What they wrote offline and couldn't send any more is set aside in Settings. The dialog says plainly that a video link they saved earlier keeps working until the file is deleted, because the free plan has no expiring links.

The share dialog, from the mockup: invite by email, list of people with state (invited, can watch), copy the link when it was just made, new link, remove, "Show them my notes" per person, and the line about streaming using the owner's allowance.

## Tests this phase must have

For a member, a removed member, an invited person who hasn't accepted, and a stranger: select, insert, update and delete on **every** table, and every database function · a member attaching the owner's storage id to their own row · owner's notes with the setting off and on · owner's marks never · signed URLs only for rows they can read · token reused, expired, renewed · email that differs only in case · a member of one series searching for words from another

Finish with the `phase-check` skill for phase 5.
