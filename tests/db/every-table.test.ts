import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { all, cases, DENIED, makeEverything, tables, untyped, type Made, type Row } from './every-table'
import { createPerson, must, removePerson, signedOut, sql, type Person } from './helpers'

let owner: Person
let second: Person
let made: Made

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  made = await makeEverything(owner)
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

test('there are tables to check', () => expect(tables.length).toBeGreaterThanOrEqual(14))

test('every table has row-level security, an owner and a creation time', async () => {
  expect(tables.filter((table) => !table.secured)).toEqual([])
  const columns = await sql<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
     where table_schema = 'public' and column_name in ('owner_id', 'created_at') and is_nullable = 'NO'`,
  )
  expect(columns).toHaveLength(tables.length * 2)
})

test('a signed-out visitor has no privilege on any table and can call no function', async () => {
  const privileges = await sql(`
    select c.relname, p.privilege
    from pg_class c, unnest(array['select','insert','update','delete','truncate','references','trigger']) p(privilege)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m')
      and has_table_privilege('anon', c.oid, p.privilege)`)
  expect(privileges).toEqual([])
  const functions = await sql(`
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')`)
  expect(functions).toEqual([])
})

test('every function has a fixed search path', async () => {
  const loose = await sql(`
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not coalesce(p.proconfig @> array['search_path=""'], false)`)
  expect(loose).toEqual([])
})

test('every table lets in only someone whose account is active', async () => {
  const guarded = await sql<{ name: string }>(`
    select tablename as name from pg_policies
    where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'ALL' and roles = '{authenticated}'
      and qual = '( SELECT is_active() AS is_active)' and with_check = qual
    order by 1`)
  expect(guarded.map(({ name }) => name)).toEqual(tables.map(({ name }) => name))
})

test('every function with its maker’s rights that signed-in people may call asks whether their account is active', async () => {
  const unguarded = await sql<{ name: string }>(`
    select p.proname as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname <> 'is_active'
      and has_function_privilege('authenticated', p.oid, 'execute') and p.prosrc !~ 'public\\.is_active\\(\\)'`)
  expect(unguarded).toEqual([])
})

/**
 * Drops what belongs to series that someone else shares with everyone just now, in this file or another: everyone
 * with an account may read those (`share-grid.test.ts` tests them).
 */
async function withoutPublic(rows: Row[]) {
  const shared = must(await all.from('series').select('id').eq('visibility', 'public').neq('owner_id', owner.id))
  const series = new Set(shared.map(({ id }) => id as string))
  const episodes = new Set(
    must(
      await all
        .from('episodes')
        .select('id')
        .in('series_id', [...series]),
    ).map(({ id }) => id as string),
  )
  return rows.filter(
    (row) =>
      row.owner_id === owner.id ||
      (!series.has(row.id as string) &&
        !series.has(row.series_id as string) &&
        !episodes.has(row.episode_id as string)),
  )
}

describe.each(tables)('$name', ({ name, key }) => {
  const item = () => {
    const found = cases[name]
    if (!found) throw new Error(`Add "${name}" to the cases in every-table.ts, so that its access rules are tested.`)
    return found
  }
  const stored = async () => must(await all.from(name).select().eq('owner_id', owner.id).order(key)) as Row[]
  const attackers = [
    ['a second person', () => untyped(second.client)],
    ['a signed-out visitor', () => untyped(signedOut())],
  ] as const

  test('the owner sees their own row', async () => {
    expect((await stored()).length).toBeGreaterThan(0)
    const { columns } = item()
    const { data, error } = columns
      ? await untyped(owner.client).from(name).select(columns).eq('owner_id', owner.id)
      : await untyped(owner.client).from(name).select()
    if (item().serverOnly) expect(error?.code).toBe(DENIED)
    else expect((await withoutPublic(data as Row[])).length).toBe((await stored()).length)
  })

  describe.each(attackers)('%s', (_, attacker) => {
    test('sees nothing', async () => {
      const { data } = await attacker().from(name).select()
      // Except their own settings, which everyone has.
      expect((await withoutPublic((data ?? []) as Row[])).filter((row) => row.owner_id !== second.id)).toEqual([])
    })

    test("can't add a row in the owner's name", async () => {
      const before = await stored()
      const { error } = await attacker()
        .from(name)
        .insert((await item().another(owner.id, made)) as never)
      expect(error?.code).toBe(DENIED)
      expect(await stored()).toEqual(before)
    })

    test("can't change anything", async () => {
      const before = await stored()
      await attacker()
        .from(name)
        .update(item().change as never)
        .eq('owner_id', owner.id)
      for (const row of before)
        await attacker()
          .from(name)
          .update(item().change as never)
          .eq(key, row[key] as string)
      expect(await stored()).toEqual(before)
    })

    test("can't delete anything", async () => {
      const before = await stored()
      await attacker().from(name).delete().eq('owner_id', owner.id)
      for (const row of before)
        await attacker()
          .from(name)
          .delete()
          .eq(key, row[key] as string)
      expect(await stored()).toEqual(before)
    })
  })

  test("a second person can't attach a row of their own to the owner's things", async () => {
    if (item().standsAlone) return
    const { error } = await untyped(second.client)
      .from(name)
      .insert((await item().another(second.id, made)) as never)
    expect(error?.code).toBe(DENIED)
    if (item().serverOnly) return
    expect(must(await all.from(name).select().eq('owner_id', second.id))).toHaveLength(0)
  })

  test('the row used in the attempts is a valid one', async () => {
    // Otherwise the attempts above could be failing for a reason that has nothing to do with access.
    if (key === 'owner_id') return // the owner already has their only row
    const added = must(
      await all
        .from(name)
        .insert((await item().another(owner.id, made)) as never)
        .select()
        .single(),
    ) as Row
    must(
      await all
        .from(name)
        .delete()
        .eq(key, added[key] as string)
        .select(),
    )
  })
})
