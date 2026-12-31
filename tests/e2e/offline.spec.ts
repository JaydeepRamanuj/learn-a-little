import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'
import { button, isPlaying, noteBox, pictureAt, reaches, seconds, timeline } from './watching'

test.use({
  serviceWorkers: 'allow',
  launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
})

let folder: string
let start: string
let end: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'offline-'))
  // Together one episode of 9 seconds.
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 4, from: 5 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function series(person: Person, titles: string[]) {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const title of titles) ids.push(await addEpisode(person, made.id, title, [start, end], 'video'))
  return { ...made, ids }
}
const notesOf = async (person: Person) =>
  must(await admin.from('notes').select('id, at_seconds, body_md').eq('owner_id', person.id).order('at_seconds'))

async function download(page: Page, title: string) {
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Download' }).click()
  const dialog = page.getByRole('dialog', { name: `Download “${title}”?` })
  await expect(dialog.getByText('is free for this app')).toBeVisible()
  await dialog.getByRole('button', { name: 'Download' }).click()
  await expect(row(page, title).getByText('On this device', { exact: true })).toBeVisible()
}
const row = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title })
/** The service worker is there, and has everything it keeps. */
const ready = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready))
const cached = (page: Page) =>
  page.evaluate(async () => {
    const found: string[] = []
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys()) found.push(request.url)
    return found.map((url) => url.replace(location.origin, ''))
  })
const online = (context: BrowserContext, there: boolean) => context.setOffline(!there)

test('an episode downloaded at home plays on the train, and what is written there comes back once', async ({
  page,
  context,
  person,
}, info) => {
  const { slug, ids } = await series(person, ['Tools', 'Memory'])
  await page.goto(`/series/${slug}`)
  await ready(page)
  await download(page, 'Tools')

  await online(context, false)
  // As the installed app opens.
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Downloads' })).toBeVisible()
  await expect(page.getByText('Memory')).toBeHidden()
  await page.getByRole('link', { name: /Tools/ }).click()
  await isPlaying(page)
  await reaches(page, 0.5)

  // To the second file and back, and then through the join.
  await button(page, 'Pause').click()
  await timeline(page).focus()
  await page.keyboard.press('End')
  await expect.poll(() => seconds(page)).toBeGreaterThan(8.5)
  await pictureAt(page, 9)
  await page.keyboard.press('Home')
  await expect.poll(() => seconds(page)).toBeLessThan(0.5)
  await pictureAt(page, 0)
  await button(page, 'Play').click()
  await reaches(page, 5.5)
  await button(page, 'Pause').click()
  const stopped = await seconds(page)
  await pictureAt(page, stopped)

  await (await noteBox(page, info)).fill('On the train')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Kept on this device until you are online')).toBeVisible()
  await button(page, "Didn't get this").click()
  await page.getByRole('button', { name: 'Skip' }).click()

  // The reload lets what a closing page sends through, as browsers do in this mode, so it is asked before.
  expect(await notesOf(person)).toEqual([])
  // Without a connection it is all still there, also after a restart.
  await page.reload()
  await button(page, 'Pause').click()
  await expect(page.getByText('On the train')).toBeVisible()
  await expect.poll(() => seconds(page)).toBeGreaterThan(stopped - 1)

  await online(context, true)
  await expect.poll(async () => (await notesOf(person)).map((note) => note.body_md)).toEqual(['On the train'])
  // The place is sent after the notes, and the next page opens where the server says.
  await expect
    .poll(async () => {
      const [place] = must(await admin.from('progress').select('position_seconds').eq('episode_id', ids[0]!))
      return place?.position_seconds ?? 0
    })
    .toBeGreaterThan(stopped - 1)
  await page.goto(`/watch/${ids[0]}`)
  await button(page, 'Pause').click()
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).getByText('On the train')).toBeVisible()
  await expect.poll(() => seconds(page)).toBeGreaterThan(stopped - 1)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Still unclear' })).toBeVisible()
  expect(await notesOf(person)).toHaveLength(1)
  expect(must(await admin.from('marks').select('id').eq('owner_id', person.id))).toHaveLength(1)
  expect(
    must(await admin.from('progress').select('position_seconds').eq('episode_id', ids[0]!))[0]!.position_seconds,
  ).toBeGreaterThan(stopped - 1)
})

