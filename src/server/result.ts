/** What every action gives back. `message` is shown as it is, so write it for the person using the app. */
export type Result<T = undefined> = { ok: true; data: T } | { ok: false; message: string }
