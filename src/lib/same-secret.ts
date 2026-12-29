import { createHash, timingSafeEqual } from 'node:crypto'

const hash = (text: string) => createHash('sha256').update(text).digest()

/** Takes the same time whatever is wrong, so that a secret can't be guessed piece by piece. Without one, nothing fits. */
export const isSameSecret = (given: string | null | undefined, secret: string | undefined) =>
  !!given && !!secret && timingSafeEqual(hash(given), hash(secret))
