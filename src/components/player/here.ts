/** The episode that is open now, for whatever wants to go to a moment and may already be there. */
let open: { episodeId: string; go: (seconds: number) => void } | undefined

/** Said by the watch page while it is there. Gives back how to take it back. */
export function nowOpen(episodeId: string, go: (seconds: number) => void): () => void {
  const mine = { episodeId, go }
  open = mine
  return () => {
    // The next episode's page may have come first.
    if (open === mine) open = undefined
  }
}

/** Goes to a moment on this page, or says false when it is on another one. Without a moment, being there is enough. */
export function goHere(episodeId: string, seconds: number | null): boolean {
  if (open?.episodeId !== episodeId) return false
  if (seconds !== null) open.go(seconds)
  return true
}