test('when the first try fails, it is tried again by itself', async ({ page, person }) => {
  const { slug, ids } = await series(person, ['Tools'])
  const key = `learn-a-little:unsaved:${person.id}:${ids[0]}:${crypto.randomUUID()}`
  const id = key.split(':')[4]
  const wanted = { type: 'note', id, episodeId: ids[0], kind: 'note', at: 3, body: 'On the train', frame: null }
  let tries = 0
  await page.route('**/api/capture?**', (route) => (tries++ ? route.continue() : route.abort()))
  await page.evaluate(
    ([name, value]) => localStorage.setItem(name!, value!),
    [key, JSON.stringify({ type: 'note', id, base: null, wanted })],
  )
  // Any page sends it, not only the one of its episode.
  await page.goto('/settings')
  await expect.poll(async () => (await notesOf(person)).map((note) => note.body_md)).toEqual(['On the train'])
  expect(tries).toBeGreaterThan(1)
  await page.goto(`/series/${slug}`)
  await page.getByRole('tab', { name: 'Notes' }).click()
  await expect(page.getByText('On the train')).toBeVisible()
})

test('the browser keeps the app itself, and no page, answer or signed address', async ({ page, person }) => {
  const { slug, ids } = await series(person, ['Tools'])
  await page.goto(`/series/${slug}`)
  await ready(page)
  // From now on every request passes the service worker.
  await page.reload()
  await download(page, 'Tools')
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await page.goto('/settings')
  await expect(page.getByText('1 downloaded to this device')).toBeVisible()
  const kept = await cached(page)
  expect(kept.some((path) => path.startsWith('/offline'))).toBe(true)
  expect(kept.filter((path) => !path.startsWith('/_next/static/') && !path.startsWith('/offline'))).toEqual([])
  // The page that is kept says nothing about anyone.
  const shell = await page.evaluate(async () => (await fetch('/offline')).text())
  for (const word of ['Tools', 'Agents', person.id, person.email]) expect(shell).not.toContain(word)
  // Nor does the copy hold the way to the file.
  const records = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open('learn-a-little')
        open.onsuccess = () => {
          const all = open.result.transaction('episodes').objectStore('episodes').getAll()
          all.onsuccess = () => resolve(JSON.stringify(all.result))
        }
      }),
  )
  expect(records).toContain('Tools')
  expect(records).not.toContain('signature')
})

test('a download that the browser threw away says so, and can be had again', async ({ page, person }) => {
  const { slug } = await series(person, ['Tools'])
  await page.goto(`/series/${slug}`)
  await download(page, 'Tools')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('learn-a-little')
        open.onsuccess = () => {
          const work = open.result.transaction(['episodes', 'files'], 'readwrite')
          work.objectStore('episodes').clear()
          work.objectStore('files').clear()
          work.oncomplete = () => resolve()
        }
      }),
  )
  await page.reload()
  await expect(row(page, 'Tools').getByText('Removed by the browser')).toBeVisible()
  await page.goto('/offline')
  await expect(page.getByText('Removed by the browser')).toBeVisible()
  await page.getByRole('button', { name: 'Download Tools again' }).click()
  await page.getByRole('link', { name: /Tools/ }).click()
  await isPlaying(page)
})

