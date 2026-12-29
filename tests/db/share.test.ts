import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import * as capture from '@/app/api/capture/route'
import { GET as exported } from '@/app/api/export/[slug]/route'
import { GET as onDevice } from '@/app/api/offline/route'
import { GET as room } from '@/app/api/storage-usage/route'
import { POST as ticket } from '@/app/api/uploads/ticket/route'
import { hashOf } from '@/lib/token-hash'
import { invite as inviteAction, removeMember, renewInvitation, showMyNotes } from '@/server/share'
import { join, joinSignedIn } from '@/server/join'
import { getSeries, listSeries } from '@/server/library'
import { membersOf, readInvitation, wasShared } from '@/server/member-rows'
import { episodeContext, listEpisodes } from '@/server/mcp'
import { search } from '@/server/search'
import { storageReport } from '@/server/storage-usage'
import { makeToken } from '@/server/tokens'
import { getEpisode } from '@/server/watch'
import {
  admin,
  createEpisode,
  createGuest,
  createPerson,
  createSeries,
  letIn,
  must,
  pendingUpload,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let guest: Person
let series: Awaited<ReturnType<typeof createSeries>>
let episode: string
let privateEpisode: string
const made: { id: string }[] = []

beforeAll(async () => {
  ;[owner, guest] = await Promise.all([createPerson('owner'), createGuest('guest')])
  series = await createSeries(owner, 'Shared')
  episode = await createEpisode(owner, series.id, [60], 'Tools for agents')
  privateEpisode = await createEpisode(owner, (await createSeries(owner, 'Private')).id, [60], 'Salary talks')
  must(
    await owner.client
      .from('notes')
      .insert([
        { episode_id: episode, at_seconds: 5, kind: 'note', body_md: 'The owner wrote zebra' },
        { episode_id: episode, at_seconds: 60, kind: 'recap', body_md: 'The owner learned zebra' },
        { episode_id: privateEpisode, at_seconds: 5, kind: 'note', body_md: 'Private zebra' },
      ])
      .select(),
  )
  must(
    await owner.client.from('marks').insert({ episode_id: episode, at_seconds: 7, reason: 'Owner is lost' }).select(),
  )
  for (const [id, text] of [
    [episode, 'Giraffes in the open'],
    [privateEpisode, 'Giraffes in private'],
  ] as const)
    must(
      await admin.rpc('replace_transcript', {
        p_owner_id: owner.id,
        p_episode_id: id,
        p_segments: [{ start_seconds: 1, end_seconds: 2, text }],
      }),
    )
})
beforeEach(async () => {
  must(await admin.from('series_members').delete().eq('owner_id', owner.id).select())
  must(await admin.from('notes').delete().eq('owner_id', guest.id).select())
  as(owner.client)
})
afterAll(async () => {
  for (const person of [owner, guest, ...made]) await removePerson(person)
})

const row = async (id: string) => must(await admin.from('series_members').select().eq('id', id).single())
const good = async <T>(result: Promise<{ ok: true; data: T } | { ok: false; message: string }>) => {
  const settled = await result
  if (!settled.ok) throw new Error(settled.message)
  return settled.data
}
const NO_USE = { ok: false, message: "This invitation doesn't work any more. Ask for a new link." }
/** An address nobody has yet. Whoever joins with it is removed afterwards. */
const newAddress = () => `New.${randomUUID()}@Example.com`
const accountOf = async (id: string | null) => {
  const { data } = await admin.auth.admin.getUserById(id!)
  if (data.user && !made.some((one) => one.id === id)) made.push({ id: data.user.id })
  return data.user
}

describe('an invitation', () => {
  test('is one per address, whatever its capitals, and a second one replaces the first link', async () => {
    const email = newAddress()
    const first = await good(inviteAction({ seriesId: series.id, email }))
    const second = await good(inviteAction({ seriesId: series.id, email: ` ${email.toUpperCase()} ` }))
    expect(second.id).toBe(first.id)
    expect(await readInvitation(first.token)).toBeNull()
    expect(await readInvitation(second.token)).toMatchObject({ email: email.toLowerCase(), series: 'Shared' })
    expect(await membersOf(series.id)).toMatchObject([{ email: email.toLowerCase(), state: 'invited' }])
    const later = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    expect((await membersOf(series.id)).map(({ id }) => id)).toEqual([later.id, first.id])
  })

  test('stores only the hash of the token', async () => {
    const { id, token } = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    const stored = await row(id)
    expect(JSON.stringify(stored)).not.toContain(token)
    expect(stored.token_hash).toBe(hashOf(token))
    const days = (Date.parse(stored.expires_at) - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.99)
    expect(days).toBeLessThan(7.01)
  })

  test('is refused for nonsense, for one’s own address, for who can watch already, and by anyone but the owner', async () => {
    expect(await inviteAction({ seriesId: series.id, email: 'nobody' })).toMatchObject({ ok: false })
    expect(await inviteAction({ seriesId: series.id, email: owner.email.toUpperCase() })).toMatchObject({ ok: false })
    await letIn(owner, series.id, guest)
    expect(await inviteAction({ seriesId: series.id, email: guest.email })).toEqual({
      ok: false,
      message: 'This person can already watch the series.',
    })
    as(guest.client)
    expect(await inviteAction({ seriesId: series.id, email: newAddress() })).toMatchObject({ ok: false })
    expect(await membersOf(series.id)).toEqual([])
    as(signedOut())
    expect(await inviteAction({ seriesId: series.id, email: newAddress() })).toMatchObject({ ok: false })
  })
})

describe('joining', () => {
  test('makes an account for the invited address, once, however often it is sent', async () => {
    const email = newAddress()
    const { id, token } = await good(inviteAction({ seriesId: series.id, email }))
    as(signedOut())
    const form = { token, password: 'a long password' }
    const answers = await Promise.all([join(form), join(form)])
    const joined = { ok: true, data: { next: `/series/${series.slug}` } }
    const person = await accountOf((await row(id)).user_id)
    expect(answers).toEqual([joined, joined])
    expect(person?.email).toBe(email.toLowerCase())
    // The reply was lost, and the same page sends it again.
    expect(await join(form)).toEqual(joined)
    expect((await listSeries()).map(({ title, isOwn }) => [title, isOwn])).toEqual([['Shared', false]])
    // Nobody else gets in with it, not even with an account.
    as(guest.client)
    expect(await joinSignedIn(token)).toEqual(NO_USE)
    as(signedOut())
    expect(await join({ token, password: 'another password' })).toEqual(NO_USE)
  })

  test('says what is wrong with a password, and keeps the invitation', async () => {
    const { id, token } = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    as(signedOut())
    expect(await join({ token, password: 'short' })).toMatchObject({ ok: false, message: /10 characters/ })
    expect(await join({ token, password: 'ख'.repeat(30) })).toMatchObject({ ok: false, message: /too long/ })
    expect((await row(id)).accepted_at).toBeNull()
  })

  test('asks someone with an account for their password, or takes them as they are signed in', async () => {
    const one = await good(inviteAction({ seriesId: series.id, email: guest.email.toUpperCase() }))
    expect(await readInvitation(one.token)).toMatchObject({ hasAccount: true })
    as(signedOut())
    expect(await join({ token: one.token, password: 'not the password' })).toMatchObject({
      ok: false,
      message: /isn't the password/,
    })
    expect(await join({ token: one.token, password: guest.password })).toMatchObject({ ok: true })
    as(owner.client)
    await good(removeMember(one.id))
    const two = await good(inviteAction({ seriesId: series.id, email: guest.email }))
    as(guest.client)
    expect(await joinSignedIn(two.token)).toMatchObject({ ok: true })
    expect(await joinSignedIn(two.token)).toMatchObject({ ok: true })
  })

  test('is refused with the account of another address, and for the owner', async () => {
    const { id, token } = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    as(guest.client)
    expect(await joinSignedIn(token)).toEqual(NO_USE)
    as(owner.client)
    expect(await joinSignedIn(token)).toEqual(NO_USE)
    expect((await row(id)).accepted_at).toBeNull()
  })

  test('says the same for a link that is expired, replaced, taken back or made up', async () => {
    const expired = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    must(
      await admin
        .from('series_members')
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
        .eq('id', expired.id)
        .select(),
    )
    expect((await membersOf(series.id))[0]!.state).toBe('expired')
    const replaced = await good(inviteAction({ seriesId: series.id, email: newAddress() }))
    const fresh = await good(renewInvitation(replaced.id))
    const removed = await good(inviteAction({ seriesId: series.id, email: guest.email }))
    await good(removeMember(removed.id))
    for (const token of [expired.token, replaced.token, removed.token, 'x'.repeat(43), 'x', '']) {
      as(signedOut())
      expect(await readInvitation(token)).toBeNull()
      expect(await join({ token, password: guest.password })).toEqual(NO_USE)
      as(guest.client)
      expect(await joinSignedIn(token)).toEqual(NO_USE)
    }
    expect(await readInvitation(fresh.token)).not.toBeNull()
    as(owner.client)
    const again = await good(renewInvitation(expired.id))
    expect(await readInvitation(again.token)).not.toBeNull()
  })

  test('stops for a while after many tries, and then goes on', async () => {
    const { id, token } = await good(inviteAction({ seriesId: series.id, email: guest.email }))
    as(signedOut())
    for (let tries = 0; tries < 10; tries++)
      expect(await join({ token, password: 'a wrong guess' })).toMatchObject({ message: /isn't the password/ })
    expect(await join({ token, password: guest.password })).toMatchObject({ ok: false, message: /Too many tries/ })
    must(
      await admin
        .from('series_members')
        .update({ tries_since: new Date(Date.now() - 16 * 60_000).toISOString() })
        .eq('id', id)
        .select(),
    )
    expect(await join({ token, password: guest.password })).toMatchObject({ ok: true })
  })

  test('with a new link starts counting tries anew', async () => {
    const { id, token } = await good(inviteAction({ seriesId: series.id, email: guest.email }))
    as(signedOut())
    for (let tries = 0; tries < 11; tries++) await join({ token, password: 'a wrong guess' })
    as(owner.client)
    // Anything else the owner changes leaves the count as it is.
    await good(showMyNotes({ id, show: true }))
    expect(await row(id)).toMatchObject({ tries: 11 })
    const fresh = await good(renewInvitation(id))
    as(signedOut())
    expect(await join({ token: fresh.token, password: guest.password })).toMatchObject({ ok: true })
  })
})

describe('someone who was let in', () => {
  const get = (route: typeof onDevice, query = `episodes=${episode},${privateEpisode}`) =>
    route(new Request(`http://localhost/api/x?${query}`))
  const write = (id: string, body: string) =>
    capture.POST(
      new Request('http://localhost/api/capture', {
        method: 'POST',
        body: JSON.stringify({ put: { type: 'note', id, episodeId: episode, kind: 'note', at: 3, body, frame: null } }),
      }),
    )

  test('gets addresses only for what they can read, and nothing about where it came from', async () => {
    must(
      await admin
        .from('episode_origins')
        .upsert({ episode_id: episode, owner_id: owner.id, prompt: 'secret' }, { onConflict: 'episode_id' })
        .select(),
    )
    await letIn(owner, series.id, guest)
    as(guest.client)
    const page = await getEpisode(episode)
    expect(page).toMatchObject({ isOwn: false, captured: [], shown: [], lastRecap: null, origin: { prompt: '' } })
    expect(page!.parts).toHaveLength(1)
    expect(await getEpisode(privateEpisode)).toBeNull()
    expect(await getSeries(series.slug)).toMatchObject({ isOwn: false, captured: [], shown: [] })
    expect((await (await get(onDevice)).json()).map(({ id }: { id: string }) => id)).toEqual([episode])
  })

  test('reads the owner’s notes only while they are shown, apart from their own, and never the unclear moments', async () => {
    const { id } = await letIn(owner, series.id, guest)
    as(guest.client)
    expect((await write(randomUUID(), 'My zebra')).status).toBe(204)
    expect((await getEpisode(episode))!.shown).toEqual([])
    as(owner.client)
    await good(showMyNotes({ id, show: true }))
    as(guest.client)
    const page = (await getEpisode(episode))!
    expect(page.shown.map(({ body }) => body)).toEqual(['The owner wrote zebra', 'The owner learned zebra'])
    expect(page.captured.map((item) => item.type === 'note' && item.body)).toEqual(['My zebra'])
    const whole = (await getSeries(series.slug))!
    expect([whole.shown.length, whole.captured.length]).toEqual([2, 1])
    expect(JSON.stringify([page, whole])).not.toContain('Owner is lost')
    // A picture in one of them can be seen, and isn't kept on a device either.
    const frame = await pendingUpload(owner.id)
    must(await owner.client.from('notes').update({ frame_storage_id: frame }).eq('id', page.shown[0]!.id).select())
    expect(Object.keys((await getEpisode(episode))!.pictures)).toEqual([frame])
    expect((await (await get(onDevice)).json())[0].pictures).toEqual({})
    // Reading isn't changing.
    const [theirs] = page.shown
    expect((await write(theirs!.id, 'Taken')).status).toBe(404)
    // Not in what is kept on a device, sent back from it, exported or searched.
    for (const text of [
      await (await get(onDevice)).text(),
      await (await get(capture.GET)).text(),
      await (
        await exported(new Request('http://localhost'), { params: Promise.resolve({ slug: series.slug }) })
      ).text(),
      JSON.stringify([await search('zebra'), await search('')]),
    ]) {
      expect(text).toContain('My zebra')
      expect(text).not.toMatch(/The owner|Private/)
    }
    // The owner sees their own only.
    as(owner.client)
    expect(JSON.stringify([await getEpisode(episode), await search('zebra')])).not.toContain('My zebra')
    await good(showMyNotes({ id, show: false }))
    as(guest.client)
    expect((await getEpisode(episode))!.shown).toEqual([])
  })

  test('has notes that Claude never reads with the owner’s token', async () => {
    await letIn(owner, series.id, guest)
    as(guest.client)
    await write(randomUUID(), 'My zebra')
    expect(JSON.stringify(await episodeContext(owner.id, episode, 1))).not.toContain('My zebra')
    expect(JSON.stringify(await listEpisodes(owner.id, series.slug, 1))).toContain('\\"notes\\":2')
  })

  test('finds words only in the shared series', async () => {
    await letIn(owner, series.id, guest)
    as(guest.client)
    expect((await search('giraffes')).transcripts.map(({ episodeId }) => episodeId)).toEqual([episode])
    expect((await search('salary')).episodes).toEqual([])
    expect((await search('tools')).episodes).toHaveLength(1)
  })

  test('can’t make a series, upload, attach a file of the owner, see the storage, or let Claude in', async () => {
    await letIn(owner, series.id, guest)
    as(guest.client)
    const asked = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ kind: 'image', contentType: 'image/webp', bytes: 10 }),
    })
    expect((await ticket(asked)).status).toBe(403)
    expect(must(await admin.from('storage_deletions').select('id').eq('owner_id', guest.id))).toEqual([])
    expect((await room()).status).toBe(403)
    expect(await storageReport()).toBeNull()
    expect(await makeToken('Mine')).toMatchObject({ ok: false })
    // The id of a file stands in its address, so they know it. One that waits to be claimed is no better.
    const [part] = must(await guest.client.from('episode_parts').select('storage_id').eq('episode_id', episode))
    for (const frame_storage_id of [part!.storage_id, await pendingUpload(owner.id)]) {
      const { error } = await guest.client
        .from('notes')
        .insert({ episode_id: episode, at_seconds: 1, body_md: 'Mine', frame_storage_id })
      expect(error?.code).toBe('23514')
    }
  })

  test('is out at once when removed, and finds their notes again when invited again', async () => {
    const { id } = await letIn(owner, series.id, guest)
    as(guest.client)
    const note = randomUUID()
    await write(note, 'My zebra')
    as(owner.client)
    await good(removeMember(id))
    expect(await membersOf(series.id)).toEqual([])

    as(guest.client)
    expect(await getEpisode(episode)).toBeNull()
    expect(await getSeries(series.slug)).toBeNull()
    expect(await listSeries()).toEqual([])
    // What makes a device throw its download away.
    expect(await (await get(onDevice)).json()).toEqual([])
    expect(await search('zebra')).toMatchObject({ notes: [] })
    expect(await search('')).toMatchObject({ notes: [] })
    expect((await write(note, 'Changed')).status).toBe(404)
    expect((await write(randomUUID(), 'New')).status).toBe(404)
    expect(must(await guest.client.from('notes').delete().eq('id', note).select())).toEqual([])
    // Not "saved": the note is still there, and would come back with a new invitation.
    const gone = { remove: { type: 'note', id: note, episodeId: episode } }
    const refused = await capture.POST(
      new Request('http://localhost/api/capture', { method: 'POST', body: JSON.stringify(gone) }),
    )
    expect(refused.status).toBe(404)
    // What tells a device to set aside what was written offline, instead of taking it for deleted elsewhere.
    expect(await (await get(capture.GET)).json()).toMatchObject({ items: [], missing: [episode, privateEpisode] })
    as(owner.client)
    // Their notes would go with the series, so its owner is told.
    expect(await wasShared(series.id)).toBe(true)
    as(guest.client)
    expect(must(await admin.from('notes').select('body_md').eq('owner_id', guest.id))).toEqual([
      { body_md: 'My zebra' },
    ])

    await letIn(owner, series.id, guest)
    expect((await getEpisode(episode))!.captured).toMatchObject([{ id: note, body: 'My zebra' }])
  })
})
