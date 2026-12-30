/** The browser sends the sound of an episode in pieces of at most this many seconds. */
export const PIECE_SECONDS = 600
/** One piece, as Opus at 32 kbit/s, is about 2.4 MB. Vercel takes request bodies up to 4.5 MB. */
export const LARGEST_PIECE = 4_200_000
export const SOUND_BITS_PER_SECOND = 32_000
export const SOUND_TYPE = 'audio/ogg'
