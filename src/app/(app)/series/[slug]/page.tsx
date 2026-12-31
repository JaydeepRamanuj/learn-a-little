import type { T } from '@/lib/i18n'
import { getT } from '@/server/words'
import { ChevronLeft, Download, Pencil, Play, Trash2 } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { EpisodeStrip, SeriesTabs } from '@/components/capture/series-capture'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Drawing } from '@/components/library/drawing'
import { EpisodeMenu } from '@/components/library/episode-menu'
import { Reorderable } from '@/components/library/reorder'
import { SeriesDialog } from '@/components/library/series-dialog'
import { ShareDialog } from '@/components/library/share-dialog'
import { DownloadStatus } from '@/components/offline/download'
import { TaggedRow, TagFilterBar, TagFilterProvider, TagList } from '@/components/tags/filter'
import { Button, buttonVariants } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { AddEpisodesButton } from '@/components/uploads/uploads'
import { nextInSeries } from '@/lib/progress/rules'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { askable } from '@/server/ask'
import { reorderEpisodes } from '@/server/episodes'
import { getSeries, type EpisodeSummary } from '@/server/library'
import { membersOf, wasShared } from '@/server/member-rows'
import { requirePerson } from '@/server/person'
import { deleteSeries } from '@/server/series'
import { listTags } from '@/server/tags'

const seriesFor = cache(getSeries)

export async function generateMetadata({ params }: PageProps<'/series/[slug]'>): Promise<Metadata> {
  await requirePerson()
  return { title: (await seriesFor((await params).slug))?.title }
}

export default async function SeriesPage({ params }: PageProps<'/series/[slug]'>) {
  const t = await getT()
  const person = await requirePerson()
  const [series, tags] = await Promise.all([params.then(({ slug }) => seriesFor(slug)), listTags()])
  if (!series) notFound()
  const { episodes, isOwn } = series
  const [canBeAsked, members, othersToo] = isOwn
    ? await Promise.all([askable(series.id), membersOf(series.id), wasShared(series.id)])
    : [undefined, [], false]
  const next = nextInSeries(episodes)
  const what =
    episodes.length === 0
      ? series.materials.length
        ? t('It has no episodes yet. Its materials are deleted too.')
        : t('It has no episodes yet.')
      : episodes.length === 1
        ? t(
            'Its episode is deleted too, with the file, its materials, your progress, your notes and where it came from.',
          )
        : t(
            'Its {count} episodes are deleted too, with their files, the materials, your progress, your notes and where they came from.',
            { count: episodes.length },
          )
  return (
    <>
      <Link
        href="/"
        className="-mt-3.5 mb-2 -ml-1 inline-flex min-h-(--control) items-center gap-1.5 rounded-lg px-1.5 font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        {t('Library')}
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
                  {t(next.position > 0 && !next.finished ? 'Resume episode {number}' : 'Play episode {number}', {
                    number: episodes.indexOf(next) + 1,
                  })}
                </Link>
                {isOwn && <AddEpisodesButton variant="outline" />}
              </>
            )}
            {isOwn && (
              <span className="simple-hide contents">
                <ShareDialog series={{ id: series.id, title: series.title }} members={members} />
              </span>
            )}
            <a
              href={`/api/export/${series.slug}`}
              download
              className={cn(buttonVariants({ variant: 'outline' }), 'simple-hide')}
            >
              <Download data-icon="inline-start" />
              {t('Export notes')}
            </a>
            {isOwn && (
              <>
                <SeriesDialog
                  series={{ id: series.id, title: series.title, description: series.description }}
                  trigger={
                    <Button variant="outline">
                      <Pencil data-icon="inline-start" className="max-sm:hidden" />
                      {t('Edit')}
                    </Button>
                  }
                />
                <DeleteDialog
                  trigger={
                    <Button variant="outline">
                      <Trash2 data-icon="inline-start" className="max-sm:hidden" />
                      {t('Delete')}
                    </Button>
                  }
                  title={t('Delete “{title}”?', { title: series.title })}
                  action={t('Delete series')}
                  onDelete={deleteSeries.bind(null, series.id)}
                >
                  {what}
                  {othersToo && ` ${t('So are the notes of the people you invited.')}`} {t("This can't be undone.")}
                </DeleteDialog>
              </>
            )}
          </div>
        </div>
      </div>
      <SeriesTabs
        personId={person.id}
        series={{ id: series.id, slug: series.slug }}
        episodes={episodes.map(({ id, title }) => ({ id, title }))}
        captured={series.captured}
        shown={series.shown}
        pictures={series.pictures}
        isOwn={isOwn}
        materials={series.materials}
        askable={canBeAsked}
      >
        {episodes.length === 0 ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyTitle className="text-xl font-semibold">{t('No episodes yet')}</EmptyTitle>
              <EmptyDescription className="text-base">
                {isOwn
                  ? t('Add videos or audio from this device. Several at once is fine.')
                  : t('They will be here when the owner adds them.')}
              </EmptyDescription>
            </EmptyHeader>
            {isOwn && (
              <EmptyContent>
                <AddEpisodesButton />
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <TagFilterProvider tags={isOwn ? tags : []} episodes={episodes.map(({ tags }) => ({ tags }))}>
            <Reorderable
              items={isOwn ? episodes.map(({ id, title }) => ({ id, title })) : []}
              save={async (ids) => {
                'use server'
                return reorderEpisodes({ seriesId: series.id, ids })
              }}
            >
              <TagFilterBar episodes={episodes.map(({ tags }) => ({ tags }))} />
              <ol className="divide-y rounded-xl border bg-card px-3 md:px-4">
                {episodes.map((episode, index) => (
                  <EpisodeRow
                    t={t}
                    key={episode.id}
                    episode={episode}
                    number={index + 1}
                    alone={episodes.length === 1}
                    series={series.title}
                    mayChange={isOwn}
                    othersToo={othersToo}
                  />
                ))}
              </ol>
            </Reorderable>
          </TagFilterProvider>
        )}
      </SeriesTabs>
    </>
  )
}

function EpisodeRow({
  t,
  episode,
  number,
  alone,
  series,
  mayChange,
  othersToo,
}: {
  t: T

  episode: EpisodeSummary
  number: number
  alone: boolean
  /** The title of its series. */
  series: string
  mayChange: boolean
  othersToo: boolean
}) {
  const { id, title, duration, position, finished, posterUrl, tags } = episode
  const watched = finished ? duration : position
  return (
    <TaggedRow
      episodeId={id}
      tags={tags}
      className="grid grid-cols-[5.75rem_minmax(0,1fr)_auto] items-start gap-x-3.25 gap-y-1 py-3.25 md:grid-cols-[7.5rem_minmax(0,1fr)_auto] md:items-center md:gap-x-4 lg:grid-cols-[8.25rem_minmax(0,1fr)_13.75rem_auto] lg:gap-x-5"
    >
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
          {finished
            ? t('Finished')
            : position > 0
              ? t('{time} left', { time: formatTime(duration - position) })
              : formatTime(duration)}
        </p>
        <TagList tags={tags} />
        <DownloadStatus id={id} />
      </div>
      <div className="col-start-2 col-end-4 row-start-2 lg:col-start-3 lg:col-end-4 lg:row-start-1">
        <EpisodeStrip id={id} position={watched} duration={duration} />
      </div>
      <div className="col-start-3 row-start-1 lg:col-start-4">
        <EpisodeMenu
          episode={{ id, title, bytes: episode.bytes, origin: episode.origin, tags }}
          series={series}
          alone={alone}
          mayChange={mayChange}
          othersToo={othersToo}
        />
      </div>
    </TaggedRow>
  )
}
