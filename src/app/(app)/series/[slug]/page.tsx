import { ChevronLeft, Pencil, Play, Trash2 } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Drawing } from '@/components/library/drawing'
import { EpisodeMenu } from '@/components/library/episode-menu'
import { LearningStrip } from '@/components/library/learning-strip'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AddEpisodesButton } from '@/components/uploads/uploads'
import { nextInSeries } from '@/lib/progress/rules'
import { formatTime } from '@/lib/timeline'
import { reorderEpisodes } from '@/server/episodes'
import { getSeries, type EpisodeSummary } from '@/server/library'
import { requirePerson } from '@/server/person'
import { deleteSeries } from '@/server/series'

const seriesFor = cache(getSeries)

export async function generateMetadata({ params }: PageProps<'/series/[slug]'>): Promise<Metadata> {
  await requirePerson()
  return { title: (await seriesFor((await params).slug))?.title }
}

export default async function SeriesPage({ params }: PageProps<'/series/[slug]'>) {
  await requirePerson()
  const series = await seriesFor((await params).slug)
  if (!series) notFound()
  const { episodes } = series
  const next = nextInSeries(episodes)
  const what =
    episodes.length === 0
      ? 'It has no episodes yet.'
      : episodes.length === 1
        ? 'Its episode is deleted too, with the file, your progress and where it came from.'
        : `Its ${episodes.length} episodes are deleted too, with their files, your progress and where they came from.`
  return (
    <>
      <Link
        href="/"
        className="-mt-3.5 mb-2 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Library
      </Link>
      <div className="mb-6 grid items-center gap-4.5 md:mb-8 md:grid-cols-[18.75rem_minmax(0,1fr)] md:gap-8">
        <div className="aspect-16/8 overflow-hidden rounded-2xl md:aspect-16/10">
          <Drawing id={series.id} />
        </div>
        <div>
          <h1 className="wrap-anywhere">{series.title}</h1>
          {series.description && (
            <p className="mt-2.5 max-w-[56ch] wrap-anywhere whitespace-pre-line text-muted-foreground">
              {series.description}
            </p>
          )}
          <div className="mt-4.5 flex flex-wrap gap-2.5">
            {next && (
              <>
                <Link href={`/watch/${next.id}`} className={buttonVariants()}>
                  <Play data-icon="inline-start" className="fill-current" />
                  {next.position > 0 && !next.finished ? 'Resume' : 'Play'} episode {episodes.indexOf(next) + 1}
                </Link>
                <AddEpisodesButton variant="outline" />
              </>
            )}
            <SeriesDialog
              series={{ id: series.id, title: series.title, description: series.description }}
              trigger={
                <Button variant="outline">
                  <Pencil data-icon="inline-start" className="max-sm:hidden" />
                  Edit
                </Button>
              }
            />
            <DeleteDialog
              trigger={
                <Button variant="outline">
                  <Trash2 data-icon="inline-start" className="max-sm:hidden" />
                  Delete
                </Button>
              }
              title={`Delete “${series.title}”?`}
              action="Delete series"
              onDelete={deleteSeries.bind(null, series.id)}
            >
              {what} This can&apos;t be undone.
            </DeleteDialog>
          </div>
        </div>
      </div>
      <Tabs defaultValue="episodes">
        <TabsList variant="line">
          <TabsTrigger value="episodes">
            Episodes
            {episodes.length > 0 && (
              <span className="text-sm font-normal text-muted-foreground tabular-nums">{episodes.length}</span>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="episodes">
          {episodes.length === 0 ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyTitle className="text-xl font-semibold">No episodes yet</EmptyTitle>
                <EmptyDescription className="text-base">
                  Add videos or audio from this device. Several at once is fine.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <AddEpisodesButton />
              </EmptyContent>
            </Empty>
          ) : (
            <Reorderable
              items={episodes.map(({ id, title }) => ({ id, title }))}
              save={async (ids) => {
                'use server'
                return reorderEpisodes({ seriesId: series.id, ids })
              }}
            >
              <ol className="divide-y">
                {episodes.map((episode, index) => (
                  <EpisodeRow key={episode.id} episode={episode} number={index + 1} alone={episodes.length === 1} />
                ))}
              </ol>
            </Reorderable>
          )}
        </TabsContent>
      </Tabs>
    </>
  )
}

function EpisodeRow({ episode, number, alone }: { episode: EpisodeSummary; number: number; alone: boolean }) {
  const { id, title, duration, position, finished, posterUrl } = episode
  const watched = finished ? duration : position
  return (
    <li className="grid grid-cols-[5.75rem_minmax(0,1fr)_auto] items-start gap-x-3.25 gap-y-1 py-3.25 md:grid-cols-[7.5rem_minmax(0,1fr)_auto] md:items-center md:gap-x-4 lg:grid-cols-[8.25rem_minmax(0,1fr)_13.75rem_auto] lg:gap-x-5">
      {/* The title is the link people meet; this one only makes the picture work too. */}
      <Link
        href={`/watch/${id}`}
        tabIndex={-1}
        aria-hidden="true"
        className="row-span-2 block aspect-video overflow-hidden rounded-lg bg-muted lg:row-span-1"
      >
        {posterUrl ? (
          // Straight from storage: next/image would send it through our own server.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={posterUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <Drawing id={id} />
        )}
      </Link>
      <div className="min-w-0">
        <Link
          href={`/watch/${id}`}
          className="block rounded-sm py-3 text-[1.0625rem] leading-tight font-semibold wrap-anywhere hover:text-brand-text md:text-lg"
        >
          {number}. {title}
        </Link>
        <p className="-mt-2 text-sm text-muted-foreground tabular-nums">
          {finished ? 'Finished' : position > 0 ? `${formatTime(duration - position)} left` : formatTime(duration)}
        </p>
      </div>
      <div className="col-start-2 col-end-4 row-start-2 lg:col-start-3 lg:col-end-4 lg:row-start-1">
        <LearningStrip position={watched} duration={duration} />
      </div>
      <div className="col-start-3 row-start-1 lg:col-start-4">
        <EpisodeMenu episode={{ id, title, origin: episode.origin }} alone={alone} />
      </div>
    </li>
  )
}
