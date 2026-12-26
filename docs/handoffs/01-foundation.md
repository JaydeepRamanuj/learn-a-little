# Handoff 01: foundation

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Someone can sign in to an empty, well-made app shell, and the database refuses everyone but the owner.

## State when you arrive

The repository holds documents, rules, skills, `scripts/session-setup.sh`, `scripts/check-docs.mjs` and the mockup. There is no application code, no `package.json` and no Supabase folder.

Checked on 26 December 2026: local Supabase starts in this container with `supabase` CLI 3.8.0 once Docker is running, and the pre-installed Playwright 1.63.0 browser plays MP4.

## Tasks

- [ ] **1.** Create the Next.js app in the existing repository without overwriting `README.md`, `CLAUDE.md`, `.gitignore`, `docs/` or `.claude/`. TypeScript strict, `src/`, App Router, pnpm. Set `packageManager` and the Node version. Pin `@playwright/test` to `1.63.0`.
- [ ] **2.** Set up shadcn/ui. Map the mockup's `:root` tokens, light and dark, to shadcn's variables; add `--mark`, `--mark-soft`, `--mark-ink`. Anek Latin through `next/font`.
- [ ] **3.** `supabase init`; in `config.jsonc` set `enable_signup` to false. Add scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:db`, `e2e`, `test:live`, `db:types`, `docs:check`, `check`.
- [ ] **4.** Test first: `tests/db/every-table.test.ts` reads every table in `public` and proves that a second person and a signed-out visitor can't select, insert, update or delete. Then write the phase 1 migration: all tables, `owns_series`, `can_view_series`, the functions, the claim and deletion triggers for stored files, grants, policies, indexes.
- [ ] **5.** Database function tests: every case listed for progress and reorder in the spec, and `create_episode` computing `start_seconds` for three parts.
- [ ] **6.** `src/lib/env.ts`, the three Supabase clients, `src/proxy.ts`. `.env.example` with every name in the architecture table and no values.
- [ ] **7.** `/login`, sign out, `next` limited to paths on this site. `pnpm owner:create <email>`. Browser tests: signed-out visitor is sent to login and then back; wrong password message; `next=//evil.example` goes to `/`.
- [ ] **8.** App shell: top bar, phone dock, theme switch without a flash of the wrong theme, skip link, empty library.
- [ ] **9.** `scripts/session-setup.sh`: also write `.env.local` from the local Supabase keys with `STORAGE_DRIVER=local` if it doesn't exist. GitHub Actions: `check` and `e2e` with local Supabase.
- [ ] **10.** Update the commands in `CLAUDE.md` if any name changed.

## Not in this session

- Any upload, storage or player code
- Series or episode screens beyond the empty library

## Watch out for

- Rows blocked by row-level security on update and delete return no error. Check the row afterwards with the admin client.
- New tables may not be reachable through the API without explicit grants.
- `proxy.ts` in the wrong folder never runs and gives no error. The signed-out browser test catches it.
- Check that ESLint and Next support the TypeScript version you install before taking the newest major.

## Done when

- `pnpm check` and `pnpm e2e` pass from a fresh clone after `./scripts/session-setup.sh`
- GitHub Actions is green
- The seeded owner signs in on phone and laptop size, sees the shell in both themes, and signs out
- A second person can touch nothing

## Outcome

_Written by this session as it finishes: what was built, how each "Done when" line was checked, what was left out and why._
