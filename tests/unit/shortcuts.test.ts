import { expect, test } from 'vitest'
import { nextSpeed, shortcutFor } from '@/components/player/shortcuts'

const press = (key: string, rest: Partial<Parameters<typeof shortcutFor>[0]> = {}) =>
  shortcutFor({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, defaultPrevented: false, ...rest })

test('each key does its own thing', () => {
  expect([' ', 'ArrowLeft', 'ArrowRight', '<', '>', '?', 'n', 'N', 'm', 'f'].map((key) => press(key))).toEqual([
    'toggle',
    'back',
    'forward',
    'slower',
    'faster',
    'help',
    'note',
    'note',
    'mark',
    'frame',
  ])
  expect(press('x')).toBeUndefined()
})

test('nothing happens with Ctrl, Cmd or Alt, or when something else took the key', () => {
  for (const held of ['ctrlKey', 'metaKey', 'altKey', 'defaultPrevented'] as const)
    expect(press('ArrowLeft', { [held]: true })).toBeUndefined()
})

test('holding a key skips on, but doesn’t play and pause over and over', () => {
  expect(press('ArrowRight', { repeat: true })).toBe('forward')
  for (const key of [' ', 'n', 'm', 'f']) expect(press(key, { repeat: true })).toBeUndefined()
})

test('speed goes one step at a time and stops at both ends', () => {
  expect(nextSpeed(1, 1)).toBe(1.25)
  expect(nextSpeed(1, -1)).toBe(0.75)
  expect(nextSpeed(2, 1)).toBe(2)
  expect(nextSpeed(0.75, -1)).toBe(0.75)
})
