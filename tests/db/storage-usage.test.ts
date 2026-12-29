import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { GET } from '@/app/api/storage-usage/route'
import { storage, type StorageUsage } from '@/lib/storage'
import { storageReport, storageRoom } from '@/server/storage-usage'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
const as = (client: Client) => void (request.client = client)

const NOW = new Date('2026-12-26T12:00:00Z')
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)
const usage = (creditsUsed: number): StorageUsage => ({
  creditsUsed,
  creditsLimit: 25,
  storageCredits: 6.2,
  bandwidthCredits: 4.1,
  storageBytes: 6_200_000_000,
  bandwidthBytes: 4_100_000_000,
})

let owner: Person
let second: Person
const provider = vi.spyOn(storage, 'usage')

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('storage_usage').delete().in('owner_id', [owner.id, second.id]).select())
  provider.mockReset().mockResolvedValue(usage(10.3))
  // Failures are written to the log on purpose.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

describe('the storage report', () => {
  test('is asked for once, and then kept for six hours', async () => {
    expect(await storageReport(NOW)).toEqual({ usage: usage(10.3), fetchedAt: NOW, old: false })
    provider.mockResolvedValue(usage(11))
    expect(await storageReport(later(5.99))).toEqual({ usage: usage(10.3), fetchedAt: NOW, old: false })
    expect(provider).toHaveBeenCalledTimes(1)
    expect(await storageReport(later(6))).toEqual({ usage: usage(11), fetchedAt: later(6), old: false })
    expect(provider).toHaveBeenCalledTimes(2)
  })

  test('is the last one, with its time, while the provider is away', async () => {
    await storageReport(NOW)
    provider.mockRejectedValue(new Error('away'))
    expect(await storageReport(later(9))).toEqual({ usage: usage(10.3), fetchedAt: NOW, old: true })
    provider.mockResolvedValue(usage(12))
    expect(await storageReport(later(9.1))).toMatchObject({ usage: usage(12), old: false })
  })

  test('is the last one when the provider takes too long', async () => {
    await storageReport(NOW)
    provider.mockReturnValue(new Promise(() => {}))
    expect(await storageReport(later(7), 20)).toEqual({ usage: usage(10.3), fetchedAt: NOW, old: true })
  })

  test('is missing, and not a failure, when there never was one', async () => {
    provider.mockRejectedValue(new Error('away'))
    expect(await storageReport(NOW)).toBeNull()
    expect(await storageRoom(NOW)).toBeNull()
  })

  test('is asked for again when what was kept can’t be read, or claims to be from the future', async () => {
    must(
      await admin
        .from('storage_usage')
        .insert({ owner_id: owner.id, payload: { old: 1 }, fetched_at: NOW.toISOString() })
        .select(),
    )
    expect(await storageReport(NOW)).toMatchObject({ usage: usage(10.3) })
    must(
      await admin
        .from('storage_usage')
        .update({ fetched_at: later(100).toISOString() })
        .eq('owner_id', owner.id)
        .select(),
    )
    provider.mockResolvedValue(usage(13))
    expect(await storageReport(NOW)).toMatchObject({ usage: usage(13), fetchedAt: NOW })
  })

  test('is shown even when it can’t be kept', async () => {
    const client = owner.client
    const from = client.from.bind(client)
    const spy = vi.spyOn(client, 'from').mockImplementation(((name: 'storage_usage') => {
      const table = from(name)
      table.upsert = (() => Promise.resolve({ error: new Error('no') })) as never
      return table
    }) as never)
    expect(await storageReport(NOW)).toMatchObject({ usage: usage(10.3) })
    spy.mockRestore()
  })

  test('isn’t for a visitor, who doesn’t reach the provider either', async () => {
    as(signedOut())
    expect(await storageReport(NOW)).toBeNull()
    expect((await GET()).status).toBe(401)
    expect(provider).not.toHaveBeenCalled()
  })
})

describe('the room left for uploads', () => {
  test('counts what the report may not know yet: files added since the day before it', async () => {
    const series = await createSeries(owner)
    const [before, during] = [
      await createEpisode(owner, series.id, [60]),
      await createEpisode(owner, series.id, [60, 60]),
    ]
    const other = await createSeries(second)
    await createEpisode(second, other.id, [60])
    const setTime = async (id: string, moment: Date) =>
      must(await admin.from('episode_parts').update({ created_at: moment.toISOString() }).eq('episode_id', id).select())
    await setTime(before, later(-25))
    await setTime(during, later(-23))
    // Each part made by the test helper is 1000 bytes.
    expect(await storageRoom(NOW)).toEqual({ usage: usage(10.3), recentBytes: 2000 })
  })

  test('is given to the page that asks', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ usage: usage(10.3), recentBytes: expect.any(Number) })
    must(await admin.from('storage_usage').delete().eq('owner_id', owner.id).select())
    provider.mockRejectedValue(new Error('away'))
    expect(await (await GET()).json()).toBeNull()
  })
})
