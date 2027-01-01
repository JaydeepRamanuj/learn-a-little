'use client'

import { useT } from '@/components/shell/words'
import { RotateCw, TriangleAlert, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useSave } from '@/hooks/use-save'
import { ACCEPT, mediaKindOf } from '@/lib/uploads/files'
import { SPLIT_UP_TO, type CannotShrinkReason } from '@/lib/uploads/plan'
import type { QueueItem, TargetSeries, UploadQueue } from '@/lib/uploads/queue'
import { formatCredits, formatMegabytes } from '@/lib/uploads/size'
import { cn } from '@/lib/utils'
import { createSeries } from '@/server/series'
import type { Held, RoomCheck } from './room'

const NEW = 'new'

export function AddEpisodesDialog({
  open,
  onOpenChange,
  series,
  here,
  queue,
  items,
  room,
  runsApp,
  mediaLimit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  series: TargetSeries[]
  /** The series to start with. */
  here: TargetSeries | undefined
  queue: UploadQueue
  items: readonly QueueItem[]
  room: RoomCheck
  runsApp: boolean
  mediaLimit: number
}) {
  const t = useT()
  const [target, setTarget] = useState<TargetSeries | typeof NEW | undefined>(here ?? (series.length ? undefined : NEW))
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const ready = target && target !== NEW ? target : undefined
  // One that was just made may not be in the list yet.
  const choices = ready && !series.some((one) => one.id === ready.id) ? [...series, ready] : series

  const add = (files: FileList | null) => {
    if (files?.length && ready) room.add([...files], ready)
  }
  const done = items.filter((item) => item.status === 'done').length
  const sendable = items.filter((item) => !['too-large', 'refused', 'large'].includes(item.status)).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // Also outside the box below, or the browser would leave the app to open the file.
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          add(event.dataTransfer.files)
        }}
      >
        <DialogTitle>Add episodes</DialogTitle>
        <div>
          <h3 id="add-to" className="mb-2 text-base">
            Add to
          </h3>
          <ToggleGroup
            aria-labelledby="add-to"
            variant="outline"
            className="-m-1 max-h-55 w-[calc(100%+0.5rem)] flex-wrap overflow-y-auto p-1"
            value={target ? [target === NEW ? NEW : target.id] : []}
            onValueChange={([id]) => {
              // Pressing the chosen one again keeps it.
              if (id) setTarget(id === NEW ? NEW : choices.find((one) => one.id === id))
            }}
          >
            {choices.map((one) => (
              <ToggleGroupItem key={one.id} value={one.id} className="max-w-full shrink">
                <span className="truncate">{one.title}</span>
              </ToggleGroupItem>
            ))}
            <ToggleGroupItem value={NEW}>{t('New series')}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {target === NEW ? (
          <NewSeries onMade={setTarget} />
        ) : (
          <Button
            variant="outline"
            disabled={!ready}
            onClick={() => picker.current?.click()}
            className={cn(
              'h-auto w-full flex-col gap-0 rounded-xl border-2 border-dashed bg-transparent p-6 whitespace-normal hover:border-primary hover:bg-transparent',
              over && ready && 'border-primary bg-brand-soft',
            )}
          >
            <Upload className="mb-2 size-6.5 text-brand-text" />
            Choose videos or audio
            <span className="text-sm font-normal text-muted-foreground">
              {ready
                ? `Or drop them here. Over ${formatMegabytes(mediaLimit)}, they are added in parts`
                : 'Choose a series first'}
            </span>
          </Button>
        )}
        <Input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Videos or audio"
          className="hidden"
          onChange={(event) => {
            add(event.target.files)
            // So that the same file can be chosen again.
            event.target.value = ''
          }}
        />
        {room.checking && (
          <p role="status" className="text-sm text-muted-foreground">
            Checking how much room is left…
          </p>
        )}
        {room.held && <LittleRoom held={room.held} onAnswer={room.answer} />}
        {items.length > 0 && (
          <ul aria-label="Files" className="divide-y">
            {items.map((item) => (
              <QueueRow
                key={item.id}
                item={item}
                queue={queue}
                showSeries={items.some((other) => other.series.id !== item.series.id)}
                runsApp={runsApp}
                mediaLimit={mediaLimit}
              />
            ))}
          </ul>
        )}
        <p role="status" className="sr-only">
          {sendable > 0 && `${done} of ${sendable} added`}
        </p>
        <DialogFooter>
          {queue.busy && (
            <p className="mr-auto self-center text-sm text-muted-foreground">
              {items.some((item) => item.status === 'shrinking')
                ? 'You can close this and look around. Keep this tab open until it is done: a large file is made into parts here, in this tab.'
                : 'You can close this and look around. Keep the app open until it is done.'}
            </p>
          )}
          <DialogClose render={<Button variant="outline" />}>{t('Close')}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Asks before storage gets nearly full. Nothing was sent yet. */
