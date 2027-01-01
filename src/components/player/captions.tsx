'use client'

import { useT } from '@/components/shell/words'
import { Captions as CaptionsIcon, CaptionsOff } from 'lucide-react'
import { Component, Suspense, use, type ReactNode } from 'react'
import type { Lines } from '@/components/transcript/transcript'
import { Button } from '@/components/ui/button'
import { captionAt } from '@/lib/transcript/segments'

/** What is said right now, over the video. */
export function Caption({ lines, seconds }: { lines: Lines; seconds: number }) {
  return (
    <Quietly fallback={null}>
      <Suspense fallback={null}>
        <Said lines={lines} seconds={seconds} />
      </Suspense>
    </Quietly>
  )
}

function Said({ lines, seconds }: { lines: Lines; seconds: number }) {
  const read = use(lines)
  const said = read.ok ? captionAt(read.data, seconds) : null
  if (!said) return null
  return (
    <p
      data-testid="caption"
      className="pointer-events-none absolute bottom-2.5 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-md bg-black/80 px-3 py-1 text-center text-base leading-snug text-white md:text-lg"
    >
      {said}
    </p>
  )
}

/** Turns captions on and off. For an episode that nothing was written down for, it says so. */
export function CaptionButton({ lines, on, onToggle }: { lines: Lines; on: boolean; onToggle: () => void }) {
  return (
    <Quietly fallback={null}>
      <Suspense fallback={null}>
        <Toggle lines={lines} on={on} onToggle={onToggle} />
      </Suspense>
    </Quietly>
  )
}

function Toggle({ lines, on, onToggle }: { lines: Lines; on: boolean; onToggle: () => void }) {
  const t = useT()
  const read = use(lines)
  const none = !read.ok || read.data.length === 0
  return (
    <Button
      variant="ghost"
      size="icon"
      disabled={none}
      aria-label={none ? t('No captions for this video') : t('Captions')}
      aria-pressed={none ? undefined : on}
      className={on && !none ? 'bg-brand-soft text-brand-text' : undefined}
      onClick={onToggle}
    >
      {on && !none ? <CaptionsIcon /> : <CaptionsOff />}
      <span aria-hidden="true" className="icon-label" data-label={on && !none ? t('Captions on') : t('Captions off')} />
    </Button>
  )
}

/** The video plays on when what is said can't be read. */
class Quietly extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
