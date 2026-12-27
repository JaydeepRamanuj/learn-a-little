/** A piece of a text, and whether it is what was looked for. */
export interface Piece {
  text: string
  hit: boolean
}

/** Letters, digits, and the signs that belong to a letter, such as the vowels of Devanagari. */
const IN_WORD = '[\\p{L}\\p{N}\\p{M}]'
const LONGEST_EXCERPT = 180
/** How much is shown before the first word that was found. */
const LEAD = 60

/** Finds the words of a query, the last one also as the beginning of a word. The same rules as `search_words` and
 * `search_all` in the database. Null when nothing but signs was typed. */
function finder(query: string): RegExp | null {
  const words = query.normalize('NFC').match(new RegExp(`${IN_WORD}+`, 'gu'))
  if (!words) return null
  const last = words.pop()!
  const options = [...new Set(words)].map((word) => `${word}(?!${IN_WORD})`)
  // The unfinished one comes last, so that a whole word is taken whole. It never ends inside a letter.
  return new RegExp(`(?<!${IN_WORD})(?:${[...options, `${last}\\p{M}*`].join('|')})`, 'giu')
}

/** The text in pieces, so that what was typed can be marked in it. */
export function marked(text: string, query: string): Piece[] {
  const plain = text.normalize('NFC')
  const words = finder(query)
  const pieces: Piece[] = []
  let done = 0
  for (const { 0: found, index } of words ? plain.matchAll(words) : []) {
    if (index > done) pieces.push({ text: plain.slice(done, index), hit: false })
    pieces.push({ text: found, hit: true })
    done = index + found.length
  }
  if (done < plain.length) pieces.push({ text: plain.slice(done), hit: false })
  return pieces
}

/** Whether every word of a query is in the text, in any order, as `search_all` in the database asks. */
export function hasAll(text: string, query: string): boolean {
  const words = query.normalize('NFC').match(new RegExp(`${IN_WORD}+`, 'gu'))
  if (!words) return false
  const plain = text.normalize('NFC')
  return words.every((word, index) => {
    const end = index === words.length - 1 ? '' : `(?!${IN_WORD})`
    return new RegExp(`(?<!${IN_WORD})${word}${end}`, 'iu').test(plain)
  })
}

/** The part of a long text around the first word that was found, cut between words. */
export function excerpt(text: string, query: string): string {
  const plain = text.normalize('NFC')
  if (plain.length <= LONGEST_EXCERPT) return plain
  const words = finder(query)
  const found = words ? Math.max(plain.search(words), 0) : 0
  let start = found > LEAD ? plain.indexOf(' ', found - LEAD) + 1 : 0
  // One very long word: better a cut in it than nothing of what was found.
  if (start === 0 && found > LEAD) start = found
  if (start > found) start = found
  if (plain.length - start <= LONGEST_EXCERPT) return `… ${plain.slice(start)}`
  const space = plain.lastIndexOf(' ', start + LONGEST_EXCERPT)
  const end = space > found ? space : start + LONGEST_EXCERPT
  return `${start ? '… ' : ''}${plain.slice(start, end)}…`
}
