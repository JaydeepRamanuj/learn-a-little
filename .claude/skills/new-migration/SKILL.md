---
name: new-migration
description: Use for any change to the database schema, access policies or database functions in this project.
---

# Add a migration

1. Write the access test first, in `tests/db`: the owner can, a second person can't, a signed-out visitor can't. For each of select, insert, update, delete.
2. `pnpm exec supabase migration new <what_changes>`.
3. In the file, for a new table, in this order: create table with constraints → indexes on foreign keys and policy columns → `enable row level security` → `grant` to `authenticated` only what is needed → one policy per operation → if it holds a storage id, a unique index on it, the trigger that claims the pending upload, and the `after delete` trigger that queues the file for deletion.
4. For a function: caller's rights unless there is a reason; `set search_path = ''`; `revoke execute … from public, anon`; `grant execute … to authenticated`.
5. `pnpm exec supabase db reset`, then `pnpm db:types` to regenerate the TypeScript types.
6. Run `pnpm test:db` and see the new tests pass. Run `pnpm exec supabase db advisors --local` if this CLI version has it, and fix what it reports.
7. Update the data model table in the phase spec if the result differs from it.

A migration that has been pushed is never edited. Add another one.

The access test for all tables at once lives in `tests/db/every-table.test.ts`. It reads the table list from the database, so a new table with no policy fails it. Don't add exceptions to it without a decision.
