import { Plus } from 'lucide-react'
import Link from 'next/link'
import { rewatchFrom } from '@/lib/capture/items'
import { ContinueWatching } from '@/components/library/continue'
import { PictureOr } from '@/components/library/drawing'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { WeeklyGoal } from '@/components/library/weekly-goal'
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
import { capturedIn, latestUnclear, type UnclearMoment } from '@/server/capture'
import { currentSettings, requirePerson } from '@/server/person'
import { dueQuestions, nextDueOn, today } from '@/server/questions'
import { reorderSeries } from '@/server/series'
import { secondsThisWeek } from '@/server/week'

export default async function LibraryPage() {
  const person = await requirePerson()
  const series = await listSeries()
  const next = continueWatching(series)
  const own = series.filter(({ isOwn }) => isOwn)
  const others = series.filter(({ isOwn }) => !isOwn)
  const [captured, unclear, due, dueNext, day, week, { weeklyGoalMinutes }] = await Promise.all([
    next ? capturedIn(next.episode.id, person.id) : [],
    latestUnclear(),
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
          className={cn(series.length && 'max-sm:w-11 max-sm:px-0 max-sm:has-data-[icon=inline-start]:pl-0')}
        >
          <Plus data-icon="inline-start" />
          <span className={cn(series.length && 'max-sm:sr-only')}>New series</span>
        </Button>
      }
    />
  )
  return (
    <>
      {/* What to continue with says enough to the eye. */}
      <h1 className={next ? 'sr-only' : 'mb-6'}>Library</h1>
      {next && <ContinueWatching {...next} captured={captured} />}
      {series.some(({ episodes }) => episodes.length > 0) && (
        <div className="mb-9 grid gap-3.5 md:mb-13 md:grid-cols-2 md:gap-5">
          <DueForReview questions={due} nextDueOn={dueNext} today={day} />
          <StillUnclear moments={unclear} />
        </div>
      )}
      <InstallCard />
      {series.length === 0 ? (
        <Empty className="rounded-xl border border-dashed bg-card py-16">
          <EmptyHeader>
            <EmptyMedia>
              <LogoMark className="h-12 w-16" />
            </EmptyMedia>
            <EmptyTitle className="text-xl font-semibold">Your library is empty</EmptyTitle>
            <EmptyDescription className="text-base">
              Make a series, then add its episodes. They will be here, ready to continue where you stopped. Or find one
              that others shared in Discover.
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
              heading={<h2 id="your-series">Your series</h2>}
              action={newSeries}
              items={own.map(({ id, title }) => ({ id, title }))}
              save={reorderSeries}
            >
              {own.length ? (
                <ul className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
                  {own.map((one) => (
                    <li key={one.id}>
                      <SeriesCard series={one} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">None yet. Make a series to add videos of your own.</p>
              )}
            </Reorderable>
          </section>
          {others.length > 0 && (
            <section aria-labelledby="shared-with-you" className="mt-9 md:mt-13">
              <div className="mb-3.5 flex min-h-11 items-center md:mb-5">
                <h2 id="shared-with-you">Shared with you</h2>
              </div>
              <ul className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
                {others.map((one) => (
                  <li key={one.id}>
                    <SeriesCard series={one} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {series.some(({ episodes }) => episodes.length > 0) && <WeeklyGoal seconds={week} goal={weeklyGoalMinutes} />}
    </>
  )
}

function StillUnclear({ moments }: { moments: UnclearMoment[] }) {
  return (
    <section aria-labelledby="still-unclear">
      <Card className="h-full text-base [--card-spacing:--spacing(5.5)] max-md:[--card-spacing:--spacing(4.5)]">
        <CardContent>
          <div className="mb-1.5 flex min-h-11 items-center">
            <h2 id="still-unclear">Still unclear</h2>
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
                        {reason || 'No reason added'}
                      </span>
                      <span className="line-clamp-2 text-sm text-muted-foreground">{episodeTitle}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2.5 text-muted-foreground">
              Nothing marked. Tap “Didn&apos;t get this” while watching to save a moment.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  )
}

function countOf({ episodes, onlyAudio }: SeriesSummary) {
  const count = episodes.length
  if (!count) return 'No episodes yet'
  const finished = episodes.filter((episode) => episode.finished).length
  const what = onlyAudio ? (count === 1 ? 'audio part' : 'audio parts') : count === 1 ? 'episode' : 'episodes'
  return `${count} ${what}${finished ? `, ${finished} finished` : ''}`
}

function SeriesCard({ series }: { series: SeriesSummary }) {
  const progress = seriesProgress(series.episodes)
  return (
    <Link
      href={`/series/${series.slug}`}
      className="group grid grid-cols-[7.75rem_minmax(0,1fr)] items-center gap-3.75 rounded-xl md:block"
    >
      <div className="aspect-4/3 overflow-hidden rounded-xl transition-transform duration-200 md:mb-3.25 md:aspect-16/10 md:group-hover:-translate-y-1">
        <PictureOr url={series.coverUrl} id={series.id} />
      </div>
      <div>
        <h3 className="mb-0.75 line-clamp-3 text-xl wrap-anywhere">{series.title}</h3>
        {series.sharer && <p className="text-sm wrap-anywhere">by {series.sharer}</p>}
        <p className="text-sm text-muted-foreground">{countOf(series)}</p>
        {progress !== null && (
          <Progress value={Math.round(progress * 100)} aria-label={`Progress in ${series.title}`} className="mt-2.75" />
        )}
      </div>
    </Link>
  )
}
