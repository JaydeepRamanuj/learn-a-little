/** Rounded up, so that a file just over a limit doesn't seem to fit. */
export const formatMegabytes = (bytes: number) => `${Math.max(1, Math.ceil(bytes / 1_000_000))} MB`

export const formatSize = (bytes: number) =>
  bytes === 0 ? '0 GB' : bytes < 999_500_000 ? formatMegabytes(bytes) : `${(bytes / 1_000_000_000).toFixed(1)} GB`

/** 25, 10.3 and, so that something never looks like nothing, 0.02. */
export const formatCredits = (credits: number) => String(Number(credits.toFixed(credits > 0 && credits < 0.1 ? 2 : 1)))
