import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { afterAll, expect, test } from 'vitest'
import { admin, must, removePerson, signedOut } from './helpers'

const email = `new-owner-${randomUUID()}@example.com`
let id: string | undefined
afterAll(async () => {
  if (id) await removePerson({ id, email, client: signedOut() })
})

/** Runs the real command, with the password coming from a pipe instead of the keyboard. */
const run = (address: string, password: string) =>
  spawnSync('pnpm', ['--silent', 'owner:create', address], { input: `${password}\n`, encoding: 'utf8' })

test('pnpm owner:create makes an account that can sign in and is the owner', async () => {
  const password = randomUUID()
  const first = run(email, password)
  expect(first.stderr).toBe('')
  expect(first.status).toBe(0)
  expect(first.stdout).not.toContain(password)
  const signIn = await signedOut().auth.signInWithPassword({ email, password })
  id = signIn.data.user?.id
  expect(id).toBeDefined()
  expect(must(await admin.from('user_settings').select().eq('owner_id', id!).single()).is_owner).toBe(true)

  // Running it again must not change the password of an account in use.
  const again = run(email, 'a-different-password')
  expect(again.status).toBe(0)
  expect(again.stdout).toMatch(/already/)
  expect((await signedOut().auth.signInWithPassword({ email, password })).error).toBeNull()
})

test('a missing address or a short password is explained', () => {
  expect(run('not-an-address', 'long-enough-password')).toMatchObject({
    status: 1,
    stderr: expect.stringMatching(/email/i),
  })
  expect(run(`x-${email}`, 'short')).toMatchObject({ status: 1, stderr: expect.stringMatching(/10 characters/) })
})
