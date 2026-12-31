import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { getSeries, listSeries } from '@/server/library'
import { membersOf } from '@/server/member-rows'
import { leaveSeries } from '@/server/saves'
import { findPeople, invite, shareWith, shareWithEveryone } from '@/server/share'
import {
  admin,
  createEpisode,
  createGuest,
  createPerson,
  createSeries,
  must,
  removePerson,
  type Client,
  type Person,
} from './helpers'

/**
 * Sharing a series with a person by their username, as anyone may, and with everyone. Nobody learns an email address
 * that way, and only the admin invites by email.
 */
const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {}, notFound: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
const as = (client: Client) => void (request.client = client)

let sharer: Person
let friend: Person
let turnedOff: Person
let adminPerson: Person
let series: { id: string; slug: string }
let episode: string
const names = {} as Record<'sharer' | 'friend' | 'turnedOff', string>

const usernameOf = async (person: Person) =>
  must(await admin.from('profiles').select('username').eq('owner_id', person.id).single()).username

beforeAll(async () => {
  ;[sharer, friend, turnedOff, adminPerson] = await Promise.all([
    createGuest('sharer'),
    createGuest('friend'),
    createGuest('off'),
    createPerson('admin'),
  ])
  series = await createSeries(sharer, 'By name')
  episode = await createEpisode(sharer, series.id)
  names.sharer = await usernameOf(sharer)
  names.friend = await usernameOf(friend)
  names.turnedOff = await usernameOf(turnedOff)
  must(
    await admin
      .from('profiles')
      .update({ disabled_at: new Date().toISOString() })
      .eq('owner_id', turnedOff.id)
      .select(),
  )
})
afterAll(async () => {
  for (const person of [sharer, friend, turnedOff, adminPerson]) await removePerson(person)
})

const canWatch = async (person: Person) => must(await person.client.rpc('can_view_series', { series_id: series.id }))

describe('sharing by username', () => {
  test('is refused for an unknown, own or turned-off username, the last two as the first', async () => {
    as(sharer.client)
    const unknown = await shareWith({ seriesId: series.id, username: 'nobody_has_this' })
    expect(unknown).toMatchObject({ ok: false, message: expect.stringContaining('Nobody') })
    expect(await shareWith({ seriesId: series.id, username: names.turnedOff })).toEqual(unknown)
    expect(await shareWith({ seriesId: series.id, username: names.sharer })).toMatchObject({
      ok: false,
      message: 'This is you. Choose someone else.',
    })
    expect(must(await admin.from('series_members').select('id').eq('series_id', series.id))).toEqual([])
  })

  test('is refused to anyone but the owner of the series, through the app and the API', async () => {
    as(friend.client)
    expect(await shareWith({ seriesId: series.id, username: names.friend })).toMatchObject({ ok: false })
    const { error } = await friend.client.rpc('share_with', { p_series_id: series.id, p_username: names.friend })
    expect(error?.code).toBe('42501')
    expect(await canWatch(friend)).toBe(false)
  })

  test('lets them watch at once, and the list shows their username and never an address', async () => {
    as(sharer.client)
    const first = await shareWith({ seriesId: series.id, username: ` ${names.friend.toUpperCase()} ` })
    expect(first).toMatchObject({ ok: true })
    // Twice is the same as once.
    expect(await shareWith({ seriesId: series.id, username: names.friend })).toEqual(first)
    expect(await canWatch(friend)).toBe(true)

    const members = await membersOf(series.id)
    expect(members).toEqual([
      { id: expect.any(String), email: null, username: names.friend, state: 'watching', showsNotes: false },
    ])
    const rows = must(await admin.from('series_members').select().eq('series_id', series.id))
    expect(JSON.stringify(rows)).not.toContain(friend.email)
    expect(rows).toMatchObject([{ invited_email: null, token_hash: null, user_id: friend.id }])

    as(friend.client)
    const library = await listSeries()
    expect(library).toMatchObject([{ id: series.id, isOwn: false, sharer: names.sharer }])
    expect(await getSeries(series.slug)).toMatchObject({ relation: 'shared', sharer: names.sharer })
  })

  test('Leave takes it from their library, and sharing again brings back their notes', async () => {
    as(friend.client)
    must(
      await friend.client
        .from('notes')
        .insert({ episode_id: episode, at_seconds: 4, body_md: 'Kept by name' })
        .select(),
    )
    expect(await leaveSeries(series.id)).toEqual({ ok: true, data: undefined })
    expect(await canWatch(friend)).toBe(false)
    expect(await listSeries()).toEqual([])
    expect(must(await friend.client.from('notes').select('body_md').eq('owner_id', friend.id))).toEqual([])
    // Kept, out of reach.
    expect(must(await admin.from('notes').select('body_md').eq('owner_id', friend.id))).toEqual([
      { body_md: 'Kept by name' },
    ])
    as(sharer.client)
    expect(await membersOf(series.id)).toEqual([])
    expect(await shareWith({ seriesId: series.id, username: names.friend })).toMatchObject({ ok: true })
    expect(must(await friend.client.from('notes').select('body_md').eq('owner_id', friend.id))).toEqual([
      { body_md: 'Kept by name' },
    ])
  })

  test('tells the owner before deleting that someone else keeps notes in it', async () => {
    const keeps = async (person: Person, episodeId?: string) =>
      must(await person.client.rpc('others_keep_notes', { p_series_id: series.id, p_episode_id: episodeId }))
    expect(await keeps(sharer)).toBe(true)
    expect(await keeps(sharer, episode)).toBe(true)
    const other = await createEpisode(sharer, series.id)
    expect(await keeps(sharer, other)).toBe(false)
    expect(await keeps(friend)).toBe(false)
    // What they didn't get counts as much as what they wrote.
    must(await friend.client.from('marks').insert({ episode_id: other, at_seconds: 3 }).select('id'))
    expect(await keeps(sharer, other)).toBe(true)
  })
})