test('signing out warns, and then leaves nothing behind', async ({ page, context, person }, info) => {
  const { slug } = await series(person, ['Tools'])
  await page.goto(`/series/${slug}`)
  await ready(page)
  await download(page, 'Tools')
  // Written on the train, and the server can't take it yet.
  await context.route('**/api/capture**', (route) => route.abort())
  await page.goto('/offline')
  await page.getByRole('link', { name: /Tools/ }).click()
  await (await noteBox(page, info)).fill('Secret thought')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.goto('/')
  const account = page.getByRole('button', { name: 'Your account' })
  const signOut = async () => {
    await account.click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
  }
  await signOut()
  const dialog = page.getByRole('alertdialog', { name: 'Sign out on this device?' })
  await expect(dialog).toContainText('The downloaded episode is removed from it.')
  await expect(dialog).toContainText('One thing you wrote or watched here isn’t saved yet')
  await expect(dialog).not.toContainText('Someone else')
  await dialog.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(dialog).toBeHidden()
  await expect(account).toBeFocused()

  // Someone whose session ran out here before. Their words would go too.
  await page.evaluate(() => localStorage.setItem('learn-a-little:draft:someone:one', '{"text":"Half a thought"}'))
  await signOut()
  await expect(dialog).toContainText('Someone else who used this device')
  await dialog.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/login')
  const left = await page.evaluate(async () => {
    const records = await new Promise<number>((resolve) => {
      const open = indexedDB.open('learn-a-little')
      open.onsuccess = () => {
        const work = open.result.transaction(['episodes', 'files'])
        const counts = ['episodes', 'files'].map((name) => work.objectStore(name).count())
        work.oncomplete = () => resolve(counts.reduce((sum, { result }) => sum + result, 0))
      }
    })
    const ours = (storage: Storage) => Object.keys(storage).filter((key) => key.startsWith('learn-a-little'))
    return { records, keys: [...ours(localStorage), ...ours(sessionStorage)] }
  })
  expect(left).toEqual({ records: 0, keys: [] })
  await page.goto('/offline')
  await expect(page.getByText('Nothing is on this device')).toBeVisible()
})

test('a note for an episode that was deleted meanwhile is set aside, to copy or throw away', async ({
  page,
  context,
  person,
}, info) => {
  const { slug, ids } = await series(person, ['Tools'])
  await page.goto(`/series/${slug}`)
  await ready(page)
  await download(page, 'Tools')
  await online(context, false)
  await page.goto('/')
  await page.getByRole('link', { name: /Tools/ }).click()
  await (await noteBox(page, info)).fill('Worth keeping')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Kept on this device')).toBeVisible()
  await page.getByRole('button', { name: 'Downloads' }).click()
  must(await admin.from('episodes').delete().eq('id', ids[0]!).select())

  await online(context, true)
  // It says so again when the page that found out is left at once.
  await expect(page.getByText('Something you wrote couldn’t be saved')).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  const aside = page.getByRole('region', { name: 'Couldn’t be saved' })
  await expect(aside).toContainText('Worth keeping')
  // The copy went with the episode.
  await expect(page.getByText('None on this device')).toBeVisible()
  await page.reload()
  await expect(aside).toContainText('Worth keeping')
  await aside.getByRole('button', { name: 'Throw away' }).click()
  await expect(aside).toBeHidden()
})

test('a new version of the app takes the place of the old one', async ({ page, baseURL }) => {
  // Stands in front of the app, and can make its files look like another build.
  let build = 1
  const server: Server = createServer(async (request, response) => {
    const answer = await fetch(baseURL + request.url!, { redirect: 'manual' })
    const type = answer.headers.get('content-type') ?? ''
    let body = Buffer.from(await answer.arrayBuffer())
    if (request.url!.startsWith('/offline')) body = Buffer.from(`${body.toString()}<!--build ${build}-->`)
    if (request.url === '/serwist/sw.js') {
      const other = body.toString().replace(/revision:"[^"]+"(?=,url:"\/offline")/, `revision:"build ${build}"`)
      expect(other).toContain(`build ${build}`)
      body = Buffer.from(other)
    }
    response.writeHead(answer.status, { 'content-type': type, 'service-worker-allowed': '/' }).end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  try {
    // Not signed in: whoever opens this page has been, on this device.
    await page.addInitScript(() => localStorage.setItem('learn-a-little:person', 'someone'))
    await page.goto(`${address}/offline`)
    await ready(page)
    const shown = () => page.evaluate(async () => /build \d/.exec(await (await fetch('/offline')).text())![0])
    await page.reload()
    expect(await shown()).toBe('build 1')
    build = 2
    await page.reload()
    // The browser itself waits about 2 seconds after a page before it looks for a new version, and up to 3 when it was
    // still busy with the page before. On a loaded machine the usual 5 seconds are too close to that.
    await expect.poll(shown, { timeout: 15_000 }).toBe('build 2')
    // And nothing is left of the old one.
    await expect
      .poll(async () => (await cached(page)).filter((url) => url.startsWith('/offline')))
      .toEqual([expect.stringContaining('build+2')])
  } finally {
    server.close()
  }
})
