'use client'

import { useT } from '@/components/shell/words'
import { CircleX, Download, Ellipsis, ImageMinus, ImagePlus, Info, Pencil, Tags, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { usePictureChoice } from '@/components/library/picture'
import { OriginDialog } from '@/components/library/origin-dialog'
import { DownloadDialog, useDownload } from '@/components/offline/download'
import { useDevice } from '@/components/offline/on-device'
import { useTagFilter } from '@/components/tags/filter'
import { TagPicker } from '@/components/tags/tag-picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useSave } from '@/hooks/use-save'
import { deleteEpisode, renameEpisode } from '@/server/episodes'
import type { EpisodeSummary } from '@/server/library'

type Episode = Pick<EpisodeSummary, 'id' | 'title' | 'origin' | 'tags' | 'bytes' | 'posterUrl'>
interface DialogProps {
  episode: Episode
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: RefObject<HTMLElement | null>
}

const about = ({ id, title, bytes }: Episode) => ({ id, title, bytes })

/** What can be done with an episode, besides watching it. */
export function EpisodeMenu({
  episode,
  series,
  alone,
  mayChange,
  othersToo,
}: {
  episode: Episode
  /** The title of its series. */
  series: string
  alone: boolean
  /** Someone who was invited can only download it. */
  mayChange: boolean
  /** Others keep notes in it. */
  othersToo: boolean
}) {
  const t = useT()
  const { downloads } = useDevice()
  const download = useDownload(episode.id)
  const [dialog, setDialog] = useState<'download' | 'rename' | 'tags' | 'origin' | 'delete'>()
  const button = useRef<HTMLButtonElement>(null)
  const { edit } = useTagFilter()
  const picture = usePictureChoice('episode', episode.id)
  const propsFor = (name: typeof dialog): Omit<DialogProps, 'returnFocusTo'> => ({
    episode,
    open: dialog === name,
    onOpenChange: (open) => setDialog(open ? name : undefined),
  })
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={button}
              variant="ghost"
              size="icon"
              className="text-muted-foreground"
              aria-label={t('More for {title}', { title: episode.title })}
            />
          }
        >
          <Ellipsis />
          <span aria-hidden="true" className="icon-label" data-label={t('More')} />
        </DropdownMenuTrigger>
        {/* The box for tags takes the focus itself. */}
        <DropdownMenuContent align="end" finalFocus={dialog === 'tags' ? false : undefined}>
          {!download || download.status === 'failed' || download.status === 'lost' ? (
            <DropdownMenuItem onClick={() => setDialog('download')}>
              <Download />
              {t('Download')}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={async () => {
                await downloads.remove(episode.id)
                toast(t('Download removed'))
              }}
            >
              <CircleX />
              {t('Remove download')}
            </DropdownMenuItem>
          )}
          {mayChange && (
            <>
              <DropdownMenuItem onClick={() => setDialog('rename')}>
                <Pencil />
                {t('Rename')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  edit(episode.id)
                  setDialog('tags')
                }}
              >
                <Tags />
                {t('Tags')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={picture.choose} disabled={picture.busy}>
                <ImagePlus />
                Change picture
              </DropdownMenuItem>
              {episode.posterUrl && (
                <DropdownMenuItem onClick={picture.remove} disabled={picture.busy}>
                  <ImageMinus />
                  Remove picture
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setDialog('origin')}>
                <Info />
                {t('Where this came from')}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
                <Trash2 />
                {t('Delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <DownloadDialog {...propsFor('download')} episode={{ ...about(episode), series }} returnFocusTo={button} />
      {mayChange && (
        <>
          {picture.input}
          <RenameDialog {...propsFor('rename')} returnFocusTo={button} />
          <TagPicker
            episode={episode}
            open={dialog === 'tags'}
            onOpenChange={(open) => {
              if (open) return
              setDialog(undefined)
              edit(undefined)
            }}
            returnFocusTo={button}
          />
          <OriginDialog {...propsFor('origin')} returnFocusTo={button} alone={alone} />
          <DeleteDialog
            {...propsFor('delete')}
            returnFocusTo={button}
            title={`Delete “${episode.title}”?`}
            action="Delete episode"
            onDelete={() => deleteEpisode(episode.id)}
            // The button that had focus is gone with its row.
            onDeleted={() => {
              void downloads.remove(episode.id).catch(() => {})
              document.getElementById('main')?.focus()
            }}
          >
            {t(
              'Its episode is deleted too, with the file, its materials, your progress, your notes and where it came from.',
            )}
            {othersToo && ` ${t('So are the notes and unclear moments that others keep in it.')}`}{' '}
            {t("This can't be undone.")}
          </DeleteDialog>
        </>
      )}
    </>
  )
}

function RenameDialog({ episode, open, onOpenChange, returnFocusTo }: DialogProps) {
  const t = useT()
  const { save, pending, message, clear } = useSave()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        clear()
        onOpenChange(next)
      }}
    >
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle>{t('Rename episode')}</DialogTitle>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const title = String(new FormData(event.currentTarget).get('title'))
            save(
              () => renameEpisode({ id: episode.id, title }),
              () => onOpenChange(false),
            )
          }}
        >
          <FieldGroup>
            <FormMessage>{message}</FormMessage>
            <Field>
              <FieldLabel htmlFor="episode-title" className="text-base font-semibold">
                {t('Title')}
              </FieldLabel>
              <Input id="episode-title" name="title" defaultValue={episode.title} maxLength={300} required />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>{t('Cancel')}</DialogClose>
              <Button type="submit" pending={pending}>
                {t('Save')}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}
