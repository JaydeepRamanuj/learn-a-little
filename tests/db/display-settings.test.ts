import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { PREFS_COOKIE, USUAL, decodePrefs } from '@/lib/prefs'
import { currentSettings } from '@/server/person'
import { savePrefs, saveProfile } from '@/server/settings'
import { admin, createPerson, must, removePerson, signedOut, type Client, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown, cookies: new Map<string, string>() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ set: (name: string, value: string) => void request.cookies.set(name, value) }),
}))
const as = (client: Client) => void (request.client = client)

let person: Person
let other: Person
beforeAll(async () => {
  person = await createPerson('reader')
  other = await createPerson('other')
})
beforeEach(async () => {
  as(person.client)
  request.cookies.clear()
  must(await admin.from('user_settings').delete().in('owner_id', [person.id, other.id]).select())
})
afterAll(async () => {
  await removePerson(person)
  await removePerson(other)
})

test('without a row, everything is the usual', async () => {
  expect(await currentSettings()).toMatchObject({ prefs: USUAL, displayName: '', avatar: null })
})

test('a choice is kept for the person, and written in the cookie', async () => {
  expect(await savePrefs({ textSize: 'xl', language: 'gu' })).toEqual({ ok: true, data: undefined })
  expect(await savePrefs({ captions: true, keepScreenOn: false })).toEqual({ ok: true, data: undefined })
  const wanted = { ...USUAL, textSize: 'xl', language: 'gu', captions: true, keepScreenOn: false }
  expect((await currentSettings()).prefs).toEqual(wanted)
  expect(decodePrefs(request.cookies.get(PREFS_COOKIE))).toEqual(wanted)
})

test('what isn’t a setting is refused, and so is someone signed out', async () => {
  expect(await savePrefs({ textSize: 'huge' as never })).toMatchObject({ ok: false })
  expect(await savePrefs({ isOwner: true } as never)).toMatchObject({ ok: false })
  expect(await savePrefs({})).toMatchObject({ ok: false })
  as(signedOut())
  expect(await savePrefs({ captions: true })).toMatchObject({ ok: false })
})

test('nobody can read or change someone else’s, and the database refuses what doesn’t fit', async () => {
  await savePrefs({ language: 'hi' })
  const theirs = other.client
  expect(must(await theirs.from('user_settings').select('language').eq('owner_id', person.id))).toEqual([])
  must(
    await theirs
      .from('user_settings')
      .update({ language: 'gu', display_name: 'Taken' })
      .eq('owner_id', person.id)
      .select(),
  )
  const mine = async () =>
    must(await admin.from('user_settings').select('language, display_name').eq('owner_id', person.id).single())
  expect(await mine()).toEqual({ language: 'hi', display_name: '' })

  const own = person.client
  for (const change of [
    { text_size: 'huge' },
    { language: 'fr' },
    { display_name: 'a'.repeat(81) },
    { avatar: 'https://example.com/a.png' },
    { avatar: `data:image/webp;base64,${'A'.repeat(60_001)}` },
  ]) {
    const { error } = await own.from('user_settings').update(change).eq('owner_id', person.id)
    expect(error, Object.keys(change)[0]).not.toBeNull()
  }
})

test('a name and a picture are kept, and only ones that fit', async () => {
  const picture = 'data:image/webp;base64,UklGRg=='
  expect(await saveProfile({ displayName: '  Demo User ' })).toMatchObject({ ok: true })
  expect(await saveProfile({ avatar: picture })).toMatchObject({ ok: true })
  expect(await currentSettings()).toMatchObject({ displayName: 'Demo User', avatar: picture })
  expect(await saveProfile({ displayName: 'a'.repeat(81) })).toMatchObject({ ok: false })
  expect(await saveProfile({ avatar: 'https://example.com/a.png' })).toMatchObject({ ok: false })
  expect(await saveProfile({ avatar: null })).toMatchObject({ ok: true })
  expect(await currentSettings()).toMatchObject({ displayName: 'Demo User', avatar: null })
  as(signedOut())
  expect(await saveProfile({ displayName: 'x' })).toMatchObject({ ok: false })
})
