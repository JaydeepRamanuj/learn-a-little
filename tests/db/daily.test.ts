import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { storage } from '@/lib/storage'
import * as uploads from '@/server/uploads'
import { admin, createPerson, must, pendingUpload, removePerson, type Person } from './helpers'

const SECRET = vi.hoisted(() => (process.env.CRON_SECRET = 'a-secret-for-the-daily-job'))
const { GET } = await import('@/app/api/cron/daily/route')

const ask = (authorization?: string) =>
  GET(new Request('http://localhost/api/cron/daily', { headers: authorization ? { authorization } : {} }))
const run = () => ask(`Bearer ${SECRET}`)

let person: Person
const everyone = uploads.processDueDeletions
// The job works for everyone. Here only for this person, because other tests are waiting for files of their own.
const deletions = vi.spyOn(uploads, 'processDueDeletions')

beforeAll(async () => {
  person = await createPerson('daily')
})
beforeEach(() => {
  deletions.mockReset().mockImplementation(() => everyone(person.id))
  vi.spyOn(console, 'error')
    .mockReset()
    .mockImplementation(() => {})
})
afterAll(() => removePerson(person))

const waiting = async () => must(await admin.from('storage_deletions').select().eq('owner_id', person.id))

test('nobody without the secret can start it', async () => {
  await pendingUpload(person.id, new Date(0))
  for (const wrong of [
    undefined,
    SECRET,
    'Bearer ',
    'Bearer wrong',
    `Bearer ${SECRET}x`,
    `Bearer ${SECRET.slice(1)}`,
    `Basic ${SECRET}`,
  ]) {
    const response = await ask(wrong)
    expect(response.status, wrong).toBe(401)
    expect(await response.text()).toBe('')
  }
  expect(deletions).not.toHaveBeenCalled()
  expect(await waiting()).toHaveLength(1)
})

test('it deletes what is due for everyone, keeps the database awake, and says how much', async () => {
  const response = await run()
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    ok: true,
    awake: { series: expect.any(Number), episodes: expect.any(Number), progress: expect.any(Number) },
    deletions: { deleted: 1, failed: 0 },
  })
  // No person given: everyone's.
  expect(deletions).toHaveBeenCalledExactlyOnceWith()
  expect(await waiting()).toEqual([])
})

test('a file that couldn’t be deleted is tried again the next day', async () => {
  await pendingUpload(person.id, new Date(0))
  const remove = vi.spyOn(storage, 'remove').mockRejectedValueOnce(new Error('The provider is away'))
  expect(await (await run()).json()).toMatchObject({ deletions: { deleted: 0, failed: 1 } })
  expect(await waiting()).toMatchObject([{ attempts: 1, last_error: 'The provider is away' }])
  remove.mockRestore()
  expect(await (await run()).json()).toMatchObject({ deletions: { deleted: 1, failed: 0 } })
  expect(await waiting()).toEqual([])
})

test('one step that fails doesn’t stop the others, and shows in the log', async () => {
  deletions.mockRejectedValue(new Error('no table'))
  const response = await run()
  // Vercel marks the run as failed, which is the only place anyone would see it.
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({
    ok: false,
    awake: { series: expect.any(Number), episodes: expect.any(Number), progress: expect.any(Number) },
    deletions: 'failed',
  })
  expect(console.error).toHaveBeenCalledWith('Daily job, deletions:', 'no table')
})
