'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { EpisodePage } from '@/server/watch'

const COUNTDOWN = 5

/** After the last second: on to the next episode by itself, unless someone says no. */
export function EndCard({
  next,
  series,
  waits,
}: Pick<EpisodePage, 'next' | 'series'> & {
  /** Something else comes first. */
  waits: boolean
}) {
  const router = useRouter()
  const [left, setLeft] = useState(COUNTDOWN)
  const [stopped, setStopped] = useState(false)
  const counting = !!next && !stopped && !waits
  const address = next ? `/watch/${next.id}` : `/series/${series.slug}`

  useEffect(() => {
    if (!counting) return
    if (left === 0) return router.push(address)
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [counting, left, router, address])

  const go = (
    <Button className="bg-white text-stage hover:bg-white/85" onClick={() => router.push(address)}>
      {next ? 'Play now' : 'Back to the series'}
    </Button>
  )
  return (
    <div className="absolute inset-0 grid content-end gap-3 bg-stage/90 p-4 text-white md:p-7">
      {/* Read out once. The seconds that follow are only for the eye. */}
      <div role="status">
        <p className="text-white/80">{next ? 'Next episode' : 'That was the last episode of'}</p>
        <p className="line-clamp-2 text-xl leading-tight font-semibold wrap-anywhere md:text-3xl">
          {next?.title ?? series.title}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {go}
        {counting && (
          <>
            <Button
              variant="ghost"
              className="text-white hover:bg-white/15 hover:text-white dark:hover:bg-white/15"
              onClick={() => setStopped(true)}
            >
              Cancel
            </Button>
            <span className="text-white/80 tabular-nums" aria-hidden="true">
              Starts in {left}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
