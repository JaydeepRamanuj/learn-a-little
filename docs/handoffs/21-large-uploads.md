# Handoff 21: large uploads

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

A video over 100 MB can be added in the browser.

## State when you arrive

_Written by the session before this one, for someone who has never seen this work._

## Tasks

- [ ] **1.** Tests first: a lowered limit in the browser tests, cancel halfway, parts that aren't the person's own.
- [ ] **2.** Convert and split in a worker (`src/lib/uploads/`), by the script's rules.
- [ ] **3.** The upload queue handles one episode in several parts, with progress and Cancel.
- [ ] **4.** Messages: the tab must stay open; a browser that can't convert gets the laptop command.

## Not in this session

- Transcripts

## Watch out for

- Follow the decision of session 17. If it was no go, this session builds the token for `pnpm ingest` instead; rewrite these tasks first.
- Don't hold a whole large file or output in memory.

## Done when

- A file over the (test) limit becomes an episode that plays past every join
- What is unproven on real phones and Safari is in `docs/memory.md`

## Outcome

_Written by this session as it finishes._
