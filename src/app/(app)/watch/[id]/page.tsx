import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { Watch } from '@/components/player/watch'
import { startAt } from '@/lib/progress/rules'
import { currentSettings, isAppOwner, mayAsk, requirePerson } from '@/server/person'
import { quizSummary } from '@/server/questions'
import { getTranscript } from '@/server/transcript'
import { getEpisode } from '@/server/watch'

const episodeFor = cache(getEpisode)

export async function generateMetadata({ params }: PageProps<'/watch/[id]'>): Promise<Metadata> {
  await requirePerson()
  return { title: (await episodeFor((await params).id))?.title }
}

export default async function WatchPage({ params, searchParams }: PageProps<'/watch/[id]'>) {
  const person = await requirePerson()
  const [episode, quiz, { speed, pauseWhileTyping }, { t }, runsApp, canAsk] = await Promise.all([
    params.then(({ id }) => episodeFor(id)),
    params.then(({ id }) => quizSummary(id)),
    currentSettings(),
    searchParams,
    isAppOwner(),
    mayAsk(),
  ])
  if (!episode) notFound()
  return (
    <Watch
      key={episode.id}
      personId={person.id}
      episode={episode}
      quiz={quiz}
      // Not waited for: it can be long, and most visits don't open it.
      transcript={getTranscript(episode.id)}
      start={startAt({ t, ...episode })}
      speed={speed}
      pauseWhileTyping={pauseWhileTyping}
      runsApp={runsApp}
      mayAsk={canAsk}
    />
  )
}
