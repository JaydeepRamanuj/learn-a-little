import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { hashOf } from '@/lib/token-hash'
import { codeHash } from '@/lib/people/code'
import { changePassword, changeUsername } from '@/server/account'
import { allowAsk, makeCode, makeResetLink, revokeCode, setDisabled } from '@/server/people'
import { codeList, peopleList } from '@/server/people-rows'
import { register } from '@/server/register'
import { readReset, resetPassword } from '@/server/reset'
import {
  admin,
  createGuest,
  createPerson,
  must,
  removePerson,
  signedOut,
  sql,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {}, notFound: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
const as = (client: Client) => void (request.client = client)

const NO_CODE = { ok: false, message: "This code doesn't work. Ask for a new one." }
const EMAIL_TAKEN = { ok: false, message: "Couldn't make an account with this email. If you have one, sign in." }
const NO_LINK = { ok: false, message: "This link doesn't work. Ask for a new one." }

let adminPerson: Person
let friend: Person
const made: { id: string }[] = []

beforeAll(async () => {
  ;[adminPerson, friend] = await Promise.all([createPerson('admin'), createGuest('friend')])
})
beforeEach(() => as(adminPerson.client))
afterAll(async () => {
  for (const person of [adminPerson, friend, ...made]) await removePerson(person)
})

const good = async <T>(result: Promise<{ ok: true; data: T } | { ok: false; message: string }>) => {
  const settled = await result
  if (!settled.ok) throw new Error(settled.message)
  return settled.data
}
const newEmail = () => `new-${randomUUID()}@example.com`
const newName = () => `n_${randomUUID().replaceAll('-', '').slice(0, 12)}`
const profileOf = async (id: string) => must(await admin.from('profiles').select().eq('owner_id', id).single())
const codeRow = async (id: string) => must(await admin.from('invite_codes').select().eq('id', id).single())
const accountWith = async (email: string) => {
  const found = await sql<{ id: string }>('select id from auth.users where email = $1', [email.toLowerCase()])
  for (const one of found) if (!made.some(({ id }) => id === one.id)) made.push(one)
  return found[0]
}
/** Signs in as a new client, the way a second browser would. */
const signIn = async (email: string, password: string) => {
  const client = signedOut()
  const { error } = await client.auth.signInWithPassword({ email, password })
  return error ? null : client
}
const aCode = async (uses: 1 | 5 | 10 = 1, days: 1 | 7 | 30 = 7) => {
  as(adminPerson.client)
  return good(makeCode({ note: 'For a friend', uses, days }))
}
const registerWith = (code: string, wanted: Partial<{ email: string; username: string; password: string }> = {}) => {
  as(signedOut())
  return register({ code, email: newEmail(), username: newName(), password: 'a long password', ...wanted })
}

describe('profiles', () => {
  test('every account has one, the seeded and earlier ones included', async () => {
    expect(
      await sql('select u.id from auth.users u left join public.profiles p on p.owner_id = u.id where p is null'),
    ).toEqual([])
    const profile = await profileOf(friend.id)
    expect(profile.username).toMatch(/^user_[0-9a-f]{8}$/)
    expect(profile).toMatchObject({ can_ask: false, disabled_at: null })
  })

  test('everyone signed in reads usernames, nobody reads the flags of anyone', async () => {
    const names = must(await friend.client.from('profiles').select('owner_id, username').eq('owner_id', adminPerson.id))
    expect(names).toHaveLength(1)
    for (const columns of ['can_ask', 'disabled_at', '*'])
      expect((await friend.client.from('profiles').select(columns).eq('owner_id', friend.id)).error?.code).toBe('42501')
    expect((await signedOut().from('profiles').select('username')).error?.code).toBe('42501')
  })

  test('a person changes their own username only, and never their flags', async () => {
    const name = newName()
    must(await friend.client.from('profiles').update({ username: name }).eq('owner_id', friend.id).select('username'))
    expect((await profileOf(friend.id)).username).toBe(name)
    const before = await profileOf(adminPerson.id)
    await friend.client.from('profiles').update({ username: newName() }).eq('owner_id', adminPerson.id)
    expect(await profileOf(adminPerson.id)).toEqual(before)
    for (const change of [{ can_ask: true }, { disabled_at: null }, { owner_id: adminPerson.id }])
      expect((await friend.client.from('profiles').update(change).eq('owner_id', friend.id)).error?.code).toBe('42501')
    expect((await friend.client.from('profiles').insert({ username: newName() })).error?.code).toBe('42501')
    await friend.client.from('profiles').delete().eq('owner_id', friend.id)
    expect(await profileOf(friend.id)).toMatchObject({ username: name, can_ask: false })
  })

  test('a username is 3 to 20 small letters, digits or _, and nobody else’s', async () => {
    for (const username of ['ab', 'a'.repeat(21), 'Capital', 'with space', 'dash-ed'])
      expect((await friend.client.from('profiles').update({ username }).eq('owner_id', friend.id)).error).not.toBeNull()
    const taken = (await profileOf(adminPerson.id)).username
    expect(
      (await friend.client.from('profiles').update({ username: taken }).eq('owner_id', friend.id)).error?.code,
    ).toBe('23505')
  })

  test('only the admin may ask, until the admin switches it on', async () => {
    expect(must(await adminPerson.client.rpc('may_ask'))).toBe(true)
    expect(must(await friend.client.rpc('may_ask'))).toBe(false)
    expect(must(await friend.client.rpc('is_active'))).toBe(true)
    await good(allowAsk({ personId: friend.id, on: true }))
    expect(must(await friend.client.rpc('may_ask'))).toBe(true)
    await good(allowAsk({ personId: friend.id, on: false }))
    expect(must(await friend.client.rpc('may_ask'))).toBe(false)
    as(friend.client)
    expect(await allowAsk({ personId: friend.id, on: true })).toMatchObject({ ok: false })
    expect(must(await friend.client.rpc('may_ask'))).toBe(false)
  })
})

describe('invite codes', () => {
  test('are shown once, stored as a hash, and listed for the admin alone', async () => {
    const { id, code } = await aCode(5, 30)
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
    const stored = await codeRow(id)
    expect(JSON.stringify(stored)).not.toContain(code.replaceAll('-', ''))
    expect(stored).toMatchObject({ code_hash: codeHash(code), max_uses: 5, uses: 0, note: 'For a friend' })
    const days = (Date.parse(stored.expires_at) - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29.99)
    expect(days).toBeLessThan(30.01)
    expect((await codeList()).find((one) => one.id === id)).toMatchObject({ state: 'working', uses: 0, maxUses: 5 })
    as(friend.client)
    expect(await makeCode({ note: '', uses: 1, days: 1 })).toMatchObject({ ok: false })
    expect(await revokeCode(id)).toMatchObject({ ok: false })
    expect(await codeList()).toEqual([])
    expect(must(await friend.client.from('invite_codes').select())).toEqual([])
    const forged = {
      code_hash: hashOf(randomUUID()),
      max_uses: 1,
      expires_at: new Date(Date.now() + 1e9).toISOString(),
    }
    expect((await friend.client.from('invite_codes').insert(forged)).error?.code).toBe('42501')
  })

  test('nobody can change how often one was used, not even the admin', async () => {
    const { id } = await aCode()
    expect(
      (await adminPerson.client.from('invite_codes').update({ uses: 0, max_uses: 10 }).eq('id', id)).error?.code,
    ).toBe('42501')
    for (const client of [adminPerson.client, friend.client]) {
      expect((await client.rpc('take_code' as never, { p_code_hash: 'x' } as never)).error).not.toBeNull()
      expect((await client.from('password_resets').select()).error?.code).toBe('42501')
    }
  })

  test('make an account that can sign in, with the username chosen', async () => {
    const { id, code } = await aCode()
    const email = newEmail()
    const username = newName()
    expect(await registerWith(code.toLowerCase().replaceAll('-', ' '), { email, username })).toEqual({
      ok: true,
      data: { next: '/' },
    })
    const account = await accountWith(email)
    expect(account).toBeDefined()
    expect(await profileOf(account!.id)).toMatchObject({ username, can_ask: false, disabled_at: null })
    expect((await codeRow(id)).uses).toBe(1)
    // The session is that of the new person, in the same request.
    const signedIn = (await (request.client as Client).auth.getUser()).data.user
    expect(signedIn?.id).toBe(account!.id)
    expect(await signIn(email, 'a long password')).not.toBeNull()
    expect(must(await admin.from('user_settings').select('is_owner').eq('owner_id', account!.id))).not.toContainEqual({
      is_owner: true,
    })
  })

  test('say the same for a code that is wrong, expired, revoked or used up, and make nothing', async () => {
    const expired = await aCode()
    must(
      await admin
        .from('invite_codes')
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
        .eq('id', expired.id)
        .select(),
    )
    const revoked = await aCode()
    await good(revokeCode(revoked.id))
    expect((await codeList()).find(({ id }) => id === revoked.id)?.state).toBe('revoked')
    expect((await codeList()).find(({ id }) => id === expired.id)?.state).toBe('expired')
    const usedUp = await aCode(1)
    await good(registerWith(usedUp.code))
    as(adminPerson.client)
    expect((await codeList()).find(({ id }) => id === usedUp.id)?.state).toBe('used up')
    for (const code of ['ABCD-EFGH-JKLM', '', 'x'.repeat(500), expired.code, revoked.code, usedUp.code]) {
      const email = newEmail()
      expect(await registerWith(code, { email })).toEqual(NO_CODE)
      expect(await accountWith(email)).toBeUndefined()
    }
    expect((await codeRow(usedUp.id)).uses).toBe(1)
  })

  test('let only one of two people take the last use at the same time', async () => {
    const { id, code } = await aCode(1)
    const emails = [newEmail(), newEmail()]
    as(signedOut())
    const answers = await Promise.all(
      emails.map((email) => register({ code, email, username: newName(), password: 'a long password' })),
    )
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
    expect(answers.filter(({ ok }) => !ok)).toEqual([NO_CODE])
    expect((await Promise.all(emails.map(accountWith))).filter(Boolean)).toHaveLength(1)
    expect((await codeRow(id)).uses).toBe(1)
  })

  test('give the use back when the email has an account already', async () => {
    const { id, code } = await aCode(1)
    expect(await registerWith(code, { email: friend.email.toUpperCase() })).toEqual(EMAIL_TAKEN)
    expect((await codeRow(id)).uses).toBe(0)
    expect(await signIn(friend.email, friend.password)).not.toBeNull()
  })

  test('leave no account and no use spent when the username is taken', async () => {
    const { id, code } = await aCode(1)
    const email = newEmail()
    const taken = (await profileOf(adminPerson.id)).username
    expect(await registerWith(code, { email, username: taken })).toEqual({
      ok: false,
      message: 'This username is taken. Choose another one.',
    })
    expect(await accountWith(email)).toBeUndefined()
    expect((await codeRow(id)).uses).toBe(0)
  })

  test('explain a bad username, email or password before a use is taken', async () => {
    const { id, code } = await aCode(1)
    expect(await registerWith(code, { username: 'No' })).toMatchObject({ ok: false, message: /3 to 20/ })
    expect(await registerWith(code, { email: 'nobody' })).toMatchObject({ ok: false, message: /email/ })
    expect(await registerWith(code, { password: 'short' })).toMatchObject({ ok: false, message: /10 characters/ })
    expect(await registerWith(code, { password: 'ख'.repeat(30) })).toMatchObject({ ok: false, message: /too long/ })
    expect((await codeRow(id)).uses).toBe(0)
  })
})

test('nobody makes an account without a code, through Supabase either', async () => {
  const email = newEmail()
  const { error } = await signedOut().auth.signUp({ email, password: 'a long password' })
  expect(error).not.toBeNull()
  expect(await accountWith(email)).toBeUndefined()
})

describe('the people screen', () => {
  test('lists everyone with what the admin needs, and nobody else gets it', async () => {
    const people = await peopleList()
    expect(people.find(({ id }) => id === friend.id)).toMatchObject({
      email: friend.email,
      canAsk: false,
      disabled: false,
      isAdmin: false,
    })
    expect(people.find(({ id }) => id === adminPerson.id)).toMatchObject({ isAdmin: true })
    as(friend.client)
    expect(await peopleList()).toEqual([])
    as(signedOut())
    expect(await peopleList()).toEqual([])
  })

  test('disabling ends access at once and stops signing in; enabling gives both back', async () => {
    const person = await createGuest('disabled')
    made.push(person)
    must(await person.client.from('user_settings').insert({ weekly_goal_minutes: 60 }).select())
    await good(setDisabled({ personId: person.id, disabled: true }))
    expect((await profileOf(person.id)).disabled_at).not.toBeNull()
    // The session they had is still valid as a token, but gets nothing.
    expect(must(await person.client.rpc('is_active'))).toBe(false)
    expect(must(await person.client.from('user_settings').select())).toEqual([])
    expect(await signIn(person.email, person.password)).toBeNull()
    await good(setDisabled({ personId: person.id, disabled: false }))
    expect(must(await person.client.rpc('is_active'))).toBe(true)
    expect(must(await person.client.from('user_settings').select('weekly_goal_minutes'))).toEqual([
      { weekly_goal_minutes: 60 },
    ])
    expect(await signIn(person.email, person.password)).not.toBeNull()
  })

  test('the admin can’t disable their own account, and nobody else can disable anyone', async () => {
    expect(await setDisabled({ personId: adminPerson.id, disabled: true })).toMatchObject({ ok: false })
    as(friend.client)
    expect(await setDisabled({ personId: adminPerson.id, disabled: true })).toMatchObject({ ok: false })
    expect(await makeResetLink(adminPerson.id)).toMatchObject({ ok: false })
    expect((await profileOf(adminPerson.id)).disabled_at).toBeNull()
  })
})

describe('a reset link', () => {
  test('sets a new password once, and ends the other sessions', async () => {
    const person = await createGuest('forgot')
    made.push(person)
    const { token } = await good(makeResetLink(person.id))
    expect(token).toMatch(/^[\w-]{43}$/)
    expect(JSON.stringify(must(await admin.from('password_resets').select().eq('owner_id', person.id)))).not.toContain(
      token,
    )
    as(signedOut())
    expect(await readReset(token)).toMatchObject({ username: (await profileOf(person.id)).username })
    expect(await resetPassword({ token, password: 'short' })).toMatchObject({ ok: false, message: /10 characters/ })
    expect(await resetPassword({ token, password: 'a new long password' })).toEqual({ ok: true, data: { next: '/' } })
    expect(await signIn(person.email, 'a new long password')).not.toBeNull()
    expect(await signIn(person.email, person.password)).toBeNull()
    // The phone they were signed in on can't get a new token.
    expect((await person.client.auth.refreshSession()).error).not.toBeNull()
    as(signedOut())
    expect(await readReset(token)).toBeNull()
    expect(await resetPassword({ token, password: 'yet another password' })).toEqual(NO_LINK)
  })

  test('lets out whoever had the old password, also when signing in here fails', async () => {
    const person = await createGuest('forgot')
    made.push(person)
    expect((await person.client.auth.refreshSession()).error).toBeNull()
    const { token } = await good(makeResetLink(person.id))
    const here = signedOut()
    vi.spyOn(here.auth, 'signInWithPassword').mockResolvedValue({
      data: { user: null, session: null },
      error: new Error('Request rate limit reached'),
    } as never)
    as(here)
    expect(await resetPassword({ token, password: 'a new long password' })).toMatchObject({
      ok: false,
      message: /Your password is changed/,
    })
    expect((await person.client.auth.refreshSession()).error).not.toBeNull()
  })

  test('says the same when it is expired, replaced or made up', async () => {
    const person = await createGuest('forgot')
    made.push(person)
    const old = await good(makeResetLink(person.id))
    const expired = await good(makeResetLink(person.id))
    must(
      await admin
        .from('password_resets')
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
        .eq('token_hash', hashOf(expired.token))
        .select(),
    )
    const fresh = await good(makeResetLink(person.id))
    const days =
      (Date.parse(
        must(await admin.from('password_resets').select().eq('token_hash', hashOf(fresh.token)).single()).expires_at,
      ) -
        Date.now()) /
      86_400_000
    expect(days).toBeGreaterThan(0.99)
    expect(days).toBeLessThan(1.01)
    as(signedOut())
    for (const token of [old.token, expired.token, 'a'.repeat(43), 'nonsense']) {
      expect(await readReset(token)).toBeNull()
      expect(await resetPassword({ token, password: 'a new long password' })).toEqual(NO_LINK)
    }
    expect(await signIn(person.email, person.password)).not.toBeNull()
    expect(await readReset(fresh.token)).not.toBeNull()
  })
})

describe('settings', () => {
  test('a person changes their username', async () => {
    as(friend.client)
    const name = newName()
    expect(await changeUsername(` ${name} `)).toEqual({ ok: true, data: undefined })
    expect((await profileOf(friend.id)).username).toBe(name)
    expect(await changeUsername('Bad name')).toMatchObject({ ok: false, message: /3 to 20/ })
    expect(await changeUsername((await profileOf(adminPerson.id)).username)).toEqual({
      ok: false,
      message: 'This username is taken. Choose another one.',
    })
    as(signedOut())
    expect(await changeUsername(newName())).toMatchObject({ ok: false })
  })

  test('a person changes their password with the current one', async () => {
    const person = await createGuest('changes')
    made.push(person)
    const here = (await signIn(person.email, person.password))!
    as(here)
    expect(await changePassword({ current: 'not it at all', password: 'a new long password' })).toMatchObject({
      ok: false,
      message: /current password/,
    })
    expect(await changePassword({ current: person.password, password: 'short' })).toMatchObject({
      ok: false,
      message: /10 characters/,
    })
    expect(await changePassword({ current: person.password, password: 'a new long password' })).toEqual({
      ok: true,
      data: undefined,
    })
    expect(await signIn(person.email, 'a new long password')).not.toBeNull()
    expect(await signIn(person.email, person.password)).toBeNull()
  })
})

test('only the admin invites by email, also to a series of their own', async () => {
  // From session 19 everyone has series. Inviting by email makes accounts, which is the admin's.
  const person = await createPerson('someone')
  made.push(person)
  const series = must(
    await person.client
      .from('series')
      .insert({ title: 'Mine', slug: `s-${randomUUID()}` })
      .select()
      .single(),
  )
  must(await admin.from('user_settings').update({ is_owner: false }).eq('owner_id', person.id).select())
  const { error } = await person.client
    .from('series_members')
    .insert({ series_id: series.id, invited_email: newEmail(), token_hash: hashOf(randomUUID()) })
  expect(error?.code).toBe('42501')
})
