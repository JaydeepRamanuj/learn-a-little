import { expect, type Page } from '@playwright/test'
import { admin, must, type Person } from '../db/helpers'
import { test } from './library-person'

const stored = async (person: Person) =>
  must(await admin.from('user_settings').select('display_name, avatar').eq('owner_id', person.id).single())

/** A picture of this size, drawn by the browser itself. */
const picture = async (page: Page, width: number, height: number) =>
  Buffer.from(
    await page.evaluate(
      ([width, height]) => {
        const canvas = document.createElement('canvas')
        canvas.width = width!
        canvas.height = height!
        const paint = canvas.getContext('2d')!
        // Noise, which packs badly, so that the size has to be brought down.
        const dots = paint.createImageData(width!, height!)
        for (let at = 0; at < dots.data.length; at++) dots.data[at] = at % 4 === 3 ? 255 : (at * 7919) % 256
        paint.putImageData(dots, 0, 0)
        return canvas.toDataURL('image/png').split(',')[1]!
      },
      [width, height],
    ),
    'base64',
  )

/** Once the page is there, and not a first copy of it that React is about to put in its place. */
const openSettings = async (page: Page) => {
  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toHaveCount(1)
  await expect(page.getByLabel('Photo file')).toHaveCount(1)
}

const choose = (page: Page, name: string, buffer: Buffer) =>
  page.getByLabel('Photo file').setInputFiles({ name, mimeType: 'image/png', buffer })

test('a photo and a name show in the top bar', async ({ page, person }) => {
  await openSettings(page)
  const profile = page.getByRole('region', { name: 'Your profile' })
  await profile.getByRole('textbox', { name: 'Name' }).fill('Demo User')
  await profile.getByRole('textbox', { name: 'Name' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Your account' })).toContainText('DU')

  await choose(page, 'me.png', await picture(page, 3000, 2000))
  await expect(page.getByRole('button', { name: 'Your account' }).locator('img')).toBeVisible()
  const { avatar, display_name } = await stored(person)
  expect(display_name).toBe('Demo User')
  expect(avatar!.length).toBeLessThanOrEqual(60_000)
  const size = await page.evaluate(async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    return [image.width, image.height]
  }, avatar!)
  expect(size).toEqual([256, 256])

  await profile.getByRole('button', { name: 'Remove photo' }).click()
  await expect(page.getByRole('button', { name: 'Your account' })).toContainText('DU')
  expect((await stored(person)).avatar).toBeNull()
})

test('a file that isn’t a picture is refused, and the photo stays', async ({ page, person }) => {
  await openSettings(page)
  await choose(page, 'me.png', await picture(page, 40, 40))
  await expect(page.getByRole('button', { name: 'Your account' }).locator('img')).toBeVisible()
  const before = (await stored(person)).avatar
  await choose(page, 'notes.png', Buffer.from('These are not the dots of a picture'))
  await expect(page.getByRole('region', { name: 'Your profile' }).getByRole('alert')).toContainText(
    'This picture can’t be used',
  )
  expect((await stored(person)).avatar).toBe(before)
})
