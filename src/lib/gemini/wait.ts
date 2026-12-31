/** Waits so many seconds between two looks at Google. Replaced in tests. */
export const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000))
