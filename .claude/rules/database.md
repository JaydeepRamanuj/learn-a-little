---
paths:
  - "supabase/**"
  - "src/server/**"
  - "src/lib/supabase/**"
  - "tests/db/**"
---

# Database

- Schema changes go through the `new-migration` skill. Never edit a migration that has been pushed.
- Every table: `id`, `owner_id not null default auth.uid()`, `created_at`, row-level security on, explicit grants, and a policy for each operation. Exceptions are listed in `docs/specs/01-architecture.md`.
- On personal tables the owner is the person who made the record, not the owner of the series.
- Policies use `can_view_series` and `owns_series`. Don't write the ownership check again in a policy.
- A child row's `with check` tests its parent too.
- `security definer` only where needed, always with `set search_path = ''`, fully qualified names, and `execute` revoked from `public` and `anon`.
- Changes that touch several rows (reorder, save parts, save quiz) are one database function, not several calls.
- The admin client skips row-level security. Only upload tickets, file deletion, the daily job, MCP, invitation acceptance, making accounts, the People screen, password resets and scripts may import it, and every query there filters by `owner_id` (the daily job and the list of people are about everyone).
- A new table gets the restrictive policy `only while active`, as in `20261230130000_people.sql`; a new definer's function that signed-in people call asks `public.is_active()`. Tests fail otherwise.
- Index every foreign key and every column a policy looks at.
