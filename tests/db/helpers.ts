import { randomBytes, randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import pg from 'pg'
import type { Database } from '@/lib/supabase/database.types'
import { hashOf } from '@/lib/token-hash'

export type Client = SupabaseClient<Database>
export interface Person {
  id: string
  email: string
  password: string
  client: Client
}

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!

/** Skips row-level security. For preparing rows and checking them afterwards, never for an attempt. */
export const admin: Client = createClient<Database>(url, process.env.SUPABASE_SECRET_KEY!, options)

/** A visitor who has not signed in. */
export const signedOut = (): Client =>
  createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options)

/** Makes a new person who doesn't own the app, as invited people don't, and signs them in for real. */
export async function createGuest(name: string): Promise<Person> {
  const email = `${name}-${randomUUID()}@example.com`
  const password = randomUUID()
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const client = signedOut()
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, email, password, client }
}

/** Someone with an app of their own, as `pnpm owner:create` makes them: they may make series and upload. */
export async function createPerson(name: string): Promise<Person> {
  const person = await createGuest(name)
  must(await admin.from('user_settings').insert({ owner_id: person.id, is_owner: true }).select())
  return person
}

/** Invites an address to a series, as its owner. Gives the token that would be in the link. */
export async function invite(owner: Person, seriesId: string, email: string) {
  const token = randomBytes(32).toString('base64url')
  const { id } = must(
    await owner.client
      .from('series_members')
      .insert({ series_id: seriesId, invited_email: email, token_hash: hashOf(token) })
      .select('id')
      .single(),
  )
  return { id, token }
}

/** Invites someone and accepts for them. */
export async function letIn(owner: Person, seriesId: string, guest: Person) {
  const invitation = await invite(owner, seriesId, guest.email)
  const slug = must(
    await admin.rpc('accept_invitation', { p_token_hash: hashOf(invitation.token), p_user_id: guest.id }),
  )
  if (!slug) throw new Error('The invitation was refused.')
  return invitation
}

/** Removes the person and, through cascades, everything they own. */
export async function removePerson(person: { id: string } | undefined) {
  if (!person) return
  const { error } = await admin.auth.admin.deleteUser(person.id)
  if (error) throw error
  await admin.from('storage_deletions').delete().eq('owner_id', person.id)
}

/** Fails the test on an error, and gives the data back otherwise. */
export function must<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw result.error
  return result.data as NonNullable<T>
}

/** What an upload ticket does: remembers the file until a row claims it. */
export async function pendingUpload(ownerId: string, notBefore = new Date(Date.now() + 86_400_000)) {
  // Looks like one of the local driver's, so that pages can sign its address. There is no such file.
  const storageId = `local/${randomUUID()}.mp4`
  must(
    await admin
      .from('storage_deletions')
      .insert({ storage_id: storageId, owner_id: ownerId, not_before: notBefore.toISOString() })
      .select(),
  )
  return storageId
}

export const parts = async (ownerId: string, durations: number[]) =>
  Promise.all(
    durations.map(async (duration_seconds) => ({
      storage_id: await pendingUpload(ownerId),
      duration_seconds,
      bytes: 1000,
    })),
  )

export async function createSeries(person: Person, title = 'A series') {
  return must(
    await person.client
      .from('series')
      .insert({ title, slug: `s-${randomUUID()}` })
      .select()
      .single(),
  )
}

export async function createEpisode(person: Person, seriesId: string, durations = [60], title = 'An episode') {
  return must(
    await person.client.rpc('create_episode', {
      p_series_id: seriesId,
      p_title: title,
      p_kind: 'video',
      p_parts: await parts(person.id, durations),
    }),
  )
}

/** Reads the catalogue directly, for questions the API can't answer. */
export async function sql<T extends pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const connection = new pg.Client({
    connectionString: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  })
  await connection.connect()
  try {
    return (await connection.query<T>(text, values)).rows
  } finally {
    await connection.end()
  }
}
