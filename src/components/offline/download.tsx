'use client'

import { CircleCheck, CloudAlert } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import type { Wanted } from '@/lib/offline/downloads'
import { formatSize } from '@/lib/uploads/size'
import { freeSpace } from './device'
import { useDevice, useDownloads } from './on-device'

export const useDownload = (id: string) => useDownloads().find((one) => one.id === id)

/** Says how it is with the download of an episode. Nothing when there is none. */
export function DownloadStatus({ id }: { id: string }) {
  const { downloads } = useDevice()
  const download = useDownload(id)
  if (!download) return null
  const { status, title, bytes, done = 0, message } = download
  const again = () => void downloads.start(download)
  if (status === 'kept')
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CircleCheck className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
        On this device
      </p>
    )
  if (status === 'waiting' || status === 'loading') {
    const percent = bytes ? Math.min(100, Math.floor((done / bytes) * 100)) : 0
    return (
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground tabular-nums">
            {status === 'waiting' ? 'Waiting to download' : `Downloading, ${percent}%`}
          </p>
          <Progress value={percent} aria-label={`Download of ${title}`} className="mt-1.5" />
        </div>
        <Button
          variant="ghost"
          className="px-3 text-sm"
          aria-label={`Cancel the download of ${title}`}
          onClick={() => downloads.cancel(id)}
        >
          Cancel
        </Button>
      </div>
    )
  }
  const lost = status === 'lost'
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <p role={lost ? undefined : 'alert'} className="flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground">
        <CloudAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {lost ? 'Removed by the browser' : message}
      </p>
      <Button
        variant="ghost"
        className="-ml-2 px-2 text-sm text-brand-text hover:text-brand-text"
        aria-label={`Download ${title} ${lost ? 'again' : ', try again'}`}
        onClick={again}
      >
        {lost ? 'Download again' : 'Try again'}
      </Button>
    </div>
  )
}

/** Says the size before anything is fetched: it takes room here, and streaming counts for the storage plan. */
export function DownloadDialog({
  episode,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  episode: Wanted
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: RefObject<HTMLElement | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle className="wrap-anywhere">Download “{episode.title}”?</DialogTitle>
        <Choice episode={episode} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** Made anew each time the dialog opens, so that it asks for the free space again. */
function Choice({ episode, onDone }: { episode: Wanted; onDone: () => void }) {
  const { downloads } = useDevice()
  const [free, setFree] = useState<number | null>(null)
  useEffect(() => {
    let gone = false
    void freeSpace().then((bytes) => !gone && setFree(bytes))
    return () => void (gone = true)
  }, [])
  const fits = free === null || free > episode.bytes
  return (
    <>
      <DialogDescription>
        It takes {formatSize(episode.bytes)} on this device, and then plays without a connection. The download counts as
        streaming in your storage plan.
      </DialogDescription>
      {/* Its place is there from the start, so that the buttons don't move. */}
      <p role="status" className="min-h-6">
        {free !== null &&
          (fits
            ? `${formatSize(free)} is free for this app.`
            : `Only ${formatSize(free)} is free for this app. Remove other downloads or files first.`)}
      </p>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button
          disabled={!fits}
          onClick={() => {
            void downloads.start(episode)
            onDone()
          }}
        >
          Download
        </Button>
      </DialogFooter>
    </>
  )
}
