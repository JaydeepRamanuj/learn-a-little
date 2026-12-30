# Handoff 19: own libraries

**Spec:** [`07-phase-6-people.md`](../specs/07-phase-6-people.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Each person makes and fills their own series and sees only their own.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

## Tasks

- [ ] **1.** Grid tests for two people with full libraries, MCP, export, search and offline included.
- [ ] **2.** Migration: series, tags, usage, tokens and uploads move from `is_app_owner()` as the spec says; series addresses unique.
- [ ] **3.** Server and screens: replace `isAppOwner()` where it means "has a library"; review and quiz open to everyone.
- [ ] **4.** Addresses with endings, in the app and in `pnpm ingest`.
- [ ] **5.** Ask only with `may_ask()`, in the server and the tab.
- [ ] **6.** Run `phase-check` for phase 6.

## Not in this session

- Sharing by username, public series, Discover
- Large files

## Watch out for

- `getSeries` picks by address and prefers one's own. With unique addresses that can go.
- Storage report and warnings cover the whole Cloudinary account: admin only.
- The empty states that told the owner to run a script are wrong for other people. Say what they can do now.

## Done when

- A second person adds a series and an episode in the browser, and the first sees neither
- Phase 6's "Done when" is walked through

## Outcome

_Written by this session as it finishes._
