import { expect } from '@playwright/test'
import { dayIn } from '@/lib/progress/day'
import { mondayOf } from '@/lib/progress/week'
import { addDays } from '@/lib/review'
import { admin, createEpisode, createSeries, must } from '../db/helpers'
import { test } from './library-person'

test('the library shows this week beside the goal, and the goal is set in Settings', async ({ page, person }) => {
  const main = page.getByRole('main')
  // Nothing to watch, nothing to aim for.
  await expect(main.getByText('this week')).toHaveCount(0)
  const episode = await createEpisode(person, (await createSeries(person)).id)
  must(await admin.from('user_settings').upsert({ owner_id: person.id, timezone: 'Asia/Kolkata' }).select())
  const monday = mondayOf(dayIn('Asia/Kolkata', new Date()))
  const watched = (day: string, minutes: number) => ({
    owner_id: person.id,
    episode_id: episode,
    day,
    seconds_watched: minutes * 60 + 59,
  })
  must(
    await admin
      .from('watch_log')
      .insert([watched(monday, 52), watched(addDays(monday, -1), 500)])
      .select(),
  )
  await page.goto('/')
  await expect(main).toContainText('52 of 90 minutes this week')
  const bar = page.getByRole('progressbar', { name: 'Weekly goal' })
  await expect(bar).toHaveAttribute('aria-valuenow', '57')
  await expect(bar).toHaveAttribute('aria-valuetext', '52 of 90 minutes')

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click()
  const slider = page.getByRole('slider', { name: 'Weekly goal' })
  await expect(slider).toHaveValue('90')
  const saved = () =>
    expect.poll(
      async () =>
        must(await admin.from('user_settings').select('weekly_goal_minutes').eq('owner_id', person.id).single())
          .weekly_goal_minutes,
    )
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '105 minutes')
  await saved().toBe(105)
  await slider.press('Home')
  await saved().toBe(30)
  await expect(page.getByRole('region', { name: 'Weekly goal' })).toContainText('30 min')

  // Past the goal: a full bar, and the number goes on.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click()
  await expect(main).toContainText('52 of 30 minutes this week')
  await expect(bar).toHaveAttribute('aria-valuenow', '100')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await page.goto('/settings')
  await expect(slider).toHaveValue('30')
  await slider.press('End')
  await saved().toBe(300)
})

test('a goal that couldn’t be saved goes back to what it was', async ({ page, person }) => {
  must(await admin.from('user_settings').upsert({ owner_id: person.id, timezone: 'Asia/Kolkata' }).select())
  await page.goto('/settings')
  const slider = page.getByRole('slider', { name: 'Weekly goal' })
  await expect(slider).toHaveValue('90')
  await page.route('/settings', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await slider.press('ArrowRight')
  await expect(page.getByRole('region', { name: 'Weekly goal' }).getByRole('alert')).toContainText('connection')
  await expect(slider).toHaveValue('90')
})
