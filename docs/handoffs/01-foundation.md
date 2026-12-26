# Handoff 01: foundation

**Spec:** [`02-phase-1-watch.md`](../specs/02-phase-1-watch.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Someone can sign in to an empty, well-made app shell, and the database refuses everyone but the owner.

## State when you arrive

The repository holds documents, rules, skills, `scripts/session-setup.sh`, `scripts/check-docs.mjs` and the mockup. There is no application code, no `package.json` and no Supabase folder.

Checked on 26 December 2026: local Supabase starts in this container with `supabase` CLI 3.8.0 once Docker is running, and the pre-installed Playwright 1.63.0 browser plays MP4.

## Tasks

- [x] **1.** Create the Next.js app in the existing repository without overwriting `README.md`, `CLAUDE.md`, `.gitignore`, `docs/` or `.claude/`. TypeScript strict, `src/`, App Router, pnpm. Set `packageManager` and the Node version. Pin `@playwright/test` to `1.63.0`.
- [x] **2.** Set up shadcn/ui. Map the mockup's `:root` tokens, light and dark, to shadcn's variables; add `--mark`, `--mark-soft`, `--mark-ink`. Anek Latin through `next/font`.
- [x] **3.** `supabase init`; in `config.jsonc` set `enable_signup` to false. Add scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:db`, `e2e`, `test:live`, `db:types`, `docs:check`, `check`.
- [x] **4.** Test first: `tests/db/every-table.test.ts` reads every table in `public` and proves that a second person and a signed-out visitor can't select, insert, update or delete. Then write the phase 1 migration: all tables, `owns_series`, `can_view_series`, the functions, the claim and deletion triggers for stored files, grants, policies, indexes.
- [x] **5.** Database function tests: every case listed for progress and reorder in the spec, and `create_episode` computing `start_seconds` for three parts.
- [x] **6.** `src/lib/env.ts`, the three Supabase clients, `src/proxy.ts`. `.env.example` with every name in the architecture table and no values.
- [x] **7.** `/login`, sign out, `next` limited to paths on this site. `pnpm owner:create <email>`. Browser tests: signed-out visitor is sent to login and then back; wrong password message; `next=//evil.example` goes to `/`.
- [x] **8.** App shell: top bar, phone dock, theme switch without a flash of the wrong theme, skip link, empty library.
- [x] **9.** `scripts/session-setup.sh`: also write `.env.local` from the local Supabase keys with `STORAGE_DRIVER=local` if it doesn't exist. GitHub Actions: `check` and `e2e` with local Supabase.
- [x] **10.** Update the commands in `CLAUDE.md` if any name changed.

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

Built as planned: the app, the theme, the phase 1 schema, sign-in and sign-out, the shell with an empty library, `pnpm owner:create`, the setup script and GitHub Actions.

How each "Done when" line was checked:

- **`pnpm check` and `pnpm e2e` pass from a fresh clone.** Both ran in this container (20 unit, 135 database and 30 browser tests). GitHub Actions does the fresh clone: it runs the same `session-setup.sh`, then the same commands.
- **GitHub Actions is green.** Both jobs, `check` and `e2e`, passed on `1f75981`. What came after it is one setting for the dev server and these documents.
- **The seeded owner signs in, sees the shell in both themes, and signs out.** Browser tests at 390 × 844 and 1280 × 900. Login and the empty library were also looked at in both sizes and themes beside the mockup. The logo's diamond was cut off when drawn large; fixed.
- **A second person can touch nothing.** `every-table.test.ts` reads the table list from the database and tries select, insert, update and delete as a second person and signed out. To be sure it can fail, seven rules were broken one at a time (security off, open policies, a missing parent check, the claim trigger off, a table with no test case, a grant to signed-out visitors). Each made tests fail, and all pass again since they were restored.

Different from the brief:

- A part's start and an episode's length are kept by triggers, not only by `create_episode`, so a direct API call can't write wrong times either.
- `create_episode` takes `p_parts` before `p_poster`, because the poster is optional. The spec is corrected.
- Choices are D21 to D26 in `docs/decisions.md`.

Left out:

- A person's `user_settings` row is not made on first load. Nothing reads it yet; it is noted in handoff 04, which needs the time zone.
- The empty library says what will appear there but offers no next step, because adding a series is session 03.
- The page for a failed load (`error.tsx`) was not seen in a browser: nothing in this session's pages can fail yet.
- Hidden typing in `pnpm owner:create` was checked by hand in a terminal; the test sends the password through a pipe.
