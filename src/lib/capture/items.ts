export interface Note {
  type: 'note'
  id: string
  episodeId: string
  /** A recap is written at the end of an episode, about all of it. */
  kind: 'note' | 'recap'
  /** Episode seconds. */
  at: number
  /** Markdown. Never empty. */
  body: string
  /** The stored picture from the video, or null. Never its address: that is signed, and this is kept on the device. */
  frame: string | null
}
/** A moment someone didn't understand. */
export interface Mark {
  type: 'mark'
  id: string
  episodeId: string
  /** Episode seconds. */
  at: number
  /** Why, or empty. */
  reason: string
  cleared: boolean
}
export type Item = Note | Mark
/** What is sent to the server. Doing the same twice is the same as doing it once. */
export type Change = { put: Item } | { remove: Pick<Item, 'type' | 'id' | 'episodeId'> }

/** What the server has for some episodes. `missing` are those that are gone, or not this person's to see any more. */
export interface CapturedInAll {
  items: Item[]
  missing: string[]
}

export const LONGEST_TEXT = 10_000
/** Going back to an unclear moment starts a little before it, where the explanation begins. */
const REWATCH_SECONDS = 15
/** Pressing twice for the same moment is one mark. */
const SAME_MOMENT_SECONDS = 3

export const isNote = (item: Item): item is Note => item.type === 'note'
export const isMark = (item: Item): item is Mark => item.type === 'mark'
export const inOrder = <T extends Item>(items: T[]) => items.toSorted((a, b) => a.at - b.at)

export const rewatchFrom = (at: number) => Math.max(0, Math.round((at - REWATCH_SECONDS) * 1000) / 1000)
/** Where tapping an item goes. */
export const placeOf = (item: Item) => (item.type === 'mark' ? rewatchFrom(item.at) : item.at)

/** An open mark for the same moment, if there is one. */
export const markNear = (marks: Mark[], at: number): Mark | undefined =>
  marks
    .filter((mark) => !mark.cleared && Math.abs(mark.at - at) <= SAME_MOMENT_SECONDS)
    .toSorted((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]

/** The last thing someone wrote before the place where they stopped. */
export const lastNoteBefore = (items: Item[], position: number): Note | undefined =>
  inOrder(items.filter(isNote)).findLast((note) => note.at <= position)

/** A note without the marks of markdown, for where there is room for a line or two. */
export const plainText = (markdown: string) =>
  markdown
    .replace(/^\s*(#{1,6}|[-*+]|>|\d+[.)])\s+/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])([*_])(?=\S)(.+?)(?<=\S)\1(?![\w*])/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
