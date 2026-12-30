# Handoff 20: sharing and Discover

**Spec:** [`08-phase-7-sharing.md`](../specs/08-phase-7-sharing.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A series can be shared by username or with everyone, and found.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

## Tasks

- [ ] **1.** Grid tests first: public viewer and saver, public and private.
- [ ] **2.** Migration: `visibility`, `series_saves`, nullable `invited_email`, `can_view_series`, `in_my_library`, `share_with`, `leave_series`, email invitations for the admin only, `search_all`.
- [ ] **3.** Share dialog: usernames, Everyone with its warning, the admin's email links.
- [ ] **4.** `/discover`, Add to my library, Remove, Leave; library order.
- [ ] **5.** Downloads and delete warnings for viewers who aren't invited by email.
- [ ] **6.** Run `phase-check` for phase 7.

## Not in this session

- Editing together
- Anything for people without an account

## Watch out for

- `listSeries` reads whatever row-level security allows, which will include every public series. It must ask for the library only. So must search.
- A username share must not leak an email through any column, function or error.

## Done when

- Two browsers: share by name, then by public, then private again, and see it appear and go
- Phase 7's "Done when" is walked through

## Outcome

_Written by this session as it finishes._
