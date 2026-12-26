'use client'

import { memo, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { placeOf, plainText, type Item } from '@/lib/capture/items'
import type { CaptureStore } from '@/lib/capture/store'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'

const wordsOf = (item: Item) => (item.type === 'note' ? plainText(item.body) : item.reason || 'Unclear')

/**
 * Notes above the timeline and unclear moments below it. For the eye and the mouse: with a finger they would be in the
 * way of the timeline, and everything they do is in the list beside it too.
 */
export const Pins = memo(function Pins({
  store,
  duration,
  onSeek,
}: {
  store: CaptureStore
  duration: number
  onSeek: (seconds: number) => void
}) {
  const { notes, marks } = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  return (
    <TooltipProvider delay={200}>
      <div aria-hidden="true">
        {[...notes, ...marks.filter((mark) => !mark.cleared)].map((item) => (
          <Tooltip key={item.id}>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  tabIndex={-1}
                  data-pin={item.type}
                  className={cn(
                    'absolute h-6 w-5 -translate-x-1/2 rounded-sm p-0 hover:bg-transparent active:not-aria-[haspopup]:translate-y-0 dark:hover:bg-transparent pointer-coarse:pointer-events-none',
                    item.type === 'note' ? 'top-0 max-md:-top-0.75' : 'bottom-0 max-md:-bottom-1',
                  )}
                  style={{ left: `${duration > 0 ? Math.min(100, (item.at / duration) * 100) : 0}%` }}
                  onClick={() => onSeek(placeOf(item))}
                />
              }
            >
              <span
                className={
                  item.type === 'note'
                    ? 'h-3.75 w-1 rounded-full bg-primary'
                    : 'size-3 rotate-45 rounded-[2.5px] bg-mark'
                }
              />
            </TooltipTrigger>
            <TooltipContent className="block">
              <span className="line-clamp-3 wrap-anywhere">
                {formatTime(item.at)} {wordsOf(item)}
              </span>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
})
