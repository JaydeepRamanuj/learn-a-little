import { Play } from 'lucide-react'
import Link from 'next/link'
import { Drawing } from '@/components/library/drawing'
import { LearningStrip } from '@/components/library/learning-strip'
import { buttonVariants } from '@/components/ui/button'
import { formatTime } from '@/lib/timeline'
import type { SeriesSummary } from '@/server/library'

/** The one thing to do next, in one tap. */
export function ContinueWatching({
  series,
  episode,
  number,
}: {
  series: SeriesSummary
  episode: SeriesSummary['episodes'][number]
  number: number
}) {
  const { id, title, position, duration, posterUrl } = episode
  const address = `/watch/${id}`
  const started = position > 0
  return (
    <section
      aria-labelledby="continue"
      className="mb-9 grid items-center gap-5.5 md:mb-13 md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:gap-10"
    >
      {/* The button is the link people meet; this one only makes the picture work too. */}
      <Link
        href={address}
        tabIndex={-1}
        aria-hidden="true"
        className="group relative block aspect-video overflow-hidden rounded-2xl bg-stage shadow-raised"
      >
        {posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- straight from storage, not through our own server
          <img src={posterUrl} alt="" className="size-full object-cover" />
        ) : (
          <Drawing id={id} />
        )}
        <span className="absolute bottom-4 left-4 grid size-14 place-items-center rounded-full bg-white text-stage transition-transform duration-200 group-hover:scale-108 motion-reduce:transition-none md:bottom-5.5 md:left-5.5 md:size-16">
          <Play className="ml-0.75 size-6.5 fill-current" />
        </span>
      </Link>
      <div className="min-w-0">
        <p className="wrap-anywhere text-muted-foreground">
          {series.title}, episode {number}
        </p>
        <h2 id="continue" className="mt-2 mb-3.5 text-[clamp(1.875rem,5vw,2.75rem)] wrap-anywhere">
          {title}
        </h2>
        <LearningStrip position={position} duration={duration} />
        <p className="mt-1 mb-5.5 text-muted-foreground tabular-nums">
          {started ? `${formatTime(position)} of ${formatTime(duration)}` : formatTime(duration)}
        </p>
        <Link href={address} className={buttonVariants()}>
          <Play data-icon="inline-start" className="fill-current" />
          {started ? 'Resume' : 'Start'}
        </Link>
      </div>
    </section>
  )
}
