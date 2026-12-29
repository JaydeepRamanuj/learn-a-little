import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'

test('a browser can install the app, before anyone signs in', async ({ baseURL }) => {
  // The small browser of the other tests can't install anything, and says that all is well whatever the manifest is.
  const folder = mkdtempSync(join(tmpdir(), 'install-'))
  const browser = await chromium.launchPersistentContext(folder, { channel: 'chromium', baseURL })
  try {
    const page = await browser.newPage()
    const devtools = await browser.newCDPSession(page)
    const problems = async () => {
      await page.goto('/login')
      const { errors } = await devtools.send('Page.getAppManifest')
      const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors')
      return [...errors, ...installabilityErrors.map((error) => error.errorId)]
    }
    expect(await problems()).toEqual([])
    // It would notice.
    await page.route('**/manifest.webmanifest', (route) =>
      route.fulfill({ json: { name: 'No icons', start_url: '/' } }),
    )
    expect(await problems()).toContain('no-acceptable-icon')
  } finally {
    await browser.close()
    rmSync(folder, { recursive: true, force: true })
  }
})

test('its icons are there for a phone that isn’t signed in, in the sizes they claim', async ({ page, request }) => {
  await page.goto('/login')
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as {
    icons: { src: string; sizes: string; purpose: string }[]
  }
  expect(manifest.icons.map((icon) => icon.purpose)).toContain('maskable')
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  for (const [src, size] of [...manifest.icons.map((icon) => [icon.src, icon.sizes]), [apple!, '180x180']] as const) {
    // As a phone asks for them: without being signed in, and a sign-in page instead of a picture is no good.
    const response = await request.get(src!, { maxRedirects: 0 })
    expect(response.status(), src).toBe(200)
    expect(response.headers()['content-type']).toBe('image/png')
    const picture = await response.body()
    // Where a PNG keeps its width and height.
    expect(`${picture.readUInt32BE(16)}x${picture.readUInt32BE(20)}`, src).toBe(size)
  }
})

test('the daily job answers only to its secret, and doesn’t send anyone to sign in', async ({ request }) => {
  for (const authorization of ['', 'Bearer wrong', 'Bearer undefined'])
    expect((await request.get('/api/cron/daily', { headers: { authorization }, maxRedirects: 0 })).status()).toBe(401)
  expect((await request.get('/api/storage-usage', { maxRedirects: 0 })).status()).toBe(401)
})
