'use client'

import { useT } from '@/components/shell/words'
import { Minus, Plus, X } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** How large something is, where 1 fits the window. */
const ZOOMS = [1, 1.25, 1.5, 2, 3, 4]

/** Something to look at, on the whole screen of a phone and most of a laptop's. */
export function Viewer({
  open,
  onOpenChange,
  title,
  tools,
  returnFocusTo,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  tools?: ReactNode
  returnFocusTo?: RefObject<HTMLElement | null>
  children: ReactNode
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        finalFocus={returnFocusTo}
        className="flex h-dvh max-h-dvh max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:max-w-full sm:p-0 md:h-[92dvh] md:max-w-[min(60rem,calc(100%-3rem))] md:rounded-2xl"
      >
        <div className="flex items-center gap-1 border-b py-1.5 pr-1.5 pl-4">
          <DialogTitle className="min-w-0 flex-1 truncate pr-2 text-lg">{title}</DialogTitle>
          {tools}
          <DialogClose render={<Button variant="ghost" size="icon" aria-label={t('Close')} />}>
            <X />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function ZoomButtons({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const t = useT()
  const place = ZOOMS.indexOf(zoom)
  const go = (to: number) => ZOOMS[to] && onZoom(ZOOMS[to])
  return (
    <>
      {/* Not `disabled`, which would throw the focus out of the button that was just pressed. */}
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom out"
        aria-disabled={place === 0}
        className="aria-disabled:opacity-40"
        onClick={() => go(place - 1)}
      >
        <Minus />
        <span aria-hidden="true" className="icon-label" data-label={t('Smaller')} />
      </Button>
      <span role="status" className="min-w-12 text-center text-sm text-muted-foreground tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom in"
        aria-disabled={place === ZOOMS.length - 1}
        className="aria-disabled:opacity-40"
        onClick={() => go(place + 1)}
      >
        <Plus />
        <span aria-hidden="true" className="icon-label" data-label={t('Larger')} />
      </Button>
    </>
  )
}

/** Scrolls when what is inside is larger. What was in the middle stays there when the zoom changes. */
export function ZoomArea({
  zoom,
  label,
  area,
  className,
  children,
}: {
  zoom: number
  label: string
  area: RefObject<HTMLDivElement | null>
  /** Of what is inside. */
  className?: string
  children: ReactNode
}) {
  const before = useRef(zoom)
  useLayoutEffect(() => {
    const { current } = area
    const times = zoom / before.current
    before.current = zoom
    if (!current || times === 1) return
    const { clientWidth, clientHeight } = current
    current.scrollTo({
      left: (current.scrollLeft + clientWidth / 2) * times - clientWidth / 2,
      top: (current.scrollTop + clientHeight / 2) * times - clientHeight / 2,
      behavior: 'instant',
    })
  }, [area, zoom])
  return (
    <div
      ref={area}
      role="region"
      aria-label={label}
      // Scrolls with the arrow keys once it has the focus.
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto overscroll-contain bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <div className={cn('mx-auto', className)} style={{ width: `${zoom * 100}%` }}>
        {children}
      </div>
    </div>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="grid flex-1 place-content-center p-6 text-center text-balance">
      <p className="max-w-[48ch]">{children}</p>
    </div>
  )
}
