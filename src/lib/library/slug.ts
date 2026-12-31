const LONGEST = 80
/** Small letters and digits that can't be taken for one another when read back: no 0, 1, l or o. */
const ENDING = 'abcdefghijkmnpqrstuvwxyz23456789'
const ENDING_LENGTH = 4

/** The address of a series, from its title, without its ending. One without Latin letters is just `series`. */
export function slugFrom(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (!/[a-z]/.test(slug)) return 'series'
  if (slug.length <= LONGEST) return slug
  const cut = slug.slice(0, LONGEST + 1)
  return cut.includes('-') ? cut.slice(0, cut.lastIndexOf('-')) : cut.slice(0, LONGEST)
}

/**
 * A new address: from the title or a name, with four random characters at its end, because addresses are unique across
 * everyone and two people may both have "physics". The database refuses the rare clash, and the caller tries again.
 */
export function newSlug(titleOrName: string): string {
  const random = crypto.getRandomValues(new Uint8Array(ENDING_LENGTH))
  // 256 is a multiple of 32, so every character is as likely as the next.
  const ending = Array.from(random, (byte) => ENDING[byte % ENDING.length]).join('')
  return `${slugFrom(titleOrName)}-${ending}`
}

/**
 * One of a person's series by its whole address, or by its name without the ending, as someone remembers it. Nothing when
 * the name could mean several; `several` then says which.
 */
export function findByAddress<T extends { slug: string }>(
  series: T[],
  name: string,
): { found: T | undefined; several?: string[] } {
  const exact = series.find((one) => one.slug === name)
  if (exact) return { found: exact }
  const ended = new RegExp(`^${name.replace(/[^a-z0-9-]/g, '')}-[${ENDING}]{${ENDING_LENGTH}}$`)
  const near = series.filter((one) => ended.test(one.slug))
  if (near.length > 1) return { found: undefined, several: near.map((one) => one.slug) }
  return { found: near[0] }
}
