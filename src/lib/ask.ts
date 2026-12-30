export const LONGEST_QUESTION = 500

/** A place in a video that an answer comes from. */
export interface Moment {
  episodeId: string
  /** Episode seconds. */
  at: number
}
/** `moments` is empty only when the series doesn't cover the question. Then there is no text either. */
export interface Answer {
  text: string
  moments: Moment[]
}

/** How many episodes can be asked about, and why the others can't. */
export interface Askable {
  hasKey: boolean
  episodes: number
  transcribed: number
  ready: number
  /** The admin can run the laptop commands that make transcripts ready, for anyone. Others are told to ask them. */
  runsApp: boolean
}
