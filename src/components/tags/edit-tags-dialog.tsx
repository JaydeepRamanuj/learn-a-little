'use client'

import { useT } from '@/components/shell/words'
import { Pencil, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useSave } from '@/hooks/use-save'
import { LONGEST_TAG, type UsedTag } from '@/lib/tags'
import { deleteTag, renameTag } from '@/server/tags'

const countOf = (episodes: number) =>
  episodes === 0 ? 'No episodes' : episodes === 1 ? '1 episode' : `${episodes} episodes`

/** All tags of the person, not only those in this series. */
export function EditTagsDialog({
  open,
  onOpenChange,
  tags,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tags: UsedTag[]
}) {
  const title = useRef<HTMLHeadingElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={() => (tags.length ? true : document.getElementById('main'))}>
        <DialogTitle ref={title} tabIndex={-1} className="outline-none">
          Tags
        </DialogTitle>
        {!tags.length && (
          <p className="text-muted-foreground">No tags left. Make one with “Tags” in the menu of an episode.</p>
        )}
        <ul className="divide-y empty:hidden">
          {tags.map((tag) => (
            <TagRow key={tag.id} tag={tag} onGone={() => title.current?.focus()} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

function TagRow({ tag, onGone }: { tag: UsedTag; onGone: () => void }) {
  const t = useT()
  const [renaming, setRenaming] = useState(false)
  const pencil = useRef<HTMLButtonElement>(null)
  const { save, pending, message, clear } = useSave()
  const close = () => {
    clear()
    setRenaming(false)
    setTimeout(() => pencil.current?.focus())
  }
  if (renaming)
    return (
      <li className="py-2.5">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const name = String(new FormData(event.currentTarget).get('name'))
            save(() => renameTag({ id: tag.id, name }), close)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            // Only this, not the whole dialog.
            event.stopPropagation()
            close()
          }}
        >
          <Input
            name="name"
            aria-label={`New name for ${tag.name}`}
            defaultValue={tag.name}
            maxLength={LONGEST_TAG}
            required
            autoFocus
            className="flex-1 max-sm:basis-full"
          />
          <Button type="submit" disabled={pending}>
            {pending ? t('Saving…') : t('Save')}
          </Button>
          <Button type="button" variant="outline" onClick={close}>
            {t('Cancel')}
          </Button>
        </form>
        <div className="not-empty:pt-2">
          <FormMessage>{message}</FormMessage>
        </div>
      </li>
    )
  return (
    <li className="flex items-center gap-1 py-1.5">
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block leading-snug font-medium">{tag.name}</span>
        <span className="text-sm text-muted-foreground">{countOf(tag.episodes)}</span>
      </span>
      <Button
        ref={pencil}
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label={`Rename ${tag.name}`}
        onClick={() => setRenaming(true)}
      >
        <Pencil />
        <span aria-hidden="true" className="icon-label" data-label={t('Rename')} />
      </Button>
      <DeleteDialog
        trigger={
          <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Delete ${tag.name}`}>
            <Trash2 />
            <span aria-hidden="true" className="icon-label" data-label={t('Delete')} />
          </Button>
        }
        title={`Delete “${tag.name}”?`}
        action="Delete tag"
        onDelete={() => deleteTag(tag.id)}
        onDeleted={onGone}
      >
        {tag.episodes === 0
          ? 'No episode uses it.'
          : `${tag.episodes === 1 ? '1 episode uses it and loses' : `${tag.episodes} episodes use it and lose`} the tag. The ${tag.episodes === 1 ? 'episode itself stays' : 'episodes themselves stay'}.`}{' '}
        {t("This can't be undone.")}
      </DeleteDialog>
    </li>
  )
}
