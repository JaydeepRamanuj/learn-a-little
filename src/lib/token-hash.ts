import { createHash } from 'node:crypto'

/** What is stored of a token. Only for long random ones: they can't be guessed, so a plain hash is enough. */
export const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')
