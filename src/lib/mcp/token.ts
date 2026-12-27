import { createHash, randomBytes } from 'node:crypto'

export const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')

/** The token is shown once. Only `row` is stored. */
export function newToken() {
  const token = `lal_${randomBytes(32).toString('base64url')}`
  return { token, row: { token_hash: hashOf(token), last_four: token.slice(-4) } }
}

/** The token in an Authorization header, if it looks like one of ours. */
export const bearerOf = (header: string | null) => /^Bearer +(lal_[\w-]{43})$/i.exec(header ?? '')?.[1] ?? null
