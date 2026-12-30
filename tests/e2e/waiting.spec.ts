import { expect, type Page, type Route } from '@playwright/test'
import { createPerson, createSeries, removePerson } from '../db/helpers'
import { seriesAction, test } from './library-person'

/** Holds the page's next server action until `let go` is called, and counts how many were sent. */
async function holdActions(page: Page, path: string) {
  const held: Route[] = []
  await page.route(path, async (route) => {
    if (route.request().method() === 'POST' && route.request().headers()['next-action']) held.push(route)
    else await route.fallback()
  })
  return {
    count: () => held.length,
    letGo: async () => {
      await page.unroute(path)
      for (const route of held.splice(0)) await route.fallback()
    },
  }
}

test.describe('signed out', () => {
  test('signing in on a slow server shows a spinner on the button, which keeps its words, and a second press does nothing', async ({
    page,
  }) => {
    const person = await createPerson('slow')
    try {
      await page.goto('/login')
      await page.getByLabel('Email').fill(person.email)
      await page.getByLabel('Password').fill(person.password)
      const server = await holdActions(page, '**/login')
      const button = page.getByRole('button', { name: 'Sign in', exact: true })
      await button.click()
      await expect(button).toHaveAttribute('aria-busy', 'true')
      await expect(button.locator('[data-slot=spinner]')).toBeVisible()
      await expect(button).toHaveText('Sign in')
      await button.click({ force: true })
      await page.keyboard.press('Enter')
      expect(server.count()).toBe(1)
      await server.letGo()
      await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    } finally {
      await removePerson(person)
    }
  })
})

test('saving a series on a slow server shows the spinner, and the second press sends nothing', async ({
  page,
  person,
}) => {
  const series = await createSeries(person, 'Slow')
  await page.goto(`/series/${series.slug}`)
  await seriesAction(page, 'Edit')
  await page.getByLabel('Title').fill('Slower')
  const server = await holdActions(page, `**/series/${series.slug}`)
  const save = page.getByRole('dialog').getByRole('button', { name: 'Save' })
  await save.click()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save).toBeFocused()
  await save.click({ force: true })
  expect(server.count()).toBe(1)
  await server.letGo()
  await expect(page.getByRole('heading', { level: 1, name: 'Slower' })).toBeVisible()
})
