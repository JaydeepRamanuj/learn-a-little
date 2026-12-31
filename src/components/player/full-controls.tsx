'use client'

import { useT } from '@/components/shell/words'
import { Minimize, NotebookPen, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import type { SessionState, WatchSession } from './session'
import { nextSpeed, SKIP_SECONDS, SPEEDS } from './shortcuts'
import { Timeline } from './timeline'

/** How long the controls stay after the last tap, while playing. */
export const SHOWN_MS = 3000

/**
 * What a tap shows over the picture in full screen. They go after 3 seconds, and stay while paused, or while one of
 * them has a finger, the mouse or the focus.
 */
export function FullControls({
  session,
  state,
  shown,
  onShown,
  onMark,
  onNote,
  onLeave,
}: {
  session: WatchSession
  state: SessionState
  shown: boolean
  onShown: (shown: boolean) => void
  onMark: () => void
  onNote: () => void
  onLeave: () => void
}) {
  const t = useT()
  const bar = useRef<HTMLDivElement>(null)
  const playing = state.status === 'playing' || (state.status === 'loading' && state.shown)

  useEffect(() => {
    if (!shown || !playing) return
    let timer: ReturnType<typeof setTimeout>
    let pressed = false
    const wait = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        // Someone dragging the timeline, or going through the buttons with the keyboard.
        if (pressed || bar.current?.querySelector(':focus-visible')) return wait()
        onShown(false)
      }, SHOWN_MS)
    }
    const press = () => {
      pressed = true
      wait()
    }
    const release = () => {
      pressed = false
      wait()
    }
    wait()
    const element = bar.current
    element?.addEventListener('pointerdown', press)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    element?.addEventListener('keydown', wait)
    return () => {
      clearTimeout(timer)
      element?.removeEventListener('pointerdown', press)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      element?.removeEventListener('keydown', wait)
    }
  }, [shown, playing, onShown])

  if (!shown) return null
  const round = 'size-13 rounded-full text-white hover:bg-white/15 hover:text-white'
  return (
    <div
      ref={bar}
      data-full-controls=""
      className={cn(
        'pointer-events-none absolute inset-0 flex animate-in flex-col justify-between bg-linear-to-b from-black/55 via-transparent to-black/70 text-white duration-200 fade-in',
      )}
    >
      <div className="pointer-events-none flex justify-end p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] *:pointer-events-auto">
        <Button variant="ghost" size="icon" className={round} aria-label={t('Leave full screen')} onClick={onLeave}>
          <Minimize className="size-6" />
        </Button>
      </div>
      <div className="pointer-events-none flex items-center justify-center gap-6 *:pointer-events-auto">
        <Button
          variant="ghost"
          size="icon"
          className={cn(round, 'relative')}
          aria-label={t('Back {seconds} seconds', { seconds: SKIP_SECONDS })}
          onClick={() => session.skip(-1)}
        >
          <RotateCcw className="size-9" strokeWidth={1.5} />
          <span aria-hidden="true" className="absolute mt-0.5 text-xs leading-none font-bold">
            {SKIP_SECONDS}
          </span>
        </Button>
        <Button
          size="icon"
          className="size-16 rounded-full bg-white text-stage hover:bg-white/85"
          aria-label={playing ? t('Pause') : t('Play')}
          onClick={session.toggle}
        >
          {playing ? <Pause className="size-7 fill-current" /> : <Play className="ml-1 size-7 fill-current" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(round, 'relative')}
          aria-label={t('Forward {seconds} seconds', { seconds: SKIP_SECONDS })}
          onClick={() => session.skip(1)}
        >
          <RotateCw className="size-9" strokeWidth={1.5} />
          <span aria-hidden="true" className="absolute mt-0.5 text-xs leading-none font-bold">
            {SKIP_SECONDS}
          </span>
        </Button>
      </div>
      <div className="pointer-events-auto px-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] [--color-background:black] [--color-foreground:white]">
        <Timeline seconds={state.seconds} duration={state.duration} onSeek={session.seek} />
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto whitespace-nowrap tabular-nums">
            <span className="font-semibold">{formatTime(state.seconds)}</span>{' '}
            <span className="text-white/75">/ {formatTime(state.duration)}</span>
          </p>
          <Button
            variant="ghost"
            className="font-semibold text-white tabular-nums hover:bg-white/15 hover:text-white"
            aria-label={t('Speed {rate}×. Press for the next one', { rate: state.rate })}
            onClick={() => {
              const at = SPEEDS.indexOf(state.rate)
              session.setSpeed(at === SPEEDS.length - 1 ? SPEEDS[0]! : nextSpeed(state.rate, 1))
            }}
          >
            {state.rate}×
          </Button>
          <Button variant="ghost" className="text-white hover:bg-white/15 hover:text-white" onClick={onNote}>
            <NotebookPen data-icon="inline-start" />
            {t('Note')}
          </Button>
          <Button variant="mark" onClick={onMark}>
            {t("Didn't get this")}
          </Button>
        </div>
      </div>
    </div>
  )
}
