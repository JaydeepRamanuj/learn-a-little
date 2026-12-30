'use client'

import { ImageMinus, ImagePlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Drawing } from '@/components/library/drawing'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { NO_CONNECTION } from '@/hooks/use-save'
import { LIMITS } from '@/lib/storage/types'
import { materialFileOf } from '@/lib/uploads/files'
import { sendFile, UploadRefused } from '@/lib/uploads/send'
import { formatMegabytes } from '@/lib/uploads/size'
import { changePicture, removePicture } from '@/server/pictures'
import type { Result } from '@/server/result'

export const ACCEPT_PICTURE = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'

/**
 * Changing and removing the picture of a series or an episode. `input` must be on the page, hidden; `choose` opens it.
 * How it went is told in a message, because the menu that started it is closed by then.
 */
export function usePictureChoice(of: 'series' | 'episode', id: string) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<Result>, waiting: string, done: string) => {
    setBusy(true)
    const shown = toast.loading(waiting)
    try {
      const result = await work()
      if (result.ok) toast.success(done, { id: shown })
      else toast.error(result.message, { id: shown })
    } catch (error) {
      toast.error(error instanceof UploadRefused ? error.message : NO_CONNECTION, { id: shown })
    } finally {
      setBusy(false)
    }
  }

  const chosen = (file: File | undefined) => {
    if (!file) return
    const as = materialFileOf(file.name, file.type)
    if (as?.kind !== 'image') return void toast.error(`“${file.name}” isn’t a JPEG, PNG or WebP picture.`)
    if (file.size > LIMITS.imageBytes)
      return void toast.error(
        `“${file.name}” is ${formatMegabytes(file.size)}. The most that can be stored is ${formatMegabytes(LIMITS.imageBytes)}.`,
      )
    void run(
      async () => {
        const storageId = await sendFile(file, as, { signal: new AbortController().signal })
        return changePicture({ of, id, storageId })
      },
      'Saving the picture…',
      'Picture changed',
    )
  }

  return {
    busy,
    choose: () => input.current?.click(),
    remove: () => run(() => removePicture({ of, id }), 'Removing the picture…', 'Picture removed'),
    input: (
      <input
        ref={input}
        type="file"
        accept={ACCEPT_PICTURE}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          chosen(event.target.files?.[0])
          // The same file again is a change too.
          event.target.value = ''
        }}
      />
    ),
  }
}

/** The picture at the top of a series page. Its owner can change it from the button in its corner. */
export function SeriesCover({
  series,
  mayChange,
}: {
  series: { id: string; title: string; coverUrl: string | null }
  mayChange: boolean
}) {
  const picture = usePictureChoice('series', series.id)
  return (
    <div className="relative aspect-16/8 overflow-hidden rounded-2xl md:aspect-16/10">
      {series.coverUrl ? (
        // Straight from storage: next/image would send it through our own server.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={series.coverUrl} alt="" className="size-full object-cover" />
      ) : (
        <Drawing id={series.id} />
      )}
      {mayChange && (
        <>
          {picture.input}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  // Over any picture, light or dark.
                  className="absolute right-2.5 bottom-2.5 bg-background/90 backdrop-blur-sm hover:bg-background dark:bg-background/90 dark:hover:bg-background"
                  aria-label="Picture of this series"
                  disabled={picture.busy}
                />
              }
            >
              {picture.busy ? <Spinner /> : <ImagePlus />}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={picture.choose}>
                <ImagePlus />
                Change picture
              </DropdownMenuItem>
              {series.coverUrl && (
                <DropdownMenuItem onClick={picture.remove}>
                  <ImageMinus />
                  Remove picture
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </div>
  )
}
