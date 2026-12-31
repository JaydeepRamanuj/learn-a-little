'use client'

import { useT } from '@/components/shell/words'
import { Plus, Upload } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { createContext, use, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { UploadQueue, type TargetSeries } from '@/lib/uploads/queue'
import { cn } from '@/lib/utils'
import { AddEpisodesDialog } from './add-episodes-dialog'
import { useRoomCheck } from './room'
import { browserSteps } from './steps'

const Uploads = createContext<{ open: () => void; left: number } | null>(null)

/** Opens the file picker for new episodes, as the Add episodes button does. */
export const useAddEpisodes = () => use(Uploads)!.open

/** Holds the uploads above the pages, so that they go on while someone looks around in the app. */
export function UploadsProvider({
  series,
  runsApp,
  mediaLimit,
  children,
}: {
  series: TargetSeries[]
  /** The largest video or recording that can be sent as it is. Larger ones are made smaller first. */
  mediaLimit: number
  /** The admin is asked before storage gets full, and told the laptop command for a file that is too large. */
  runsApp: boolean
  children: ReactNode
}) {
  const [queue] = useState(() => new UploadQueue(browserSteps, mediaLimit))
  const items = useSyncExternalStore(
    queue.subscribe,
    () => queue.items,
    () => queue.items,
  )
  const [open, setOpen] = useState(false)
  // Counts the times it was opened, so that each time starts fresh.
  const [visit, setVisit] = useState(0)
  const room = useRoomCheck(queue, () => setOpen(true), { asks: runsApp })
  const path = usePathname()
  const { busy } = queue

  useEffect(() => () => queue.stop(), [queue])

  useEffect(() => {
    if (!busy) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [busy])

  // Says how it ended to someone who closed the dialog.
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy && !open) {
      const failed = queue.items.filter((item) => item.status === 'failed').length
      const done = queue.items.filter((item) => item.status === 'done').length
      if (failed)
        toast.error(
          `${failed} ${failed === 1 ? "file wasn't" : "files weren't"} added. Open Add episodes to try again.`,
        )
      else if (done) toast.success(`${done} ${done === 1 ? 'episode' : 'episodes'} added`)
    }
    wasBusy.current = busy
  }, [busy, open, queue])

  const slug = /^\/series\/([^/]+)/.exec(path)?.[1]
  const here = series.find((one) => one.slug === slug) ?? (series.length === 1 ? series[0] : undefined)
  return (
    <Uploads
      value={{
        open() {
          if (!queue.busy) queue.clearDone()
          room.askAgain()
          setVisit(visit + 1)
          setOpen(true)
        },
        left: items.filter(({ status }) => ['waiting', 'sending', 'shrinking', 'saving'].includes(status)).length,
      }}
    >
      {children}
      <AddEpisodesDialog
        key={visit}
        open={open}
        onOpenChange={setOpen}
        series={series}
        here={here}
        queue={queue}
        items={items}
        room={room}
        runsApp={runsApp}
        mediaLimit={mediaLimit}
      />
    </Uploads>
  )
}

/** Opens the dialog. In the top bar it is only an icon on a phone, and shows how many files are still on their way. */
export function AddEpisodesButton({
  inTopBar = false,
  variant,
}: {
  inTopBar?: boolean
  variant?: 'default' | 'outline'
}) {
  const t = useT()
  const { open, left } = use(Uploads)!
  const busy = inTopBar && left > 0
  const label = busy ? t('{count} uploading', { count: left }) : t('Add episodes')
  return (
    <Button
      variant={variant}
      onClick={open}
      aria-label={busy ? t('Add episodes, {label}', { label }) : undefined}
      className={cn(inTopBar && 'max-md:min-w-(--control) max-md:px-2.5')}
    >
      {busy ? <Upload data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
      {busy && (
        <span className="tabular-nums md:hidden" aria-hidden="true">
          {left}
        </span>
      )}
      <span className={cn(inTopBar && 'max-md:sr-only')}>{label}</span>
      {inTopBar && !busy && <span aria-hidden="true" className="icon-label md:hidden!" data-label={t('Add')} />}
    </Button>
  )
}