function LittleRoom({ held, onAnswer }: { held: Held; onAnswer: (upload: boolean) => void }) {
  const count = held.batches.reduce((sum, { files }) => sum + files.length, 0)
  return (
    <Alert variant="destructive" className="border-destructive/30 bg-destructive-soft">
      <TriangleAlert />
      <AlertTitle>{held.full ? 'This doesn’t fit in your storage' : 'Storage is getting full'}</AlertTitle>
      <AlertDescription className="text-destructive">
        With {count === 1 ? 'this file' : `these ${count} files`}, about {formatCredits(held.credits)} of{' '}
        {formatCredits(held.limit)} credits are used. Once all are used, videos may stop playing.
      </AlertDescription>
      <div className="col-start-2 mt-2.5 mb-1 flex flex-wrap gap-2">
        <Button variant="outline" className="text-foreground" onClick={() => onAnswer(false)}>
          Don&rsquo;t upload
        </Button>
        <Button variant="outline" className="text-foreground" onClick={() => onAnswer(true)}>
          Upload anyway
        </Button>
      </div>
    </Alert>
  )
}

function NewSeries({ onMade }: { onMade: (series: TargetSeries) => void }) {
  const { save, pending, message } = useSave()
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const title = String(new FormData(event.currentTarget).get('title')).trim()
        save(
          () => createSeries({ title, description: '' }),
          (made) => onMade({ ...made, title }),
        )
      }}
      className="flex flex-col gap-3"
    >
      <FormMessage>{message}</FormMessage>
      <Field>
        <FieldLabel htmlFor="new-series" className="text-base font-semibold">
          Title of the new series
        </FieldLabel>
        <div className="flex gap-2">
          <Input id="new-series" name="title" maxLength={300} required autoComplete="off" />
          <Button type="submit" pending={pending}>
            Create
          </Button>
        </div>
      </Field>
    </form>
  )
}

/** Why this browser couldn't split a file or make it smaller. */
function cannotSay(reason: CannotShrinkReason | undefined, what: string) {
  switch (reason) {
    case 'needs-converting':
      return `This ${what} can’t be split as it is: it has to be converted to play everywhere.`
    case 'cannot-cut':
      return `This ${what} can’t be cut into small enough parts as it is.`
    case 'unreadable':
      return `This browser can’t read this ${what}.`
    case 'would-lose-picture':
      return 'This browser can’t make the picture of this video smaller. It would be left out.'
    case 'would-lose-sound':
      return `This browser can’t make the sound of this ${what} smaller. It would be left out.`
    default:
      return `This browser can’t make a ${what} smaller.`
  }
}

function stateOf(item: QueueItem): string {
  switch (item.status) {
    case 'waiting':
      return `Waiting, ${formatMegabytes(item.bytes)}`
    case 'sending':
    case 'shrinking':
      return `${Math.floor(item.progress * 100)}%`
    case 'saving':
      return 'Saving…'
    case 'done':
      return 'Added'
    case 'failed':
      return 'Not added'
    case 'large':
      return formatMegabytes(item.bytes)
    case 'too-large':
      return 'Not added'
    case 'refused':
      return 'Not added'
  }
}

