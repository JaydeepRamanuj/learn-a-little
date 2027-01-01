import type { T } from '@/lib/i18n'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { fromToday } from '@/lib/review'
import type { AskedQuestion } from '@/lib/review/ask'
import { cn } from '@/lib/utils'

/** As many as there are unclear moments beside them. */
const SHOWN = 3

/** What to say when nothing is due. */
export const nothingDue = (t: T, nextDueOn: string | null, today: string) =>
  nextDueOn
    ? t('Nothing due today. The next question comes back {when}.', { when: fromToday(nextDueOn, today, t) })
    : t('Nothing to review. A question you miss in a quiz comes back here the next day.')

/** On the library page: the questions that came back. */
export function DueForReview({
  t,
  questions,
  nextDueOn,
  today,
}: {
  t: T

  questions: AskedQuestion[]
  nextDueOn: string | null
  today: string
}) {
  const more = questions.length - SHOWN
  return (
    <section aria-labelledby="due-for-review">
      <Card className="h-full text-base [--card-spacing:--spacing(5.5)] max-md:[--card-spacing:--spacing(4.5)]">
        <CardContent>
          <div className="mb-1.5 flex min-h-(--control) items-center justify-between gap-4">
            <h2 id="due-for-review">{t('Due for review')}</h2>
            {questions.length > 0 && (
              <Link href="/review" className={cn(buttonVariants({ variant: 'outline' }))}>
                {t('Start review')}
              </Link>
            )}
          </div>
          {questions.length ? (
            <>
              <ul className="divide-y">
                {questions.slice(0, SHOWN).map(({ id, prompt, episode }) => (
                  <li key={id} className="py-3 wrap-anywhere">
                    <span className="line-clamp-2 leading-snug font-medium">{prompt}</span>
                    <span className="line-clamp-1 text-sm text-muted-foreground">{episode.title}</span>
                  </li>
                ))}
              </ul>
              {more > 0 && (
                <p className="border-t pt-3 text-sm text-muted-foreground">{t('And {count} more', { count: more })}</p>
              )}
            </>
          ) : (
            <p className="py-2.5 text-muted-foreground">{nothingDue(t, nextDueOn, today)}</p>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
