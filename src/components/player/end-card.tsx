'use client'

import { useT } from '@/components/shell/words'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { EpisodePage } from '@/server/watch'

const COUNTDOWN = 5

/** After the last second: on to the next episode by itself, unless someone says no. */
export function EndCard({
  next,
  series,
  waits,
  goTo,
}: Pick<EpisodePage, 'next' | 'series'> & {
  /** Something else comes first. */
  waits: boolean
  goTo?: (episodeId: string | null) => void
}) {
  const t = useT()
  const router = useRouter()
  const [left, setLeft] = useState(COUNTDOWN)
  const [stopped, setStopped] = useState(false)
  const counting = !!next && !stopped && !waits
  const nextId = next?.id ?? null
  const goOn = useCallback(() => {
    if (goTo) goTo(nextId)
    else router.push(nextId ? `/watch/${nextId}` : `/series/${series.slug}`)
  }, [goTo, router, nextId, series.slug])

  useEffect(() => {
    if (!counting) return
    if (left === 0) return goOn()
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [counting, left, goOn])

  const go = (
    <Button className="bg-white text-stage hover:bg-white/85" onClick={goOn}>
      {next ? t('Play now') : goTo ? t('Back to downloads') : t('Back to the series')}
    </Button>
  )
  return (
    <div className="absolute inset-0 grid content-end gap-3 bg-stage/90 p-4 text-white md:p-7">
      {/* Read out once. The seconds that follow are only for the eye. */}
      <div role="status">
        <p className="text-white/80">{next ? t('Next episode') : 'That was the last episode of'}</p>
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
              {t('Cancel')}
            </Button>
            <span className="text-white/80 tabular-nums" aria-hidden="true">
              {t('Starts in {seconds}', { seconds: left })}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
