'use client'

import { useT } from '@/components/shell/words'
import { Camera, Maximize, NotebookPen, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatTime } from '@/lib/timeline'
import type { SessionState, WatchSession } from './session'
import { SKIP_SECONDS, SPEEDS } from './shortcuts'

const speedLabel = (speed: number) => `${speed}×`

export function Controls({
  session,
  state,
  onMark,
  onNote,
  onFull,
  onFrame,
  captions,
}: {
  session: WatchSession
  state: SessionState
  onMark: () => void
  /** On a phone, where the box for a note is in a sheet. */
  onNote?: () => void
  onFull: () => void
  /** Left out for audio, which has no picture. */
  onFrame?: () => void
  captions?: ReactNode
}) {
  const t = useT()
  const playing = state.status === 'playing' || (state.status === 'loading' && state.shown)
  const skipButton = (direction: 1 | -1) => {
    const Icon = direction > 0 ? RotateCw : RotateCcw
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={t(direction > 0 ? 'Forward {seconds} seconds' : 'Back {seconds} seconds', {
          seconds: SKIP_SECONDS,
        })}
        onClick={() => session.skip(direction)}
      >
        <span className="relative grid place-items-center">
          <Icon className="size-7.5" strokeWidth={1.6} />
          <span aria-hidden="true" className="absolute mt-0.5 text-[0.625rem] leading-none font-bold">
            {SKIP_SECONDS}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="icon-label"
          data-label={t(direction > 0 ? 'Ahead {seconds}s' : 'Back {seconds}s', { seconds: SKIP_SECONDS })}
        />
      </Button>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-0.5 md:gap-1.5">
      <Button
        size="icon-lg"
        className="rounded-full bg-foreground text-background hover:bg-foreground/85"
        aria-label={playing ? t('Pause') : t('Play')}
        onClick={session.toggle}
      >
        {playing ? <Pause className="size-5.5 fill-current" /> : <Play className="ml-0.5 size-5.5 fill-current" />}
        <span aria-hidden="true" className="icon-label" data-label={playing ? t('Pause') : t('Play')} />
      </Button>
      {skipButton(-1)}
      {skipButton(1)}
      <p className="mx-1 whitespace-nowrap tabular-nums md:mx-2">
        <span className="font-semibold">{formatTime(state.seconds)}</span>{' '}
        <span className="text-muted-foreground">/ {formatTime(state.duration)}</span>
      </p>
      <div className="ml-auto flex items-center">{captions}</div>
      <Button variant="ghost" size="icon" className="md:order-last" aria-label={t('Full screen')} onClick={onFull}>
        <Maximize />
      </Button>
      <Select value={state.rate} onValueChange={(speed) => speed !== null && session.setSpeed(speed)}>
        <SelectTrigger
          aria-label={t('Playback speed')}
          className="border-transparent font-semibold tabular-nums hover:bg-muted dark:bg-transparent"
        >
          <SelectValue>{speedLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false} side="top">
          {SPEEDS.map((speed) => (
            <SelectItem key={speed} value={speed} className="tabular-nums">
              {speedLabel(speed)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* On a phone these have a row of their own, with the larger one first. */}
      <div className="flex gap-1.5 max-md:mt-1.5 max-md:w-full">
        <Button variant="mark" className="max-md:flex-1 md:order-last" onClick={onMark}>
          {t("Didn't get this")}
        </Button>
        {onNote && (
          <Button variant="outline" onClick={onNote}>
            <NotebookPen data-icon="inline-start" />
            {t('Note')}
          </Button>
        )}
        {onFrame && (
          <Button
            variant="outline"
            className="max-md:w-12 max-md:px-0"
            aria-label={t('Save frame to notes')}
            disabled={!state.shown}
            onClick={onFrame}
          >
            <Camera />
            <span className="max-md:hidden">{t('Save frame')}</span>
            <span aria-hidden="true" className="icon-label md:hidden!" data-label={t('Frame')} />
          </Button>
        )}
      </div>
    </div>
  )
}
