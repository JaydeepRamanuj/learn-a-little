/** How far an episode is, on one line. Notes and unclear moments become pins on it later. */
export function LearningStrip({ position, duration }: { position: number; duration: number }) {
  const percent = duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0
  return (
    <div role="img" aria-label={`${percent}% watched`} className="relative h-5.5">
      <div className="absolute inset-x-0 top-2.25 h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
