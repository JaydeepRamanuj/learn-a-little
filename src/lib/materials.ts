export type MaterialKind = 'pdf' | 'image' | 'link' | 'markdown'
/** Something beside a series or an episode: a file, a link, or a text written here. */
export interface Material {
  id: string
  /** Null for one that belongs to the whole series. */
  episodeId: string | null
  kind: MaterialKind
  title: string
  /** Where the link goes, or the signed address of the file. Null for a text. */
  url: string | null
  /** Markdown, for a text. */
  body: string | null
}

export const LONGEST_MATERIAL = 50_000

export const WHAT: Record<MaterialKind, string> = { pdf: 'PDF', image: 'Image', link: 'Link', markdown: 'Text' }
