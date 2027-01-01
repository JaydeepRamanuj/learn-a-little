import type { T } from '@/lib/i18n'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { weekShown } from '@/lib/progress/week'

/**
 * How things stand, at a glance. The goal is a gentle target: past it the number goes on, and nothing is said about
 * weeks that were missed.
 */
export function Numbers({
  t,
  due,
  unclear,
  seconds,
  goal,
  finished,
  episodes,
}: {
  t: T

  /** Null for someone who is never asked anything: an invited person. */
  due: number | null
  unclear: number
  seconds: number
  goal: number
  finished: number
  episodes: number
}) {
  const { minutes, percent } = weekShown(seconds, goal)
  const week = t('{minutes} of {goal} minutes', { minutes, goal })
  return (
    <ul
      aria-label={t('In numbers')}
      className="simple-hide mb-5 grid grid-cols-2 gap-3 md:gap-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
    >
      {due !== null && <Number label={t('To review')} value={due} />}
      <Number label={t('Unclear moments')} value={unclear} />
      <Number label={t('Weekly goal')}>
        <p className="my-1">
          <strong className="text-lg font-semibold tabular-nums">{week}</strong>{' '}
          <span className="text-muted-foreground">{t('this week')}</span>
        </p>
        <Progress
          value={percent}
          aria-label={t('Weekly goal')}
          aria-valuetext={week}
          className="**:data-[slot=progress-track]:h-1.5"
        />
      </Number>
      <Number
        label={t('Finished')}
        value={finished}
        after={episodes === 1 ? t('of 1 episode') : t('of {count} episodes', { count: episodes })}
      />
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
