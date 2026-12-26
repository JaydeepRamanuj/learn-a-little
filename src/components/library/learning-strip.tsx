import { isMark, isNote, type Item } from '@/lib/capture/items'
import { cn } from '@/lib/utils'

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

/** How far an episode is, on one line, with notes above it and unclear moments below. Cleared moments are left out. */
export function LearningStrip({
  position,
  duration,
  captured,
}: {
  position: number
  duration: number
  captured: Item[]
}) {
  const share = (seconds: number) => (duration > 0 ? Math.min(100, (seconds / duration) * 100) : 0)
  const percent = Math.round(share(position))
  const pins = captured.filter((item) => isNote(item) || !item.cleared)
  const notes = pins.filter(isNote).length
  const marks = pins.filter(isMark).length
  const label = [`${percent}% watched`, notes && many(notes, 'note'), marks && many(marks, 'unclear moment')].filter(
    Boolean,
  )
  return (
    <div role="img" aria-label={label.join(', ')} className="relative h-5.5">
      <div className="absolute inset-x-0 top-2.25 h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      {pins.map((item) => (
        <span
          key={item.id}
          data-pin={item.type}
          className={cn(
            'absolute -translate-x-1/2',
            item.type === 'note' ? 'top-0 h-1.75 w-0.75 rounded-xs bg-primary' : 'top-3.75 size-1.75 rotate-45 bg-mark',
          )}
          style={{ left: `${share(item.at)}%` }}
        />
      ))}
    </div>
  )
}
