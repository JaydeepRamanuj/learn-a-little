import { Plus } from 'lucide-react'
import Link from 'next/link'
import { Drawing } from '@/components/library/drawing'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { LogoMark } from '@/components/shell/logo'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { listSeries, type SeriesSummary } from '@/server/library'
import { requirePerson } from '@/server/person'
import { reorderSeries } from '@/server/series'

export default async function LibraryPage() {
  await requirePerson()
  const series = await listSeries()
  const newSeries = (
    <SeriesDialog
      trigger={
        <Button variant={series.length ? 'outline' : 'default'}>
          <Plus data-icon="inline-start" />
          New series
        </Button>
      }
    />
  )
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1>Library</h1>
        {series.length > 0 && newSeries}
      </div>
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

function countOf({ episodeCount, onlyAudio }: SeriesSummary) {
  if (!episodeCount) return 'No episodes yet'
  const one = episodeCount === 1
  return `${episodeCount} ${onlyAudio ? (one ? 'audio part' : 'audio parts') : one ? 'episode' : 'episodes'}`
}

function SeriesCard({ series }: { series: SeriesSummary }) {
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
      </div>
    </Link>
  )
}
