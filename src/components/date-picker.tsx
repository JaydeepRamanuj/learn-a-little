'use client'

import { useT } from '@/components/shell/words'
import { format, parseISO } from 'date-fns'
import { Calendar as CalendarIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** A day, or none. `value` is 2026-12-20, or empty text. */
export function DatePicker({
  id,
  labelId,
  value,
  onChange,
}: {
  id: string
  /** The label's own id: a button is otherwise announced by its label alone, without the date. */
  labelId: string
  value: string
  onChange: (value: string) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const popup = useRef<HTMLDivElement>(null)
  const day = value ? parseISO(value) : undefined
  const choose = (next: string) => {
    onChange(next)
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            aria-labelledby={`${labelId} ${id}`}
            className="w-full justify-start px-3 font-normal data-empty:text-muted-foreground"
            data-empty={day ? undefined : ''}
          />
        }
      >
        <CalendarIcon className="text-muted-foreground" />
        {day ? format(day, 'd MMM yyyy') : 'Choose a day'}
      </PopoverTrigger>
      <PopoverContent
        ref={popup}
        align="start"
        className="w-auto gap-1 p-1.5"
        aria-label="Choose a day"
        // The chosen day, or today: the one day that Tab reaches.
        initialFocus={() => popup.current?.querySelector<HTMLElement>('td button[tabindex="0"]') ?? true}
      >
        <Calendar
          mode="single"
          selected={day}
          defaultMonth={day}
          onSelect={(chosen) => choose(chosen ? format(chosen, 'yyyy-MM-dd') : value)}
        />
        {value && (
          <Button type="button" variant="ghost" onClick={() => choose('')}>
            {t('Clear the day')}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
