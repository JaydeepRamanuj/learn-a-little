'use client'

import { useT } from '@/components/shell/words'
import { ExternalLink, Info } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { CopyButton } from '@/components/copy-button'
import { DatePicker } from '@/components/date-picker'
import { FormMessage } from '@/components/form-message'
import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useSave } from '@/hooks/use-save'
import { saveOrigin } from '@/server/episodes'
import type { EpisodeSummary } from '@/server/library'

type Episode = Pick<EpisodeSummary, 'id' | 'title' | 'origin'>

export function OriginDialog({
  episode,
  open,
  onOpenChange,
  returnFocusTo,
  alone,
}: {
  episode: Episode
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: RefObject<HTMLElement | null>
  /** The only episode of its series, so there are no others to give the same details. */
  alone: boolean
}) {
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
  const t = useT()
  const { save, pending, message } = useSave()
  const { origin } = episode
  const [prompt, setPrompt] = useState(origin.prompt)
  const [created, setCreated] = useState(origin.generatedAt)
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
              generatedAt: created,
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
            <FieldLabel id="origin-created-label" htmlFor="origin-created" className="text-base font-semibold">
              Created on
            </FieldLabel>
            <DatePicker id="origin-created" labelId="origin-created-label" value={created} onChange={setCreated} />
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
            {pending ? t('Saving…') : t('Save')}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}

/** Opens the dialog from the watch page. */
export function OriginButton({ episode, alone }: { episode: Episode; alone: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label="Where this episode came from"
        onClick={() => setOpen(true)}
      >
        <Info />
        <span aria-hidden="true" className="icon-label" data-label={t('About')} />
      </Button>
      <OriginDialog episode={episode} open={open} onOpenChange={setOpen} returnFocusTo={button} alone={alone} />
    </>
  )
}
