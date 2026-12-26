'use client'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Kbd } from '@/components/ui/kbd'
import { SKIP_SECONDS } from './shortcuts'

const LIST: [keys: string[], does: string][] = [
  [['Space'], 'Play or pause'],
  [['←', '→'], `Back or forward ${SKIP_SECONDS} seconds`],
  [['<', '>'], 'Slower or faster'],
  [['N'], 'Write a note'],
  [['M'], 'Save this moment as unclear'],
  [['?'], 'Show this list'],
]

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <dl className="divide-y">
          {LIST.map(([keys, does]) => (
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
