import { getT } from '@/server/words'
import { CircleHelp, History, MonitorPlay, PencilLine, Play, SlidersHorizontal } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { continueWatching } from '@/lib/progress/rules'
import { cn } from '@/lib/utils'
import { listSeries } from '@/server/library'
import { isAppOwner, requirePerson } from '@/server/person'

export const metadata: Metadata = { title: 'How to use' }

export default async function HowToPage() {
  const t = await getT()
  await requirePerson()
  const [series, isOwner] = await Promise.all([listSeries(), isAppOwner()])
  // Something to show the watching steps on: what they would continue with, else the library.
  const next = continueWatching(series)
  const video = next ? `/watch/${next.episode.id}` : '/'
  const steps = [
    {
      icon: MonitorPlay,
      title: t('Choose a video'),
      about: t('Open the library and press Resume to carry on.'),
      to: '/',
    },
    {
      icon: Play,
      title: t('Watch at your pace'),
      about: t('Pause any time. Go back 10 seconds to hear something again.'),
      to: video,
    },
    {
      icon: CircleHelp,
      title: t('Didn’t understand something?'),
      about: t('Press the yellow button. The app remembers that moment for you.'),
      to: video,
    },
    {
      icon: PencilLine,
      title: t('Write it down'),
      about: t('Type a few words. They are saved with the time in the video.'),
      to: video,
    },
    // Invited people are never asked anything.
    ...(isOwner
      ? [
          {
            icon: History,
            title: t('Remember it'),
            about: t('A few questions come back after some days.'),
            to: '/review',
          },
        ]
      : []),
    {
      icon: SlidersHorizontal,
      title: t('Make it easier to see'),
      about: t('Turn on easy mode for bigger text and buttons.'),
      to: '/settings#display',
    },
  ]
  return (
    <>
      <h1 className="mb-1">{t('How to use')}</h1>
      <p className="mb-6 text-muted-foreground">{t('A few easy steps. You can come back here any time.')}</p>
      <ol aria-label={t('Steps')} className="grid gap-3 md:grid-cols-2 md:gap-4 2xl:grid-cols-3">
        {steps.map(({ icon: Icon, title, about, to }, index) => (
          <li key={title}>
            <Card className="h-full text-base [--card-spacing:--spacing(5)]">
              <CardContent className="flex h-full flex-col items-start gap-2.5">
                <div className="flex items-center gap-2">
                  <Badge className="size-6 rounded-full">{index + 1}</Badge>
                  <Icon className="size-5 text-brand-text" aria-hidden="true" />
                </div>
                <h2 className="text-lg">{title}</h2>
                <p className="flex-1 text-muted-foreground">{about}</p>
                <Link
                  href={to}
                  className={cn(buttonVariants({ variant: 'outline' }))}
                  aria-label={t('Show me: {title}', { title })}
                >
                  {t('Show me')}
                </Link>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
    </>
  )
}