test('finding people gives usernames and nothing else, not one’s own', async () => {
  as(sharer.client)
  const found = await findPeople(names.friend.slice(0, 9))
  expect(found.ok && found.data).toContain(names.friend)
  expect(found.ok && found.data.every((name) => /^[a-z0-9_]+$/.test(name))).toBe(true)
  const own = await findPeople(names.sharer)
  expect(own.ok && own.data).not.toContain(names.sharer)
  // _ is a letter of a username here, not "any one character".
  const underscore = await findPeople('r_')
  expect(underscore.ok && underscore.data.every((name) => name.includes('r_'))).toBe(true)
})

test('nobody but the admin invites by email, through the app or the API', async () => {
  as(sharer.client)
  expect(await invite({ seriesId: series.id, email: 'someone@example.com' })).toEqual({
    ok: false,
    message: 'Only the admin invites by email. Share it by username.',
  })
  const { error } = await sharer.client
    .from('series_members')
    .insert({ series_id: series.id, invited_email: 'someone@example.com', token_hash: 'a'.repeat(64) })
  expect(error?.code).toBe('42501')
  // Nor can a row hold someone without an address or a person.
  const own = await createSeries(adminPerson)
  const bare = await adminPerson.client.from('series_members').insert({ series_id: own.id })
  expect(bare.error).not.toBeNull()
})

test('a series is in a library for one reason: shared by name replaces added, and what is shared can’t be added', async () => {
  const other = await createSeries(sharer, 'Both ways')
  must(await sharer.client.from('series').update({ visibility: 'public' }).eq('id', other.id).select('id'))
  must(await friend.client.from('series_saves').insert({ series_id: other.id }).select('id'))
  as(friend.client)
  expect(await getSeries(other.slug)).toMatchObject({ relation: 'saved' })
  as(sharer.client)
  expect(await shareWith({ seriesId: other.id, username: names.friend })).toMatchObject({ ok: true })
  expect(must(await admin.from('series_saves').select('id').eq('series_id', other.id))).toEqual([])
  as(friend.client)
  expect(await getSeries(other.slug)).toMatchObject({ relation: 'shared' })
  const again = await friend.client.from('series_saves').insert({ series_id: other.id })
  expect(again.error?.code).toBe('42501')
})

test('only the owner shares with everyone, and makes it private again', async () => {
  as(friend.client)
  expect(await shareWithEveryone({ seriesId: series.id, everyone: true })).toMatchObject({ ok: false })
  as(sharer.client)
  expect(await shareWithEveryone({ seriesId: series.id, everyone: true })).toEqual({ ok: true, data: undefined })
  const { public_since } = must(await admin.from('series').select('public_since').eq('id', series.id).single())
  expect(public_since).not.toBeNull()
  expect(await getSeries(series.slug)).toMatchObject({ isPublic: true, relation: 'own' })
  expect(await shareWithEveryone({ seriesId: series.id, everyone: false })).toEqual({ ok: true, data: undefined })
  expect(await getSeries(series.slug)).toMatchObject({ isPublic: false })
})
