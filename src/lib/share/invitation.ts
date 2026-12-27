import { randomBytes } from 'node:crypto'
import { hashOf } from '@/lib/token-hash'

const DAY = 86_400_000
/** How long a link works. The database gives a new invitation the same. */
export const INVITATION_DAYS = 7

/** `token` goes into the link, once. Only its hash is stored. */
export function newInvitation() {
  const token = randomBytes(32).toString('base64url')
  return { token, token_hash: hashOf(token) }
}
export const expiry = (now: Date) => new Date(now.getTime() + INVITATION_DAYS * DAY).toISOString()

/** The stored form of what stands in a link, or null when it can't be one of ours. */
export const hashInLink = (token: string) => (/^[\w-]{43}$/.test(token) ? hashOf(token) : null)
