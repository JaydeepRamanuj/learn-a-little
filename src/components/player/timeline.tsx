'use client'

import { useT } from '@/components/shell/words'
import { useEffect, useState } from 'react'
import { Slider } from '@/components/ui/slider'
import { formatTime } from '@/lib/timeline'

/** Moves the video once, when the finger lets go: every step on the way would be another piece to download. */
export function Timeline({
  seconds,
  duration,
  onSeek,
  children,
}: {
  seconds: number
  duration: number
  onSeek: (seconds: number) => void
  /** What stands along it. */
  children?: React.ReactNode
}) {
  const t = useT()
  const [held, setHeld] = useState<number>()

  useEffect(() => {
    if (held === undefined) return
    // Letting go where it began, or losing the finger to a call, commits nothing.
    const release = () => setTimeout(() => setHeld(undefined))
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [held])

  const shown = held ?? Math.min(seconds, duration)
  return (
    <div className="relative">
      <Slider
        min={0}
        max={duration}
        step={0.1}
        largeStep={60}
        value={shown}
        onValueChange={(value) => setHeld(value as number)}
        onValueCommitted={(value) => {
          setHeld(undefined)
          onSeek(value as number)
        }}
        thumbAlignment="center"
        thumbProps={{
          'aria-label': t('Position'),
          getAriaValueText: (_, value) => `${formatTime(value)} of ${formatTime(duration)}`,
        }}
        className="py-1 md:py-2"
      />
      {children}
      {held !== undefined && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-5 -translate-x-1/2 rounded-md bg-foreground px-2 py-0.5 text-sm font-semibold text-background tabular-nums"
          style={{ left: `clamp(1.75rem, ${(shown / duration) * 100}%, calc(100% - 1.75rem))` }}
        >
          {formatTime(shown)}
        </span>
      )}
    </div>
  )
}
