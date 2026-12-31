import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { weekShown } from '@/lib/progress/week'

/**
 * How things stand, at a glance. The goal is a gentle target: past it the number goes on, and nothing is said about
 * weeks that were missed.
 */
export function Numbers({
  due,
  unclear,
  seconds,
  goal,
  finished,
  episodes,
}: {
  /** Null for someone who is never asked anything: an invited person. */
  due: number | null
  unclear: number
  seconds: number
  goal: number
  finished: number
  episodes: number
}) {
  const { minutes, percent } = weekShown(seconds, goal)
  const week = `${minutes} of ${goal} minutes`
  return (
    <ul
      aria-label="In numbers"
      className="simple-hide mb-5 grid grid-cols-2 gap-3 md:gap-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
    >
      {due !== null && <Number label="To review" value={due} />}
      <Number label="Unclear moments" value={unclear} />
      <Number label="Weekly goal">
        <p className="my-1">
          <strong className="text-lg font-semibold tabular-nums">{week}</strong>{' '}
          <span className="text-muted-foreground">this week</span>
        </p>
        <Progress
          value={percent}
          aria-label="Weekly goal"
          aria-valuetext={week}
          className="**:data-[slot=progress-track]:h-1.5"
        />
      </Number>
      <Number label="Finished" value={finished} after={`of ${episodes} ${episodes === 1 ? 'episode' : 'episodes'}`} />
    </ul>
  )
}

function Number({
  label,
  value,
  after,
  children,
}: {
  label: string
  value?: number
  after?: string
  children?: React.ReactNode
}) {
  return (
    <li>
      <Card className="h-full text-base [--card-spacing:--spacing(4)]">
        <CardContent>
          <p className="text-sm text-muted-foreground">{label}</p>
          {children ?? (
            <p>
              <strong className="text-2xl font-semibold tabular-nums">{value}</strong>{' '}
              {after && <span className="text-muted-foreground">{after}</span>}
            </p>
          )}
        </CardContent>
      </Card>
    </li>
  )
}
