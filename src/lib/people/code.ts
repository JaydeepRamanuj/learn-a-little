import { randomInt } from 'node:crypto'
import { hashOf } from '@/lib/token-hash'

/** Without 0, O, 1, I: nobody mixes them up when a code is read out or typed from a phone. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const LENGTH = 12

/** `code` is shown once, as XXXX-XXXX-XXXX. Only its hash is stored. 60 random bits can't be guessed through a form. */
export function newCode() {
  const plain = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return { code: plain.match(/.{4}/g)!.join('-'), code_hash: hashOf(plain) }
}

/** The code someone typed, without spaces and dashes, in capitals. Null when it can't be one. */
export function readCode(typed: string) {
  if (typed.length > 100) return null
  const plain = typed.replace(/[\s-]/g, '').toUpperCase()
  return new RegExp(`^[${ALPHABET}]{${LENGTH}}$`).test(plain) ? plain : null
}

export const codeHash = (typed: string) => {
  const plain = readCode(typed)
  return plain ? hashOf(plain) : null
}

export const CODE_DAYS = [1, 7, 30] as const
export const CODE_USES = [1, 5, 10] as const
