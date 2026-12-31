/**
 * The browser tests' server takes videos and recordings up to this size instead of 100 MB (`LOCAL_MEDIA_BYTES`), so
 * that a file too large to send as it is can be made in a moment, and made smaller in a few seconds.
 */
export const MEDIA_BYTES = 15_000_000
