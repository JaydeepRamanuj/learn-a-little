'use client'

import { useT } from '@/components/shell/words'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowUpDown, Check, GripVertical } from 'lucide-react'
import { useId, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { NO_CONNECTION } from '@/hooks/use-save'
import { cn } from '@/lib/utils'
import type { Result } from '@/server/result'

interface Item {
  id: string
  title: string
}

/** Shows `children`, or, after "Change order", the same things as a list that can be put in another order. */
export function Reorderable({
  heading,
  action,
  items,
  save,
  children,
}: {
  heading?: ReactNode
  /** Stands beside "Change order". */
  action?: ReactNode
  items: Item[]
  save: (ids: string[]) => Promise<Result>
  children: ReactNode
}) {
  const t = useT()
  const [ordering, setOrdering] = useState(false)
  const canOrder = items.length > 1
  return (
    <>
      <div className="mb-3 flex min-h-(--control) items-center justify-between gap-x-2 not-has-[h2,button]:hidden">
        {heading}
        <div className="ml-auto flex gap-2 empty:hidden">
          {canOrder && (
            <Button variant="ghost" className="text-brand-text" onClick={() => setOrdering(!ordering)}>
              {ordering ? <Check data-icon="inline-start" /> : <ArrowUpDown data-icon="inline-start" />}
              {ordering ? t('Done') : 'Change order'}
            </Button>
          )}
          {action}
        </div>
      </div>
      {ordering && canOrder ? <SortableList items={items} save={save} /> : children}
    </>
  )
}

function SortableList({ items, save }: { items: Item[]; save: (ids: string[]) => Promise<Result> }) {
  // Shows the new order at once, and falls back to the saved one by itself when saving fails.
  const [shown, setShown] = useOptimistic(items)
  const t = useT()
  const [, startTransition] = useTransition()
  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function drop({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = shown.findIndex((item) => item.id === active.id)
    const to = shown.findIndex((item) => item.id === over.id)
    if (from < 0 || to < 0) return
    const next = arrayMove(shown, from, to)
    startTransition(async () => {
      setShown(next)
      const result = await save(next.map((item) => item.id)).catch(
        () => ({ ok: false, message: NO_CONNECTION }) as const,
      )
      if (!result.ok)
        toast.error("The new order wasn't saved, so it is back as it was.", { description: result.message })
    })
  }

  const titleOf = (id: UniqueIdentifier) => shown.find((item) => item.id === id)?.title ?? ''
  // A picked-up item is at once "over" itself, which would cut off the words that it was picked up.
  const moved = useRef(false)
  const placeOf = (id: UniqueIdentifier) => `${shown.findIndex((item) => item.id === id) + 1} of ${shown.length}`
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        {t('Drag by the handle.')}
        <span className="max-md:hidden">
          {' '}
          {t('With a keyboard: Space to pick up, arrow keys to move, Space to drop.')}
        </span>
      </p>
      <DndContext
        id={useId()}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={drop}
        accessibility={{
          screenReaderInstructions: {
            draggable: 'Press Space to pick up, the arrow keys to move, Space again to drop, and Escape to cancel.',
          },
          announcements: {
            onDragStart({ active }) {
              moved.current = false
              return `Picked up ${titleOf(active.id)}, ${placeOf(active.id)}.`
            },
            onDragOver({ active, over }) {
              if (!over || (!moved.current && over.id === active.id)) return undefined
              moved.current = true
              return `${titleOf(active.id)} is now ${placeOf(over.id)}.`
            },
            onDragEnd: ({ active, over }) => `Dropped ${titleOf(active.id)}${over ? `, ${placeOf(over.id)}` : ''}.`,
            onDragCancel: ({ active }) => `${titleOf(active.id)} is back where it was.`,
          },
        }}
      >
        <SortableContext items={shown} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2">
            {shown.map((item, index) => (
              <SortableRow key={item.id} item={item} number={index + 1} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </>
  )
}

function SortableRow({ item, number }: { item: Item; number: number }) {
  const t = useT()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative flex items-center gap-1 rounded-xl border bg-card py-1 pr-4 pl-1',
        isDragging && 'z-10 border-primary shadow-raised',
      )}
    >
      <Button
        ref={setActivatorNodeRef}
        variant="ghost"
        size="icon"
        // Without touch-none the page would scroll instead.
        className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
        aria-label={`Move ${item.title}`}
      >
        <GripVertical />
        <span aria-hidden="true" className="icon-label" data-label={t('Move')} />
      </Button>
      <span className="min-w-6 text-right text-muted-foreground tabular-nums">{number}.</span>
      <span className="min-w-0 py-2 pl-1.5 leading-snug font-medium wrap-anywhere">{item.title}</span>
    </li>
  )
}
