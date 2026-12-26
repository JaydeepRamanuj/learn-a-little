// pnpm owner:create <email>
// Creates the owner's account and marks it as the owner. Safe to run again: it never changes an existing password.
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'

const MIN_PASSWORD = 10

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Reads the password without showing it. Twice at a keyboard, once from a pipe. */
async function readPassword(): Promise<string> {
  const interactive = process.stdin.isTTY
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  const reader = createInterface({ input: process.stdin, output: silent, terminal: interactive })
  reader.on('SIGINT', () => {
    process.stdout.write('\n')
    process.exit(130)
  })
  const ask = async (label: string) => {
    if (interactive) process.stdout.write(label)
    const answer = await reader.question('')
    if (interactive) process.stdout.write('\n')
    return answer
  }
  const password = await ask(`Password, at least ${MIN_PASSWORD} characters: `)
  const repeated = interactive ? await ask('The same password again: ') : password
  reader.close()
  if (password.length < MIN_PASSWORD) stop(`The password needs at least ${MIN_PASSWORD} characters.`)
  if (password !== repeated) stop('Those two passwords are different. Nothing was created.')
  return password
}

async function main() {
  const email = z.email().safeParse(process.argv[2])
  if (!email.success) stop('Give the email address of the owner: pnpm owner:create <email>')
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const supabase = createAdminClient()

  const findId = async () => {
    for (let page = 1; ; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
      if (error) stop(`Couldn't read the accounts: ${error.message}`)
      const found = data.users.find((user) => user.email?.toLowerCase() === email.data.toLowerCase())
      if (found || data.users.length < 200) return found?.id
    }
  }

  let id = await findId()
  const existed = id !== undefined
  if (!id) {
    const password = await readPassword()
    const { data, error } = await supabase.auth.admin.createUser({ email: email.data, password, email_confirm: true })
    if (error) stop(`The account wasn't created: ${error.message}`)
    id = data.user.id
  }
  const { error } = await supabase.from('user_settings').upsert({ owner_id: id, is_owner: true })
  if (error) stop(`The account exists, but wasn't marked as the owner: ${error.message}. Run this again.`)
  console.log(
    existed
      ? 'This account already exists. It is the owner now; its password was not changed.'
      : 'Done. You can sign in with this email and password.',
  )
}

main().catch((error: unknown) => stop(error instanceof Error ? error.message : String(error)))
