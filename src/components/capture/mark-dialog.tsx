'use client'

import { useState } from 'react'
import { useT } from '@/components/shell/words'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { LONGEST_TEXT } from '@/lib/capture/items'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { isSaveKeys, THREE_LINES } from './text-box'

export type MarkAnswer = { how: 'save'; reason: string } | { how: 'skip' } | { how: 'undo' }

/**
 * Asks what wasn't clear, right after "Didn't get this". The moment is saved already: Skip keeps it without words, Undo
 * takes it away, and closing the dialog any other way is Skip.
 */
export function MarkDialog({
  at,
  container,
  onAnswer,
}: {
  /** The moment being asked about; nothing is asked while it is undefined. */
  at: number | undefined
  /** Where the dialog is put: the full screen view while there is one. */
  container?: HTMLElement | null
  onAnswer: (answer: MarkAnswer) => void
}) {
  return (
    <Dialog open={at !== undefined} onOpenChange={(open) => !open && onAnswer({ how: 'skip' })}>
      <DialogContent container={container}>
        <Asking at={at ?? 0} onAnswer={onAnswer} />
      </DialogContent>
    </Dialog>
  )
}

/** Made anew each time the dialog opens, so that it begins empty. */
function Asking({ at, onAnswer }: { at: number; onAnswer: (answer: MarkAnswer) => void }) {
  const t = useT()
  const [reason, setReason] = useState('')
  const save = () => onAnswer(reason.trim() ? { how: 'save', reason: reason.trim() } : { how: 'skip' })
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <DialogTitle>{t('What wasn’t clear?')}</DialogTitle>
      <DialogDescription>
        {t('{time} is saved to come back to. A few words help when you do.', { time: formatTime(at) })}
      </DialogDescription>
      <Textarea
        autoFocus
        aria-label={t('What wasn’t clear')}
        rows={3}
        value={reason}
        maxLength={LONGEST_TEXT}
        className={cn(THREE_LINES, 'max-h-[40dvh] resize-none')}
        onChange={(event) => setReason(event.target.value)}
        onKeyDown={(event) => {
          if (!isSaveKeys(event)) return
          event.preventDefault()
          save()
        }}
      />
      <DialogFooter className="sm:justify-between">
        <Button type="button" variant="ghost" className="sm:mr-auto" onClick={() => onAnswer({ how: 'undo' })}>
          {t('Undo')}
        </Button>
        <Button type="button" variant="outline" onClick={() => onAnswer({ how: 'skip' })}>
          {t('Skip')}
        </Button>
        <Button type="submit">{t('Save')}</Button>
      </DialogFooter>
    </form>
  )
}
