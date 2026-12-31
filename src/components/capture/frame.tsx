'use client'

import { useT } from '@/components/shell/words'
import { useRef, useState } from 'react'
import { ImageViewer } from '@/components/materials/image-viewer'
import { Button } from '@/components/ui/button'
import type { FrameState } from '@/lib/capture/frames'

/** The picture of a note. Opens larger. */
export function Frame({
  url,
  time,
  state,
  onRetry,
}: {
  url: string
  time: string
  /** While it isn't saved yet. */
  state?: FrameState
  onRetry?: () => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <div className="pt-2.5">
      <Button
        ref={button}
        variant="ghost"
        className="block h-auto w-full max-w-80 overflow-hidden rounded-lg bg-stage p-0"
        aria-label={t('Open the picture at {time}', { time })}
        onClick={() => setOpen(true)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- straight from storage, not through our own server */}
        <img src={url} alt="" loading="lazy" className="aspect-video size-full object-contain" />
      </Button>
      <p role="status" className="text-sm text-muted-foreground not-empty:pt-1">
        {state?.status === 'sending' && t('Saving the picture…')}
        {state?.status === 'failed' && (state.message ?? 'The picture wasn’t saved.')}
      </p>
      {state?.status === 'failed' && (
        <Button variant="outline" className="mt-1" onClick={onRetry}>
          {t('Try again')}
        </Button>
      )}
      <ImageViewer
        title={t('Picture at {time}', { time })}
        url={url}
        open={open}
        onOpenChange={setOpen}
        returnFocusTo={button}
      />
    </div>
  )
}
