import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { expect, type Page } from '@playwright/test'
import { newToken } from '@/lib/mcp/token'
import { admin, createEpisode, createSeries, must, type Person } from '../db/helpers'
import { test } from './library-person'
import { smallest } from './sizes'

const openSettings = async (page: Page) => {
  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  return page.getByRole('region', { name: 'Claude' })
}
/** A token that was made earlier. */
const givenToken = async (person: Person, name: string, lastUsed?: Date) => {
  const { token, row } = newToken()
  must(
    await admin
      .from('mcp_tokens')
      .insert({ owner_id: person.id, name, ...row, last_used_at: lastUsed?.toISOString() })
      .select(),
  )
  return token
}
/** Goes over the network, as Claude does. */
async function connect(address: string, token: string) {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(address), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  )
  return client
}

test('a token lets Claude read an episode and leave a quiz, until it is revoked', async ({ page, person }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  const series = await createSeries(person, 'Agents')
  const episode = await createEpisode(person, series.id, [600], 'Memory')
  const claude = await openSettings(page)
  await expect(claude).toContainText('It can’t change your videos or notes')
  await expect(claude.getByText('claude mcp add')).toBeHidden()

  // With the keyboard alone.
  await claude.getByRole('textbox', { name: 'Name of the token' }).fill('My laptop')
  await claude.getByRole('textbox', { name: 'Name of the token' }).press('Enter')
  const shown = claude.getByText(/^lal_[\w-]{43}$/)
  await expect(shown).toBeVisible()
  await expect(claude).toContainText('It won’t be shown again')
  const token = (await shown.textContent())!
  const row = claude.getByRole('listitem').filter({ hasText: 'My laptop' })
  await expect(row).toContainText(token.slice(-4))
  await expect(row).toContainText('Never used')

  const address = (await claude.getByText(/^http\S+\/api\/mcp$/).textContent())!
  expect(address).toBe(new URL('/api/mcp', page.url()).href)
  await expect(claude.getByText(/^claude mcp add/)).toHaveText(
    `claude mcp add --transport http learn-a-little ${address} --header "Authorization: Bearer ${token}"`,
  )
  await expect(claude.getByText(/^Write a quiz for/)).toHaveText(
    'Write a quiz for “Memory” from “Agents” in Learn-a-little.',
  )

  const client = await connect(address, token)
  const text = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args })
    return (result.content as { text: string }[])[0]!.text
  }
  expect(await text('list_episodes', {})).toContain(episode)
  expect(await text('get_episode_context', { episode_id: episode })).toContain('# Memory')
  const question = { kind: 'short', prompt: 'Why?', answer: 'Because.', explanation: 'So.', at_seconds: 12 }
  expect(await text('save_quiz', { episode_id: episode, questions: [question] })).toContain('Saved.')
  await client.close()
  expect(must(await person.client.from('questions').select('prompt').eq('episode_id', episode))).toEqual([
    { prompt: 'Why?' },
  ])

  // Shown once: not in the page any more, nor in what the server sends.
  await page.reload()
  await expect(row).toContainText('Last used today')
  expect(await page.content()).not.toContain(token)
  await expect(claude.getByText(/^claude mcp add/)).toContainText('Bearer YOUR_TOKEN')

  await row.getByRole('button', { name: 'Revoke My laptop' }).click()
  const sure = page.getByRole('alertdialog', { name: 'Revoke “My laptop”?' })
  await sure.press('Escape')
  await expect(sure).toBeHidden()
  await expect(row.getByRole('button', { name: 'Revoke My laptop' })).toBeFocused()
  await row.getByRole('button', { name: 'Revoke My laptop' }).press('Enter')
  await sure.getByRole('button', { name: 'Revoke' }).click()
  await expect(sure).toBeHidden()
  await expect(row).toBeHidden()
  await expect(claude.getByRole('textbox', { name: 'Name of the token' })).toBeFocused()
  const response = await fetch(address, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' })
  expect(response.status).toBe(401)
  await expect(connect(address, token)).rejects.toThrow()
  expect(problems).toEqual([])
})

test('several tokens and a long name fit the screen, and a failure is explained', async ({ page, person }) => {
  const long = 'लैपटॉप जो घर पर रहता है और कभी बाहर नहीं जाता '.repeat(2).trim()
  await givenToken(person, long, new Date(Date.now() - 3 * 86_400_000))
  await givenToken(person, 'x'.repeat(100))
  const claude = await openSettings(page)
  await expect(claude.getByRole('listitem').filter({ hasText: long })).toContainText('Last used 3 days ago')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const sizes = await claude
    .locator('button:visible, input:visible')
    .evaluateAll((all) =>
      all.map((one) => Math.min((one as HTMLElement).offsetWidth, (one as HTMLElement).offsetHeight)),
    )
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(smallest(test.info().project.name))

  await page.route('**/settings', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()))
  await claude.getByRole('textbox', { name: 'Name of the token' }).fill('Phone')
  await claude.getByRole('button', { name: 'Make a token' }).click()
  await expect(claude.getByRole('alert')).toContainText("Couldn't reach Learn-a-little")
  await expect(claude.getByRole('textbox', { name: 'Name of the token' })).toHaveValue('Phone')
  expect(must(await admin.from('mcp_tokens').select('id').eq('owner_id', person.id))).toHaveLength(2)
})
