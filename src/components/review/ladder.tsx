import { useT } from '@/components/shell/words'
import { fromToday, STEPS, type ReviewState } from '@/lib/review'
import { cn } from '@/lib/utils'

/** Where a question stands on its way from 1 to 7 to 30 days, and when it returns. */
export function Ladder({ review, today }: { review: ReviewState; today: string }) {
  const t = useT()
  const { step, dueOn, finished } = review
  return (
    <div>
      <ol
        aria-label={t('Days between reviews')}
        className="mt-4.5 flex max-w-90 items-center text-sm text-muted-foreground"
      >
        {STEPS.map((days) => {
          const here = !finished && days === step
          return (
            <li
              key={days}
              aria-current={here ? 'step' : undefined}
              className={cn(
                'flex items-center gap-1.75 whitespace-nowrap not-first:flex-1',
                'not-first:before:mx-2.25 not-first:before:h-0.5 not-first:before:flex-1 not-first:before:bg-border',
                here && 'font-semibold text-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn('size-2.75 rounded-full border-2', (here || finished) && 'border-primary bg-primary')}
              />
              {days === 1 ? '1 day' : `${days} days`}
            </li>
          )
        })}
      </ol>
      <p className="mt-2.5 text-sm text-muted-foreground">
        {finished
          ? t('You know this one. It won’t come back.')
          : t('Comes back {when}.', { when: fromToday(dueOn, today, t) })}
      </p>
    </div>
  )
}
