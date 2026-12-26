/** Browsers still give these old names. Both are the same time zone, and a list with only the old one can't be searched. */
const RENAMED: Record<string, string> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
}
const OLD_NAMES = Object.fromEntries(Object.entries(RENAMED).map(([old, name]) => [name, old]))

const OCEANS = ['Atlantic', 'Indian', 'Pacific']

export const zoneName = (zone: string) => RENAMED[zone] ?? zone

/** "Kolkata, Asia": the city first, because that is what people look for. */
export function zoneLabel(zone: string): string {
  const parts = zoneName(zone).replaceAll('_', ' ').split('/')
  if (parts.length === 1) return parts[0]!
  return `${parts.at(-1)}, ${parts[0]}${OCEANS.includes(parts[0]!) ? ' Ocean' : ''}`
}

/** All of them, with the one in use even when it is an unusual one. */
export function zonesWith(current: string | null): string[] {
  const zones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', ...(current ? [current] : [])].map(zoneName))
  return [...zones].sort((a, b) => zoneLabel(a).localeCompare(zoneLabel(b), 'en'))
}

const longNames = new Map<string, string>()
/** "India Standard Time", in winter and in summer. Worked out when first asked for: hundreds at once would be felt. */
function longName(zone: string): string {
  let name = longNames.get(zone)
  if (name === undefined) {
    try {
      const format = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'long' })
      // This year, because places have changed their time since long ago.
      const year = new Date().getFullYear()
      name = [0, 6]
        .map((month) => format.formatToParts(Date.UTC(year, month, 1)).find((part) => part.type === 'timeZoneName'))
        .map((part) => part?.value ?? '')
        .join(' ')
    } catch {
      // A zone from another device that this browser doesn't know yet.
      name = ''
    }
    longNames.set(zone, name)
  }
  return name
}

const plain = (text: string) => text.toLowerCase().replaceAll('_', ' ')

export function zoneMatches(zone: string, typed: string): boolean {
  const wanted = plain(typed).trim()
  // Someone typing "India" means the country, not the islands in the ocean named after it.
  if (zone.startsWith('Indian/') && wanted && 'india'.startsWith(wanted)) return false
  const known = [zoneLabel(zone), zone, OLD_NAMES[zone] ?? '']
  return known.some((text) => plain(text).includes(wanted)) || plain(longName(zone)).includes(wanted)
}
