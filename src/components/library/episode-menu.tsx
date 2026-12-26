'use client'

import { Ellipsis, ExternalLink, Info, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useSave } from '@/hooks/use-save'
import { deleteEpisode, renameEpisode, saveOrigin } from '@/server/episodes'
import type { EpisodeSummary } from '@/server/library'

type Episode = Pick<EpisodeSummary, 'id' | 'title' | 'origin'>
interface DialogProps {
  episode: Episode
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: RefObject<HTMLElement | null>
}

/** What can be done with an episode, besides watching it. */
export function EpisodeMenu({ episode, alone }: { episode: Episode; alone: boolean }) {
  const [dialog, setDialog] = useState<'rename' | 'origin' | 'delete'>()
  const button = useRef<HTMLButtonElement>(null)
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
              aria-label={`More for ${episode.title}`}
            />
          }
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDialog('rename')}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('origin')}>
            <Info />
            Where this came from
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameDialog {...propsFor('rename')} returnFocusTo={button} />
      <OriginDialog {...propsFor('origin')} returnFocusTo={button} alone={alone} />
      <DeleteDialog
        {...propsFor('delete')}
        returnFocusTo={button}
        title={`Delete “${episode.title}”?`}
        action="Delete episode"
        onDelete={() => deleteEpisode(episode.id)}
        // The button that had focus is gone with its row.
        onDeleted={() => document.getElementById('main')?.focus()}
      >
        Its file, your progress and where it came from are deleted too. This can&apos;t be undone.
      </DeleteDialog>
    </>
  )
}

function RenameDialog({ episode, open, onOpenChange, returnFocusTo }: DialogProps) {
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
        <DialogTitle>Rename episode</DialogTitle>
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
                Title
              </FieldLabel>
              <Input id="episode-title" name="title" defaultValue={episode.title} maxLength={300} required />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={pending}>
                {pending ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function OriginDialog({ episode, open, onOpenChange, returnFocusTo, alone }: DialogProps & { alone: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle>Where this came from</DialogTitle>
        <OriginForm episode={episode} alone={alone} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** On its own, because it is made anew each time the dialog opens, with what is saved by then. */
function OriginForm({ episode, alone, onSaved }: { episode: Episode; alone: boolean; onSaved: () => void }) {
  const { save, pending, message } = useSave()
  const { origin } = episode
  const [prompt, setPrompt] = useState(origin.prompt)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const text = (name: string) => String(form.get(name) ?? '')
        save(
          () =>
            saveOrigin({
              episodeId: episode.id,
              googleAccount: text('account'),
              notebookUrl: text('notebook').trim(),
              generatedAt: text('created'),
              prompt: text('prompt'),
              wholeSeries: form.has('whole'),
            }),
          onSaved,
        )
      }}
      // The server checks the link too, and says it in the app's own words.
      noValidate
    >
      <FieldGroup>
        <FormMessage>{message}</FormMessage>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="origin-account" className="text-base font-semibold">
              Google account
            </FieldLabel>
            <Input
              id="origin-account"
              name="account"
              defaultValue={origin.googleAccount}
              maxLength={320}
              autoComplete="off"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="origin-created" className="text-base font-semibold">
              Created on
            </FieldLabel>
            <Input id="origin-created" name="created" type="date" defaultValue={origin.generatedAt} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="origin-notebook" className="text-base font-semibold">
            Notebook link
          </FieldLabel>
          <div className="flex gap-2">
            <Input
              id="origin-notebook"
              name="notebook"
              type="url"
              inputMode="url"
              placeholder="https://"
              defaultValue={origin.notebookUrl}
              maxLength={2000}
            />
            {/^https?:\/\//i.test(origin.notebookUrl) && (
              <a
                href={origin.notebookUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Open the notebook"
                className={buttonVariants({ variant: 'outline', size: 'icon' })}
              >
                <ExternalLink />
              </a>
            )}
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="origin-prompt" className="text-base font-semibold">
            Prompt used
          </FieldLabel>
          <Textarea
            id="origin-prompt"
            name="prompt"
            rows={4}
            className="max-h-60"
            maxLength={50_000}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </Field>
        {!alone && (
          <Field orientation="horizontal">
            <Checkbox id="origin-whole" name="whole" />
            <FieldContent>
              <FieldLabel htmlFor="origin-whole" className="text-base">
                Apply to all episodes in this series
              </FieldLabel>
              <FieldDescription>This replaces what the others have now.</FieldDescription>
            </FieldContent>
          </Field>
        )}
        <DialogFooter>
          <CopyButton text={prompt} label="Copy prompt" />
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
