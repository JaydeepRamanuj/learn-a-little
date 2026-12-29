import { describe, expect, test } from 'vitest'
import { isTimeZone } from '@/lib/progress/day'
import { zoneLabel, zoneMatches, zoneName, zonesWith } from '@/lib/progress/zones'

describe('time zones to choose from', () => {
  test('go by the names people use now, not the ones browsers still give', () => {
    expect(zoneName('Asia/Calcutta')).toBe('Asia/Kolkata')
    expect(zoneName('Europe/Paris')).toBe('Europe/Paris')
    expect(zoneLabel('Asia/Calcutta')).toBe('Kolkata, Asia')
    expect(zoneLabel('America/Argentina/Buenos_Aires')).toBe('Buenos Aires, America')
    expect(zoneLabel('UTC')).toBe('UTC')
  })

  test('each is there once, exists, and has a label of its own, in the order of the alphabet', () => {
    const zones = zonesWith(null)
    expect(zones).toContain('Asia/Kolkata')
    expect(zones).not.toContain('Asia/Calcutta')
    expect(zones.length).toBeGreaterThan(300)
    expect(new Set(zones.map(zoneLabel)).size).toBe(zones.length)
    expect(zones.filter((zone) => !isTimeZone(zone))).toEqual([])
    expect(zones.map(zoneLabel)).toEqual(zones.map(zoneLabel).toSorted((a, b) => a.localeCompare(b, 'en')))
  })

  test('the one in use is always among them', () => {
    expect(zonesWith('Etc/GMT+12')).toContain('Etc/GMT+12')
    expect(zonesWith('Asia/Calcutta').filter((zone) => /Kolkata|Calcutta/.test(zone))).toEqual(['Asia/Kolkata'])
  })

  test('are found by city, old name, continent and what the time is called', () => {
    for (const typed of ['kolk', 'Calcutta', 'asia/kol', 'India', ' KOLKATA ', 'kolkata, as'])
      expect(zoneMatches('Asia/Kolkata', typed), typed).toBe(true)
    expect(zoneMatches('America/New_York', 'new york')).toBe(true)
    expect(zoneMatches('America/New_York', 'new_york')).toBe(true)
    expect(zoneMatches('Europe/Paris', 'India')).toBe(false)
    // These had another time, or no name for it, in 1970.
    expect(zoneMatches('Asia/Karachi', 'pakistan')).toBe(true)
    expect(zoneMatches('America/Anchorage', 'alaska')).toBe(true)
    expect(zoneMatches('Europe/Paris', 'summer')).toBe(true)
    expect(zoneMatches('Indian/Mauritius', 'India')).toBe(false)
    expect(zoneMatches('Indian/Mauritius', 'Indian Ocean')).toBe(true)
    expect(zoneMatches('Indian/Mauritius', '')).toBe(true)
  })

  test('one that only another device knows is still shown, and breaks nothing', () => {
    expect(zonesWith('Mars/Olympus_Mons')).toContain('Mars/Olympus_Mons')
    expect(zoneMatches('Mars/Olympus_Mons', 'paris')).toBe(false)
    expect(zoneMatches('Mars/Olympus_Mons', 'olympus')).toBe(true)
  })
})
