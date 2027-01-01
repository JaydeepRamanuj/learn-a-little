'use client'

import { useT } from '@/components/shell/words'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isElsewhere } from '@/components/player/shortcuts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import type { Draft } from '@/lib/capture/draft'
import { LONGEST_TEXT, type Note } from '@/lib/capture/items'
import { Markdown } from './markdown'
import { isSaveKeys } from './text-box'

const page = () => document.getElementById('main')

/**
 * Asks what someone learned when an episode is over. `asking` may become true in the middle of something else, such as a
 * note; then it waits for that.
 */
export function RecapDialog({
  asking,
  recap,
  isLast,
  draft,
  at,
  onSave,
  onDone,
}: {
  asking: boolean
  /** The one written before, which is changed. */
  recap: Note | undefined
  /** No episode comes after this one. */
  isLast: boolean
  /** Survives a reload. */
  draft: Draft
  /** The end of the episode. */
  at: number
  onSave: (body: string) => void
  onDone: () => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  if (open && !asking) setOpen(false)

  useEffect(() => {
    if (!asking || open) return
    const look = () => {
      if (!isElsewhere(document.activeElement)) setOpen(true)
    }
    // Nothing says when the last list, dialog or text box is left.
    const timer = setInterval(look, 300)
    const first = setTimeout(look)
    return () => {
      clearInterval(timer)
      clearTimeout(first)
    }
  }, [asking, open])

  const done = () => {
    draft.set({ text: '', at: null })
    onDone()
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next, { reason }) => {
        // Pressing Escape or beside the dialog happens by accident. Skip and the cross don't.
        if (!next && !(draft.getState().text.trim() && (reason === 'escape-key' || reason === 'outside-press'))) done()
      }}
    >
      {/* Afterwards the keys belong to the page. The button that finished the episode is gone. */}
      <DialogContent finalFocus={page}>
        <DialogTitle>{t('What did you learn?')}</DialogTitle>
        <RecapForm
          isLast={isLast}
          before={recap?.body ?? ''}
          unsent={draft.getState().text}
          onChange={(text) => {
            draft.set({ text: text.trim() === (recap?.body ?? '') ? '' : text, at })
          }}
          onSkip={done}
          onSave={(text) => {
            // Emptying a note isn't deleting it.
            if (text && text !== recap?.body) onSave(text)
            done()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

/** Made anew each time the dialog opens. */
function RecapForm({
  isLast,
  before,
  unsent,
  onChange,
  onSkip,
  onSave,
}: {
  isLast: boolean
  before: string
  unsent: string
  onChange: (text: string) => void
  onSkip: () => void
  onSave: (text: string) => void
}) {
  const t = useT()
  const [text, setText] = useState(unsent || before)
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(text.trim())
      }}
    >
      <DialogDescription>
        {t('Two or three lines in your own words.')}
        {!isLast && ' You’ll see this before the next episode.'}
      </DialogDescription>
      <Textarea
        autoFocus
        aria-label={t('What you learned')}
        rows={4}
        value={text}
        maxLength={LONGEST_TEXT}
        className="max-h-[40dvh] min-h-28"
        onKeyDown={(event) => {
          if (!isSaveKeys(event)) return
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }}
        onChange={(event) => {
          setText(event.target.value)
          onChange(event.target.value)
        }}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onSkip}>
          {t('Skip')}
        </Button>
        <Button type="submit">{t('Save and continue')}</Button>
      </DialogFooter>
    </form>
  )
}

/** What someone wrote at the end of the episode before this one. */
export function LastRecap({ title, body }: { title: string; body: string }) {
  const t = useT()
  const [shown, setShown] = useState(true)
  if (!shown) return null
  return (
    <Card
      role="region"
      aria-label={t('Your last recap')}
      className="mt-3 flex-row items-start gap-1 py-2 pr-2 pl-4 text-base"
    >
      <div className="min-w-0 flex-1 py-2">
        <p className="mb-1 text-sm wrap-anywhere text-muted-foreground">
          {t('What you learned in “{title}”', { title })}
        </p>
        <div className="max-h-48 overflow-y-auto">
          <Markdown>{body}</Markdown>
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label={t('Hide your last recap')}
        onClick={() => {
          setShown(false)
          page()?.focus({ preventScroll: true })
        }}
      >
        <X />
        <span aria-hidden="true" className="icon-label" data-label={t('Hide')} />
      </Button>
    </Card>
  )
}