function QueueRow({
  item,
  queue,
  showSeries,
  runsApp,
  mediaLimit,
}: {
  item: QueueItem
  queue: UploadQueue
  showSeries: boolean
  runsApp: boolean
  mediaLimit: number
}) {
  const t = useT()
  const { status, step } = item
  const underway = status === 'waiting' || status === 'sending' || status === 'shrinking'
  const what = mediaKindOf(item.name, '')?.kind === 'audio' ? 'recording' : 'video'
  // The button that was pressed goes away; this one stays.
  const cancel = useRef<HTMLButtonElement>(null)
  const command = `pnpm ingest ./downloads --series ${item.series.slug}`
  return (
    <li className="py-2" aria-label={item.name}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-medium wrap-anywhere">{item.name}</p>
          {showSeries && <p className="truncate text-sm text-muted-foreground">{item.series.title}</p>}
        </div>
        <span
          className={cn(
            'shrink-0 rounded-md px-2 py-0.5 text-sm whitespace-nowrap text-muted-foreground tabular-nums',
            status === 'done' && 'bg-good-soft text-good',
            (status === 'failed' || status === 'refused' || status === 'too-large') &&
              'bg-destructive-soft text-destructive',
          )}
        >
          {stateOf(item)}
        </span>
        {status === 'failed' && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Try ${item.name} again`}
            onClick={() => queue.retry(item.id)}
          >
            <RotateCw />
            <span aria-hidden="true" className="icon-label" data-label={t('Retry')} />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          ref={cancel}
          disabled={status === 'saving'}
          aria-label={underway ? `Cancel ${item.name}` : `Take ${item.name} off this list`}
          onClick={() => queue.remove(item.id)}
        >
          <X />
          <span aria-hidden="true" className="icon-label" data-label={t('Cancel')} />
        </Button>
      </div>
      {status === 'sending' && (
        <Progress value={item.progress * 100} aria-label={`${item.name}, sent`} className="mt-1" />
      )}
      {status === 'shrinking' && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {step
              ? `${step.doing === 'sending' ? 'Sending' : item.splitting ? 'Splitting off' : 'Making'} part ${step.part} of ${step.parts}`
              : 'Starting…'}
          </p>
          <Progress value={item.progress * 100} aria-label={`${item.name}, done`} className="mt-1" />
        </>
      )}
      {status === 'large' && (
        <div className="mt-1 flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">
            {item.cannot ? cannotSay(item.cannot, what) : `Over ${formatMegabytes(mediaLimit * SPLIT_UP_TO)}.`} It can
            be made smaller here, in parts. That loses some quality and takes a while, about a third of its length on a
            fast computer, and this tab has to stay open until it is done.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              cancel.current?.focus()
              queue.shrink(item.id)
            }}
          >
            Make it smaller
          </Button>
        </div>
      )}
      {item.message && <p className="mt-1 text-sm text-destructive">{item.message}</p>}
      {status === 'too-large' && <p className="mt-1 text-sm text-destructive">{cannotSay(item.cannot, what)}</p>}
      {status === 'too-large' && !runsApp && (
        <p className="mt-1 text-sm text-muted-foreground">
          Try Chrome or Edge on a computer, or make it smaller than {formatMegabytes(mediaLimit)} with another program.
        </p>
      )}
      {status === 'too-large' && runsApp && (
        <>
          <p className="mt-1 mb-2 text-sm text-muted-foreground">
            Run this on your laptop, with the folder the file is in, to shrink and upload it:
          </p>
          <div className="flex items-start gap-2">
            <code className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2.5 font-sans text-base wrap-anywhere">
              {command}
            </code>
            <CopyButton text={command} label="Copy the command" iconOnly />
          </div>
        </>
      )}
    </li>
  )
}
