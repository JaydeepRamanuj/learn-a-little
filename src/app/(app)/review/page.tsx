import { getT } from '@/server/words'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { nothingDue } from '@/components/review/due'
import { Round } from '@/components/review/round'
import { buttonVariants } from '@/components/ui/button'
import { isAppOwner, requirePerson } from '@/server/person'
import { dueQuestions, nextDueOn, today } from '@/server/questions'

export const metadata: Metadata = { title: 'Review' }

export default async function ReviewPage() {
  const t = await getT()
  await requirePerson()
  // Quizzes are written from the owner's own notes, for the owner.
  if (!(await isAppOwner())) notFound()
  const [due, next, day] = await Promise.all([dueQuestions(), nextDueOn(), today()])
  return (
    <Round
      questions={due}
      more={due}
      today={day}
      doneTitle="Done for today"
      back={{ href: '/', label: 'Back to library' }}
      empty={
        <div className="mx-auto max-w-170">
          <h1 className="mb-4">{t('Review')}</h1>
          <p className="mb-5.5 text-muted-foreground">{nothingDue(await getT(), next, day)}</p>
          <Link href="/" className={buttonVariants()}>
            {t('Back to library')}
          </Link>
        </div>
      }
    />
  )
}
