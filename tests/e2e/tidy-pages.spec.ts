import { expect } from '@playwright/test'
import { createEpisode, createSeries } from '../db/helpers'
import { test } from './library-person'

const ACTIONS = ['Add episodes', 'Share', 'Export notes', 'Edit', 'Delete']

test('a phone keeps Resume and puts the other actions of a series in one menu; a laptop keeps the buttons', async ({
  page,
  person,
}, info) => {
  const series = await createSeries(person, 'Tidy')
  await createEpisode(person, series.id, [60], 'One')
  await page.goto(`/series/${series.slug}`)
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Play episode 1' })).toBeVisible()
  const menu = page.getByRole('button', { name: 'More for this series' })
  if (info.project.name === 'phone') {
    for (const name of ACTIONS) await expect(main.getByRole('button', { name, exact: true })).toBeHidden()
    await expect(main.getByRole('link', { name: 'Export notes' })).toBeHidden()
    await menu.click()
    await expect(page.getByRole('menuitem')).toHaveText(ACTIONS)
    await page.getByRole('menuitem', { name: 'Share' }).click()
    await expect(page.getByRole('dialog', { name: 'Share this series' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await menu.click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep it' }).click()
    // The focus goes back to where it came from.
    await expect(menu).toBeFocused()
  } else {
    await expect(menu).toBeHidden()
    for (const name of ['Share', 'Edit', 'Delete', 'Add episodes'])
      await expect(main.getByRole('button', { name, exact: true }).first()).toBeVisible()
    await expect(main.getByRole('link', { name: 'Export notes' })).toBeVisible()
    // The focus goes back to the button that opened it.
    const remove = main.getByRole('button', { name: 'Delete', exact: true })
    await remove.click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep it' }).click()
    await expect(remove).toBeFocused()
    const share = main.getByRole('button', { name: 'Share', exact: true })
    await share.click()
    await page.keyboard.press('Escape')
    await expect(share).toBeFocused()
  }
})

test('episode rows line up at the top, also with a long title, and the tabs show no scrollbar', async ({
  page,
  person,
}) => {
  const series = await createSeries(person, 'Rows')
  await createEpisode(person, series.id, [60], 'Short')
  await createEpisode(
    person,
    series.id,
    [600],
    'A very long title that goes on and on about what the episode is about, and wraps over several lines',
  )
  await page.goto(`/series/${series.slug}`)
  for (const row of await page.getByRole('main').locator('ol > li').all()) {
    const tops = await Promise.all(
      [
        row.locator('a[aria-hidden="true"]').first(),
        row.getByRole('link').first(),
        row.getByRole('button', { name: /^More for / }),
      ].map(async (part) => (await part.boundingBox())!.y),
    )
    const [picture, title, menu] = tops as [number, number, number]
    // The title's text sits at the top of its link, whose box has room around it for a finger.
    expect(Math.abs(title - picture)).toBeLessThanOrEqual(2)
    expect(Math.abs(menu - picture)).toBeLessThanOrEqual(2)
  }
  const tabs = page.getByRole('tablist')
  const scroller = await tabs.evaluate((list) => {
    // Whichever box scrolls them: the list or one around it.
    for (let box: HTMLElement | null = list as HTMLElement; box; box = box.parentElement) {
      const style = getComputedStyle(box)
      const borders = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
      if (/(auto|scroll)/.test(style.overflowX))
        return { bar: box.offsetHeight - box.clientHeight - borders, width: style.scrollbarWidth }
    }
    return { bar: 0, width: 'none' }
  })
  // Also where the tabs don't fill the width today, and where a phone shows its bar only while scrolling.
  expect(scroller).toEqual({ bar: 0, width: 'none' })
})
