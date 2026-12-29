import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { currentSettings } from '@/server/person'
import { savePauseWhileTyping } from '@/server/settings'
import { admin, createPerson, must, removePerson, signedOut, type Client, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
const as = (client: Client) => void (request.client = client)

let person: Person
beforeAll(async () => void (person = await createPerson('typist')))
beforeEach(async () => {
  as(person.client)
  must(await admin.from('user_settings').delete().eq('owner_id', person.id).select())
})
afterAll(() => removePerson(person))

test('typing doesn’t pause the video until the person asks for it', async () => {
  expect((await currentSettings()).pauseWhileTyping).toBe(false)
  must(await person.client.from('user_settings').insert({ timezone: 'Asia/Kolkata' }).select())
  expect((await currentSettings()).pauseWhileTyping).toBe(false)
})

test('someone whose settings were made with the old default gets the new one', async () => {
  const folder = 'supabase/migrations/'
  const file = readdirSync(folder).find((name) => name.endsWith('_typing_does_not_pause.sql'))!
  const connection = new pg.Client({
    connectionString: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  })
  await connection.connect()
  try {
    // As it was before the migration, and nothing of this stays.
    await connection.query('begin')
    await connection.query('alter table public.user_settings alter column pause_while_typing set default true')
    await connection.query('insert into public.user_settings (owner_id) values ($1)', [person.id])
    const mine = async () =>
      (await connection.query('select pause_while_typing from public.user_settings where owner_id = $1', [person.id]))
        .rows
    expect(await mine()).toEqual([{ pause_while_typing: true }])
    await connection.query(readFileSync(folder + file, 'utf8'))
    expect(await mine()).toEqual([{ pause_while_typing: false }])
  } finally {
    await connection.query('rollback')
    await connection.end()
  }
})

test('it can be turned on and off again, by someone signed in only', async () => {
  expect(await savePauseWhileTyping(true)).toEqual({ ok: true, data: undefined })
  expect((await currentSettings()).pauseWhileTyping).toBe(true)
  expect(await savePauseWhileTyping(false)).toEqual({ ok: true, data: undefined })
  expect((await currentSettings()).pauseWhileTyping).toBe(false)
  expect(await savePauseWhileTyping('yes' as never)).toMatchObject({ ok: false })
  as(signedOut())
  expect(await savePauseWhileTyping(true)).toMatchObject({ ok: false })
  expect(must(await admin.from('user_settings').select('pause_while_typing').eq('owner_id', person.id))).toEqual([
    { pause_while_typing: false },
  ])
})
