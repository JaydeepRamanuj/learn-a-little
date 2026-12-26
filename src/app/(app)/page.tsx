import { Plus } from 'lucide-react'
import Link from 'next/link'
import { ContinueWatching } from '@/components/library/continue'
import { Drawing } from '@/components/library/drawing'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { LogoMark } from '@/components/shell/logo'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Progress } from '@/components/ui/progress'
import { continueWatching, seriesProgress } from '@/lib/progress/rules'
import { listSeries, type SeriesSummary } from '@/server/library'
import { cn } from '@/lib/utils'
import { requirePerson } from '@/server/person'
import { reorderSeries } from '@/server/series'

export default async function LibraryPage() {
  await requirePerson()
  const series = await listSeries()
  const next = continueWatching(series)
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
      {next && <ContinueWatching {...next} />}
      {series.length === 0 ? (
        <Empty className="rounded-xl border border-dashed bg-card py-16">
          <EmptyHeader>
            <EmptyMedia>
              <LogoMark className="h-12 w-16" />
            </EmptyMedia>
            <EmptyTitle className="text-xl font-semibold">Your library is empty</EmptyTitle>
            <EmptyDescription className="text-base">
              Make a series, then add its episodes. They will be here, ready to continue where you stopped.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newSeries}</EmptyContent>
        </Empty>
      ) : (
        <section aria-labelledby="your-series">
          <Reorderable
            heading={<h2 id="your-series">Your series</h2>}
            action={newSeries}
            items={series.map(({ id, title }) => ({ id, title }))}
            save={reorderSeries}
          >
            <ul className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
              {series.map((one) => (
                <li key={one.id}>
                  <SeriesCard series={one} />
                </li>
              ))}
            </ul>
          </Reorderable>
        </section>
      )}
    </>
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
        <Drawing id={series.id} />
      </div>
      <div>
        <h3 className="mb-0.75 line-clamp-3 text-xl wrap-anywhere">{series.title}</h3>
        <p className="text-sm text-muted-foreground">{countOf(series)}</p>
        {progress !== null && (
          <Progress value={Math.round(progress * 100)} aria-label={`Progress in ${series.title}`} className="mt-2.75" />
        )}
      </div>
    </Link>
  )
}
