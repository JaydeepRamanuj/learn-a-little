import { getT } from '@/server/words'
import { ChevronLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { Round } from '@/components/review/round'
import { buttonVariants } from '@/components/ui/button'
import { isAppOwner, requirePerson } from '@/server/person'
import { currentQuiz, episodeTitle, today } from '@/server/questions'

const titleFor = cache(episodeTitle)

export async function generateMetadata({ params }: PageProps<'/quiz/[id]'>): Promise<Metadata> {
  await requirePerson()
  const title = await titleFor((await params).id)
  return { title: title ? `Quiz: ${title}` : undefined }
}

export default async function QuizPage({ params }: PageProps<'/quiz/[id]'>) {
  const t = await getT()
  await requirePerson()
  // Quizzes are written from the owner's own notes, for the owner.
  if (!(await isAppOwner())) notFound()
  const { id } = await params
  const [title, questions, day] = await Promise.all([titleFor(id), currentQuiz(id), today()])
  if (title === null) notFound()
  const episode = `/watch/${id}`
  return (
    <>
      <Link
        href={episode}
        className="-mt-3.5 mb-3 -ml-1 inline-flex min-h-(--control) items-center gap-1.5 rounded-lg px-1.5 font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        {t('Back to the episode')}
      </Link>
      <Round
        key={id}
        questions={questions}
        today={day}
        doneTitle="That was the quiz"
        back={{ href: '/', label: 'Go to the library' }}
        empty={
          <div className="mx-auto max-w-170">
            <h1 className="mb-4">{t('No quiz yet')}</h1>
            <p className="mb-5.5 text-muted-foreground">
              {t('Claude can write one from the transcript and your notes. Settings shows how to ask.')}
            </p>
            <Link href="/settings#claude" className={buttonVariants()}>
              {t('Open settings')}
            </Link>
          </div>
        }
      />
    </>
  )
}
