export interface Tag {
  id: string
  name: string
}
/** With how many episodes have it, in all series. */
export interface UsedTag extends Tag {
  episodes: number
}

export const LONGEST_TAG = 50

/** As it is stored: no spaces around it, and one between its words. */
export const tagName = (text: string) => text.trim().replace(/\s+/g, ' ')
/** "RAG" and "rag" are the same tag. */
export const sameTag = (a: string, b: string) => tagName(a).toLowerCase() === tagName(b).toLowerCase()

// A fixed language, so that the server and every browser agree.
const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const byName = <T extends Tag>(tags: T[]): T[] => tags.toSorted((a, b) => names.compare(a.name, b.name))
