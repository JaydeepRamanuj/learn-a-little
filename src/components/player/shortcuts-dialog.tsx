'use client'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Kbd } from '@/components/ui/kbd'
import { SKIP_SECONDS } from './shortcuts'

const LIST: [keys: string[], does: string][] = [
  [['Space'], 'Play or pause'],
  [['←', '→'], `Back or forward ${SKIP_SECONDS} seconds`],
  [['<', '>'], 'Slower or faster'],
  [['N'], 'Write a note'],
  [['F'], 'Save this picture to your notes'],
  [['M'], 'Save this moment as unclear'],
  [['/'], 'Search notes, episodes and transcripts'],
  [['?'], 'Show this list'],
  [['Ctrl', 'Enter'], 'Save what you are writing (⌘ Enter on a Mac). Enter adds a line'],
]

export function ShortcutsDialog({
  open,
  onOpenChange,
  audio,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** There is no picture to save then. */
  audio: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <dl className="divide-y">
          {LIST.filter(([keys]) => !audio || keys[0] !== 'F').map(([keys, does]) => (
            <div key={does} className="flex min-h-12 items-center justify-between gap-4">
              <dt>{does}</dt>
              <dd className="flex gap-1.5">
                {keys.map((key) => (
                  <Kbd key={key} className="h-8 min-w-8 rounded-md px-2 text-base text-foreground">
                    {key}
                  </Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
