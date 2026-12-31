/** "12 episodes · 1 h 21 min": how many, and how long together, in whole minutes. */
export function seriesLength(episodes: number, seconds: number): string {
  if (!episodes) return 'No episodes yet'
  const minutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const length = hours ? `${hours} h${rest ? ` ${rest} min` : ''}` : `${minutes} min`
  return `${episodes} ${episodes === 1 ? 'episode' : 'episodes'} · ${length}`
}
