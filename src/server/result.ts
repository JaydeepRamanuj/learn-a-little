/** What every action gives back. `message` is shown as it is, so write it for the person using the app. */
export type Result<T = undefined> = { ok: true; data: T } | { ok: false; message: string }

export const no = (message: string) => ({ ok: false, message }) as const

export const SIGNED_OUT = no('You are signed out. Sign in again, then try once more.')
export const TRY_AGAIN = no("This didn't work. Try again in a moment.")
