'use client'

import { useT } from '@/components/shell/words'
import { LoaderCircle, Play } from 'lucide-react'
import { useState, type ReactNode, type RefObject } from 'react'
import { Drawing } from '@/components/library/drawing'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { EpisodePage } from '@/server/watch'
import { EndCard } from './end-card'
import type { SessionState, WatchSession } from './session'
import { SKIP_SECONDS } from './shortcuts'
import { useTaps } from './use-taps'

/** The picture, and what is said on top of it. */
export function Stage({
  media,
  session,
  state,
  episode,
  asking,
  goTo,
  children,
  onTap,
}: {
  media: RefObject<HTMLDivElement | null>
  session: WatchSession
  state: SessionState
  episode: EpisodePage
  /** Someone is being asked what they learned. */
  asking: boolean
  /** For a downloaded copy: the way to another one, or to the list of them. */
  goTo?: (episodeId: string | null) => void
  /** Shown over the picture while it plays. */
  children?: ReactNode
  /** What a single tap does, if not play and pause: in full screen it shows the controls. */
  onTap?: () => void
}) {
  const t = useT()
  /** Shown for a moment: the skip of a double tap, or 2× while held. */
  const [sign, setSign] = useState<{ text: string; side: -1 | 0 | 1; key: number }>()
  const taps = useTaps({
    onTap: onTap ?? session.toggle,
    onSkip: (direction) => {
      session.skip(direction)
      setSign((before) => ({
        text: direction < 0 ? `−${SKIP_SECONDS}` : `+${SKIP_SECONDS}`,
        side: direction,
        key: (before?.key ?? 0) + 1,
      }))
    },
    onHold: (held) => {
      session.hold(held)
      setSign(held ? { text: '2×', side: 0, key: Date.now() } : undefined)
    },
  })
  const { status, over } = state
  const audio = episode.kind === 'audio'
  const waiting = status === 'loading' && !over
  return (
    <div className="relative -mx-4 aspect-video overflow-hidden bg-stage md:mx-0 md:rounded-2xl" data-status={status}>
      {(audio || !state.shown) &&
        (episode.posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- straight from storage, not through our own server
          <img src={episode.posterUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          audio && <Drawing id={episode.series.id} className="absolute inset-0" />
        ))}
      {/* Filled by the session. React must not touch what is inside. */}
      <div ref={media} className="absolute inset-0" />

      {over ? (
        <EndCard next={episode.next} series={episode.series} waits={asking} goTo={goTo} />
      ) : status === 'error' ? (
        <div
          role="alert"
          className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-stage/90 p-4 text-center text-white"
        >
          <p className="text-lg font-semibold">{t("This episode didn't load")}</p>
          <p className="max-w-[40ch] text-white/80">{state.message ?? t('Check your connection, then try again.')}</p>
          <Button className="bg-white text-stage hover:bg-white/85" onClick={() => void session.retry()}>
            {t('Try again')}
          </Button>
        </div>
      ) : (
        // For a mouse or a finger. The keyboard has the button below, and Space.
        <div className="absolute inset-0 cursor-pointer touch-manipulation select-none" {...taps}>
          {sign && (
            <span
              key={sign.key}
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute top-1/2 -translate-y-1/2 animate-out rounded-full bg-black/55 px-4 py-2 text-xl font-semibold text-white tabular-nums duration-700 fill-mode-forwards fade-out',
                sign.text === '2×' && 'top-4 translate-y-0 animate-none',
                sign.side < 0 ? 'left-[12%]' : sign.side > 0 ? 'right-[12%]' : 'left-1/2 -translate-x-1/2',
              )}
              onAnimationEnd={() => sign.text !== '2×' && setSign(undefined)}
            >
              {sign.text}
            </span>
          )}
          {waiting && (
            <span
              role="status"
              aria-label={t('Loading the episode')}
              className="absolute inset-0 grid animate-in place-items-center delay-300 duration-200 fill-mode-both fade-in"
            >
              <LoaderCircle className="size-11 animate-spin text-white drop-shadow-md motion-reduce:animate-none" />
            </span>
          )}
          {/* In full screen the controls over the picture have their own. */}
          {(status === 'paused' || status === 'idle') && !onTap && (
            <span
              aria-hidden="true"
              className="absolute bottom-3.5 left-4 grid size-14 place-items-center rounded-full bg-white text-stage shadow-raised md:bottom-5 md:left-5 md:size-19"
            >
              <Play className="ml-1 size-6 fill-current md:size-7.5" />
            </span>
          )}
          {children}
        </div>
      )}
    </div>
  )
}
