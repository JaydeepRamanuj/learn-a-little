import { describe, expect, test } from 'vitest'
import { shareUsed, WARN_AT, type StorageUsage } from '@/lib/storage/types'

const usage = (creditsUsed: number, creditsLimit = 25): StorageUsage => ({
  creditsUsed,
  creditsLimit,
  storageCredits: creditsUsed,
  bandwidthCredits: 0,
  storageBytes: creditsUsed * 1_000_000_000,
  bandwidthBytes: 0,
})

describe('how full storage is', () => {
  test('is the credits used of those there are', () => {
    expect(shareUsed(usage(10))).toBe(0.4)
    expect(shareUsed(usage(0))).toBe(0)
  })
  test('a gigabyte more is a credit more', () => {
    expect(shareUsed(usage(10), 5_000_000_000)).toBe(0.6)
  })
  test('the warning starts at 80%, not below it', () => {
    expect(shareUsed(usage(20))).toBeGreaterThanOrEqual(WARN_AT)
    expect(shareUsed(usage(19.99))).toBeLessThan(WARN_AT)
    expect(shareUsed(usage(19.95), 60_000_000)).toBeGreaterThan(WARN_AT)
  })
  test('without any credits it is full, not a division by zero', () => {
    expect(shareUsed(usage(0, 0))).toBe(1)
  })
})
