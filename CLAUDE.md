# Learn-a-little

A private app for learning from video series: watch, take timestamped notes, mark what was unclear, and have the main ideas brought back later. When a choice comes up, pick what helps with understanding and remembering.

## Starting work

Use the `start-session` skill. It finds the current handoff in `docs/handoffs/` and prepares the container. End with the `finish-session` skill.

| Read | For |
|---|---|
| `docs/handoffs/README.md` | Where the build has got to, and the rules for sessions |
| `docs/memory.md` | What the code doesn't show, and what is still unproven |
| `docs/specs/01-architecture.md` | How the pieces fit. Before any code |
| `docs/specs/0X-phase-*.md` | What to build in this phase |
| `docs/decisions.md` | Why things are the way they are |
| `docs/testing.md` | How things are tested |
| `docs/design/mockup.html` | Layout, wording and behaviour |

## Rules that are never bent

- **This repository is public.** No names, email addresses, keys, signed URLs or real video titles in code, docs, tests or commit messages.
- shadcn components from the start, never native equivalents (`select`, `dialog`, range `input`, and so on).
- Only `src/lib/storage` knows about Cloudinary. No transformations; they cost credits.
- All times are episode seconds, never part seconds.
- Every table has an owner and row-level security, with tests that try to break in.
- Test first. Never skip, weaken or delete a test to get to green.
- Nothing that costs money or needs a card.
- Check current docs before using an API of Next.js, Supabase, Cloudinary, Gemini, Serwist or MCP. They have changed since training. The docs of the installed Next.js are in `node_modules/next/dist/docs/`.
- New ideas go in `docs/backlog.md`, not into the code.
- Do the work in this session. Don't start subagents to share it out.

## Commands

```
./scripts/session-setup.sh   start Docker, install, start Supabase, write .env.local, report keys
pnpm dev                     run the app with the local storage driver
pnpm check                   lint, types, unit, database, docs
pnpm e2e                     browser tests against a production build
pnpm test:live               real Cloudinary and Gemini; needs keys
pnpm format                  Prettier; `pnpm check` fails without it
pnpm db:types                after a migration: TypeScript types from the local database
pnpm owner:create <email>    make the owner's account
pnpm ingest <folder> --series <slug>   add a folder of videos; docs/guides/ingest.md
pnpm transcribe --series <slug>   write down what is said; docs/guides/transcribe.md
pnpm embed --series <slug>   make transcripts ready for questions; docs/guides/transcribe.md
pnpm docs:check              handoffs complete, links work, no secrets
```

## Git

- Work on `claude/gallant-meitner-xdq93h` and push there only. Never push to `main`.
- Small commits, present tense, saying what changed for the person using it.
- No pull request unless the owner asks.
- **Never deploy.** No Vercel project, hosted Supabase project or domain is created by a session. Deployment is the owner's step.
