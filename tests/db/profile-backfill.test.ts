import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { createPerson, removePerson, type Person } from './helpers'

let person: Person
beforeAll(async () => void (person = await createPerson('without-profile')))
afterAll(() => removePerson(person))

test('an account from before people had profiles, whose short name was taken, gets one in the upgrade', async () => {
  const folder = 'supabase/migrations/'
  const file = readdirSync(folder).find((name) => name.endsWith('_every_account_has_a_profile.sql'))!
  const connection = new pg.Client({
    connectionString: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  })
  await connection.connect()
  try {
    // As the first backfill left it, and nothing of this stays.
    await connection.query('begin')
    await connection.query('delete from public.profiles where owner_id = $1', [person.id])
    const mine = async () =>
      (await connection.query('select username from public.profiles where owner_id = $1', [person.id])).rows
    expect(await mine()).toEqual([])
    await connection.query(readFileSync(folder + file, 'utf8'))
    expect(await mine()).toEqual([{ username: 'user_' + person.id.replaceAll('-', '').slice(0, 15) }])
  } finally {
    await connection.query('rollback')
    await connection.end()
  }
})
