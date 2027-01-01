# Testing

Tests are written first. A test that can't fail proves nothing, so watch each new one fail for the right reason.

| Layer | Folder | Command | Runs against | For |
|---|---|---|---|---|
| Unit | `tests/unit` | `pnpm test` | nothing | Pure rules: timeline, review dates, slugs, name order, chunks |
| Database | `tests/db` | `pnpm test:db` | local Supabase | Access rules and database functions, through real signed-in clients |
| Browser | `tests/e2e` | `pnpm e2e` | production build, local Supabase, local storage driver | What a person does |
| Live | `tests/live` | `pnpm test:live` | real Cloudinary or Gemini | The provider behaves as we think |
| Docs | `scripts/check-docs.mjs` | `pnpm docs:check` | the files | Handoffs complete, links work, no secrets |

`pnpm check` runs lint, types, unit, database and docs. Run it before every commit that touches code. Run `pnpm e2e` before finishing a session.

`createPerson` in `tests/db/helpers.ts` makes someone who owns an app; `createGuest` makes someone who doesn't. A new table needs a case in `tests/db/every-table.ts`, and a new function one in `tests/db/share-grid.test.ts`.

## Rules

- **Access is tested by trying to break in.** Every table gets a second person who attempts select, insert, update and delete. Use real clients, never the admin client, for the attempt. An update or delete blocked by row-level security returns zero rows without an error, so check the row afterwards with the admin client.
- Media fixtures are made by ffmpeg in a test helper, a few seconds long, with a burnt-in time so a seek can be checked. Never commit real videos.
- Fix the clock and time zone in any test about dates.
- Wait for conditions, never for a fixed time.
- Test phone size (390 × 844) as well as laptop for every screen.
- **Live tests** skip with a visible message when keys are missing. They use small files under `learn-a-little-test/`, delete them even when they fail, and never run in GitHub Actions.
- Provider responses recorded for unit tests hold no keys or signed URLs.
- Browser tests run with `--trace off`; turn it on to investigate one failure.
- Controls are measured against `tests/e2e/sizes.ts` (D196).
