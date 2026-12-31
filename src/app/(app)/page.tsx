import type { T } from '@/lib/i18n'
import { getT } from '@/server/words'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { rewatchFrom } from '@/lib/capture/items'
import { ContinueWatching } from '@/components/library/continue'
import { PictureOr } from '@/components/library/drawing'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { Numbers } from '@/components/library/numbers'
import { DueForReview } from '@/components/review/due'
import { InstallCard } from '@/components/shell/install'
import { LogoMark } from '@/components/shell/logo'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Progress } from '@/components/ui/progress'
import { continueWatching, seriesProgress } from '@/lib/progress/rules'
import { listSeries, type SeriesSummary } from '@/server/library'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { capturedIn, latestUnclear, unclearCount, type UnclearMoment } from '@/server/capture'
import { currentSettings, requirePerson } from '@/server/person'
import { dueQuestions, nextDueOn, today } from '@/server/questions'
import { reorderSeries } from '@/server/series'
import { secondsThisWeek } from '@/server/week'

export default async function LibraryPage() {
  const t = await getT()
  const person = await requirePerson()
  const series = await listSeries()
  const next = continueWatching(series)
  const own = series.filter(({ isOwn }) => isOwn)
  const others = series.filter(({ isOwn }) => !isOwn)
  const [captured, unclear, unclearTotal, due, dueNext, day, week, { weeklyGoalMinutes }] = await Promise.all([
    next ? capturedIn(next.episode.id, person.id) : [],
    latestUnclear(),
    unclearCount(),
    dueQuestions(),
    nextDueOn(),
    today(),
    secondsThisWeek(),
    currentSettings(),
  ])
  const newSeries = (
    <SeriesDialog
      trigger={
        <Button
          variant={series.length ? 'outline' : 'default'}
          className={cn(series.length && 'max-sm:w-(--control) max-sm:px-0 max-sm:has-data-[icon=inline-start]:pl-0')}
        >
          <Plus data-icon="inline-start" />
          <span className={cn(series.length && 'max-sm:sr-only')}>{t('New series')}</span>
        </Button>
      }
    />
  )
  const episodes = series.flatMap((one) => one.episodes)
  return (
    <>
      {/* What to continue with says enough to the eye. */}
      <h1 className={next ? 'sr-only' : 'mb-6'}>{t('Library')}</h1>
      {next && <ContinueWatching t={t} {...next} captured={captured} />}
      {episodes.length > 0 && (
        <Numbers
          t={t}
          due={due.length}
          unclear={unclearTotal}
          seconds={week}
          goal={weeklyGoalMinutes}
          finished={episodes.filter((episode) => episode.finished).length}
          episodes={episodes.length}
        />
      )}
      {episodes.length > 0 && (
        <div className="mb-9 grid gap-3.5 md:mb-13 md:grid-cols-2 md:gap-5">
          <DueForReview t={t} questions={due} nextDueOn={dueNext} today={day} />
          <StillUnclear t={t} moments={unclear} />
        </div>
      )}
      <InstallCard />
      {series.length === 0 ? (
        <Empty className="rounded-xl border border-dashed bg-card py-16">
          <EmptyHeader>
            <EmptyMedia>
              <LogoMark className="h-12 w-16" />
            </EmptyMedia>
            <EmptyTitle className="text-xl font-semibold">{t('Your library is empty')}</EmptyTitle>
            <EmptyDescription className="text-base">
              {t(
                'Make a series, then add its episodes. They will be here, ready to continue where you stopped. Or find one that others shared in Discover.',
              )}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            {newSeries}
            <Link href="/discover" className={cn(buttonVariants({ variant: 'outline' }))}>
              Discover
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <section aria-labelledby="your-series">
            <Reorderable
              heading={<h2 id="your-series">{t('Your series')}</h2>}
              action={newSeries}
              items={own.map(({ id, title }) => ({ id, title }))}
              save={reorderSeries}
            >
              {own.length ? (
                <ul className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
                  {own.map((one) => (
                    <li key={one.id}>
                      <SeriesCard t={t} series={one} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t('None yet. Make a series to add videos of your own.')}</p>
              )}
            </Reorderable>
          </section>
          {others.length > 0 && (
            <section aria-labelledby="shared-with-you" className="mt-9 md:mt-13">
              <div className="mb-3.5 flex min-h-(--control) items-center md:mb-5">
                <h2 id="shared-with-you">{t('Shared with you')}</h2>
              </div>
              <ul className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
                {others.map((one) => (
                  <li key={one.id}>
                    <SeriesCard t={t} series={one} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}

function StillUnclear({ t, moments }: { t: T; moments: UnclearMoment[] }) {
  return (
    <section aria-labelledby="still-unclear">
      <Card className="h-full text-base [--card-spacing:--spacing(5.5)] max-md:[--card-spacing:--spacing(4.5)]">
        <CardContent>
          <div className="mb-1.5 flex min-h-(--control) items-center">
            <h2 id="still-unclear">{t('Still unclear')}</h2>
          </div>
          {moments.length ? (
            <ul className="divide-y">
              {moments.map(({ id, episodeId, episodeTitle, at, reason }) => (
                <li key={id}>
                  <Link
                    href={`/watch/${episodeId}?t=${rewatchFrom(at)}`}
                    className="group flex min-h-12 items-start gap-3.5 rounded-lg py-3"
                  >
                    <span className="min-w-11.5 shrink-0 font-semibold text-mark-ink tabular-nums">
                      {formatTime(at)}
                    </span>
                    <span className="min-w-0 wrap-anywhere">
                      <span className="line-clamp-2 leading-snug font-medium group-hover:text-brand-text">
                        {reason || t('No reason added')}
                      </span>
                      <span className="line-clamp-2 text-sm text-muted-foreground">{episodeTitle}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2.5 text-muted-foreground">
              {t("Nothing marked. Tap “Didn't get this” while watching to save a moment.")}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  )
}

function countOf(t: T, { episodes, onlyAudio }: SeriesSummary) {
  const count = episodes.length
  if (!count) return t('No episodes yet')
  const finished = episodes.filter((episode) => episode.finished).length
  const one = onlyAudio ? t('1 audio part') : t('1 episode')
  const many = onlyAudio ? t('{count} audio parts', { count }) : t('{count} episodes', { count })
  const what = count === 1 ? one : many
  return finished ? t('{what}, {count} finished', { what, count: finished }) : what
}

function SeriesCard({ t, series }: { t: T; series: SeriesSummary }) {
  const progress = seriesProgress(series.episodes)
  return (
    <Link
      href={`/series/${series.slug}`}
      className="group grid h-full grid-cols-[7.75rem_minmax(0,1fr)] items-center gap-3.5 overflow-hidden rounded-xl border bg-card p-3 transition-colors hover:border-ring md:flex md:flex-col md:items-stretch md:gap-0 md:p-0"
    >
      <div className="aspect-4/3 overflow-hidden rounded-lg md:aspect-16/9 md:rounded-none">
        <PictureOr url={series.coverUrl} id={series.id} />
      </div>
      <div className="md:p-4">
        <h3 className="mb-0.75 line-clamp-3 text-xl wrap-anywhere">{series.title}</h3>
        {series.sharer && <p className="text-sm wrap-anywhere">{t('by {name}', { name: series.sharer })}</p>}
        <p className="text-sm text-muted-foreground">{countOf(t, series)}</p>
        {progress !== null && (
          <Progress
            value={Math.round(progress * 100)}
            aria-label={t('Progress in {title}', { title: series.title })}
            className="mt-2.75"
          />
        )}
      </div>
    </Link>
  )
}
