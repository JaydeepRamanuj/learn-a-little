import { expect, test } from 'vitest'
import { formatCredits, formatMegabytes, formatSize } from '@/lib/uploads/size'

test('sizes are short, and never look smaller than a limit they pass', () => {
  expect(formatMegabytes(100_000_001)).toBe('101 MB')
  expect(formatMegabytes(10)).toBe('1 MB')
  expect(formatSize(0)).toBe('0 GB')
  expect(formatSize(540_000_000)).toBe('540 MB')
  expect(formatSize(999_900_000)).toBe('1.0 GB')
  expect(formatSize(6_240_000_000)).toBe('6.2 GB')
})
test('credits have one decimal at most, unless that would hide them', () => {
  expect([25, 10.31, 1.26, 0.04, 0, 19.96].map(formatCredits)).toEqual(['25', '10.3', '1.3', '0.04', '0', '20'])
})
