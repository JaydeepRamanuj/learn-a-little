import { expect, test } from 'vitest'
import { codeHash, newCode, readCode } from '@/lib/people/code'
import { passwordProblem } from '@/lib/people/password'
import { readUsername } from '@/lib/people/username'

test('a code is 12 characters nobody can mistake for each other, in three groups', () => {
  const seen = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const { code, code_hash } = newCode()
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
    expect(code_hash).toBe(codeHash(code))
    seen.add(code)
  }
  expect(seen.size).toBe(200)
})

test('spaces, dashes and small letters in a typed code don’t matter', () => {
  expect(readCode(' abcd efgh-jkmn ')).toBe('ABCDEFGHJKMN')
  expect(codeHash('abcd-efgh-jkmn')).toBe(codeHash('ABCDEFGHJKMN'))
  for (const wrong of ['', 'ABCD-EFGH-JKM', 'ABCD-EFGH-JKMNP', 'ABCD-EFGH-JKM0', 'ABCD-EFGH-JKMI', 'x'.repeat(1000)])
    expect(readCode(wrong)).toBeNull()
  expect(codeHash('nonsense')).toBeNull()
})

test('a username is 3 to 20 small letters, digits or _', () => {
  expect(readUsername('  some_one_2 ')).toBe('some_one_2')
  for (const wrong of ['ab', 'a'.repeat(21), 'Some', 'one two', 'dash-ed', 'é_x'])
    expect(readUsername(wrong)).toBeNull()
})

test('a password is 10 characters to 72 bytes', () => {
  expect(passwordProblem('a long password')).toBeNull()
  expect(passwordProblem('short')).toMatch(/10 characters/)
  expect(passwordProblem('ख'.repeat(30))).toMatch(/too long/)
  expect(passwordProblem('x'.repeat(72))).toBeNull()
})
