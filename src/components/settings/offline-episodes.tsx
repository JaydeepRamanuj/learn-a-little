'use client'

import { useT } from '@/components/shell/words'
import { Trash2 } from 'lucide-react'
import { useRef, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { deviceStorage } from '@/components/capture/connect'
import { CopyButton } from '@/components/copy-button'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { DownloadStatus } from '@/components/offline/download'
import { useDevice, useDownloads } from '@/components/offline/on-device'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { forgetSetAside, setAside } from '@/lib/capture/device'
import { formatTime } from '@/lib/timeline'
import { formatSize } from '@/lib/uploads/size'
import { cn } from '@/lib/utils'

/** What is downloaded to this device, and ways to remove it. */
export function OfflineEpisodes() {
  const t = useT()
  const { downloads } = useDevice()
  const all = useDownloads()
  const heading = useRef<HTMLParagraphElement>(null)
  const kept = all.filter(({ status }) => status === 'kept')
  const bytes = kept.reduce((sum, one) => sum + one.bytes, 0)
  return (
    <>
      <p ref={heading} tabIndex={-1} className="text-muted-foreground outline-none">
        {kept.length
          ? t(kept.length === 1 ? '1 downloaded to this device, {size}' : '{count} downloaded to this device, {size}', {
              count: kept.length,
              size: formatSize(bytes),
            })
          : t('None on this device. Choose Download in the menu of an episode.')}
      </p>
      {all.length > 0 && (
        <>
          <ul className="mt-2 divide-y">
            {all.map(({ id, title, series, bytes, status }) => (
              <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 py-2.5">
                <div className="min-w-0 py-1">
                  <p className="leading-snug font-medium wrap-anywhere">{title}</p>
                  <p className="text-sm wrap-anywhere text-muted-foreground">
                    {series}, {formatSize(bytes)}
                  </p>
                  {status !== 'kept' && <DownloadStatus id={id} />}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground"
                  aria-label={t('Remove the download of {title}', { title })}
                  onClick={async () => {
                    // The button that was pressed goes away.
                    heading.current?.focus({ preventScroll: true })
                    await downloads.remove(id)
                    toast(t('Download removed'))
                  }}
                >
                  <Trash2 />
                  <span aria-hidden="true" className="icon-label" data-label={t('Remove')} />
                </Button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <a href="/offline" className={cn(buttonVariants({ variant: 'outline' }))}>
              {t('Open downloads')}
            </a>
            <DeleteDialog
              trigger={<Button variant="outline">{t('Remove all')}</Button>}
              title={t('Remove all downloads?')}
              action={t('Remove all')}
              busy="Removing…"
              onDelete={async () => {
                await downloads.removeAll()
                return { ok: true, data: undefined }
              }}
              onDeleted={() => heading.current?.focus({ preventScroll: true })}
            >
              {t('They are removed from this device only. You can download them again.')}
            </DeleteDialog>
          </div>
        </>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        {t('A phone may remove downloads by itself when it is full, or when you haven’t opened the app for a while.')}
      </p>
    </>
  )
}

const CHANGED = 'learn-a-little-set-aside'
const hear = (listener: () => void) => {
  window.addEventListener(CHANGED, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGED, listener)
    window.removeEventListener('storage', listener)
  }
}

/** What the server refused for good, to copy or throw away. Not there when there is nothing. */
export function NotSaved() {
  const t = useT()
  const { personId } = useDevice()
  // Text, because a list would be another one each time it is asked.
  const text = useSyncExternalStore(
    hear,
    () => JSON.stringify(setAside(deviceStorage(), personId)),
    () => '[]',
  )
  const items = JSON.parse(text) as ReturnType<typeof setAside>
  if (!items.length) return null
  return (
    <section aria-labelledby="not-saved">
      <Card className="overflow-visible text-base [--card-spacing:--spacing(5.5)]">
        <CardContent>
          <h2 id="not-saved" className="mb-1 scroll-mt-24">
            {t('Couldn’t be saved')}
          </h2>
          <p className="text-muted-foreground">
            {t('You wrote this without a connection. Its episode isn’t there any more. Copy what you want to keep.')}
          </p>
          <ul className="mt-2 divide-y">
            {items.map(({ key, item }) => {
              const words = item.type === 'note' ? item.body : item.reason
              return (
                <li key={key} className="py-3">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {item.type === 'note' ? t('Note') : t('Unclear moment')} at {formatTime(item.at)}
                  </p>
                  <p className="wrap-anywhere whitespace-pre-line">{words || t('No reason added')}</p>
                  <div className="mt-2 flex flex-wrap gap-2.5">
                    {words && <CopyButton text={words} label={t('Copy')} />}
                    <Button
                      variant="ghost"
                      onClick={() => {
                        forgetSetAside(deviceStorage(), key)
                        window.dispatchEvent(new Event(CHANGED))
                      }}
                    >
                      {t('Throw away')}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </CardContent>
      </Card>
    </section>
  )
}
