'use client'

import { useT } from '@/components/shell/words'
import { Search as SearchIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createContext, use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { goHere } from '@/components/player/here'
import { isElsewhere } from '@/components/player/shortcuts'
import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import type { Found } from '@/server/search'
import { useResults } from './use-results'

const OpenSearch = createContext<() => void>(() => {})

/** Holds the search box above the pages, and opens it with "/" on every one of them. */
export function SearchProvider({ children }: { children: ReactNode }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const router = useRouter()
  /** Whether it closed because something was chosen. */
  const chose = useRef(false)
  const show = () => {
    chose.current = false
    setOpen(true)
  }

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.repeat || event.defaultPrevented || isElsewhere(event.target)) return
      // Otherwise it would be the first letter in the box.
      event.preventDefault()
      show()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])

  const choose = ({ episodeId, at }: Found) => {
    chose.current = true
    setOpen(false)
    if (!goHere(episodeId, at)) router.push(`/watch/${episodeId}${at === null ? '' : `?t=${at}`}`)
  }

  return (
    <OpenSearch value={show}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="top-3.5 flex max-h-[calc(100dvh-1.75rem)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:top-[12dvh] sm:max-h-[76dvh] sm:max-w-160 sm:p-0"
          // After choosing, the keys belong to the page again, not to the button that opened this.
          finalFocus={() => (chose.current ? document.getElementById('main') : true)}
        >
          <DialogTitle className="sr-only">{t('Search')}</DialogTitle>
          <SearchBox onChoose={choose} />
        </DialogContent>
      </Dialog>
    </OpenSearch>
  )
}

/** Different in every answer, so that the first of one is never taken for the first of the next. */
const valueOf = (query: string, found: Found) => `${query} ${found.key}`

function SearchBox({ onChoose }: { onChoose: (found: Found) => void }) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const query = typed.trim()
  const { answer, waiting, again } = useResults(query)
  const [current, setCurrent] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const { results, message } = answer ?? {}
  const count = results ? results.episodes.length + results.notes.length + results.transcripts.length : 0

  // A new answer starts at its top, with its first result chosen. cmdk doesn't do that when the whole list is another one.
  const showFirst = useEffectEvent(() => {
    const first = results?.episodes[0] ?? results?.notes[0] ?? results?.transcripts[0]
    setCurrent(first ? valueOf(answer!.query, first) : '')
    void list.current?.scrollTo({ top: 0 })
  })
  // cmdk keeps the list outside React, and knows the new results only after they are there.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => showFirst(), [answer])

  return (
    <Command
      label={t('Search')}
      shouldFilter={false}
      value={current}
      onValueChange={setCurrent}
      className="min-h-0 rounded-2xl! p-0 *:data-[slot=command-input-wrapper]:p-3 *:data-[slot=command-input-wrapper]:pr-16"
      onKeyDown={(event) => {
        // What is still listed belongs to other words than those in the box.
        if (event.key === 'Enter' && waiting) event.preventDefault()
      }}
    >
      <CommandInput
        value={typed}
        onValueChange={setTyped}
        placeholder={t('Search notes, episodes, transcripts')}
        maxLength={200}
        enterKeyHint="go"
      />
      <p role="status" className="sr-only">
        {!waiting && results && !results.recent && count > 0 && `${count} ${count === 1 ? 'result' : 'results'}`}
      </p>
      <CommandList ref={list} label={t('Results')} className="max-h-none min-h-65 flex-1 px-1 pb-3 sm:px-2">
        {!answer && (
          <div className="space-y-3 p-3 pt-5" aria-hidden="true">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-11" />
            ))}
          </div>
        )}
        {message && (
          <div role="alert" className="p-3 pt-5">
            <p>{message}</p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={again}
              // Otherwise the list takes Enter, to open a result.
              onKeyDown={(event) => event.key === 'Enter' && event.stopPropagation()}
            >
              {t('Try again')}
            </Button>
          </div>
        )}
        {results && count === 0 && (
          <p role="status" className="p-3 pt-5 wrap-anywhere text-muted-foreground">
            {results.recent
              ? t('No notes yet. Those you write while watching can be found here.')
              : t('Nothing found for “{query}”. Try a shorter word.', { query: answer?.query ?? '' })}
          </p>
        )}
        {results && (
          <>
            <Group heading="Episodes" query={answer!.query} found={results.episodes} onChoose={onChoose} />
            <Group
              heading={results.recent ? t('Recent notes') : t('Notes')}
              query={answer!.query}
              found={results.notes}
              onChoose={onChoose}
            />
            <Group heading="Transcripts" query={answer!.query} found={results.transcripts} onChoose={onChoose} />
          </>
        )}
      </CommandList>
    </Command>
  )
}

function Group({
  heading,
  query,
  found,
  onChoose,
}: {
  heading: string
  query: string
  found: Found[]
  onChoose: (found: Found) => void
}) {
  if (!found.length) return null
  return (
    <CommandGroup heading={heading}>
      {found.map((one) => (
        <CommandItem
          key={valueOf(query, one)}
          value={valueOf(query, one)}
          onSelect={() => onChoose(one)}
          className="items-start gap-3.5 py-2.5"
        >
          {one.at !== null && (
            <span className="min-w-11 shrink-0 font-semibold text-brand-text tabular-nums">{formatTime(one.at)}</span>
          )}
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="line-clamp-3 leading-snug font-medium">
              {one.text.map(({ text, hit }, index) =>
                hit ? (
                  // Not amber, which means "unclear".
                  <mark key={index} className="rounded-sm bg-brand-soft text-brand-text">
                    {text}
                  </mark>
                ) : (
                  text
                ),
              )}
            </span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{one.where}</span>
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  )
}

/** In the sidebar, on a laptop. A phone has it in the bottom bar. */
export function SearchButton({ className }: { className?: string }) {
  const t = useT()
  const open = use(OpenSearch)
  return (
    <Button
      variant="outline"
      onClick={open}
      aria-label={t('Search notes and episodes')}
      aria-keyshortcuts="/"
      className={cn('w-full justify-start gap-2 px-2.5 font-normal text-muted-foreground', className)}
    >
      <SearchIcon />
      <span className="truncate group-data-[collapsible=icon]:hidden">{t('Search…')}</span>
      <Kbd aria-hidden="true" className="ml-auto group-data-[collapsible=icon]:hidden pointer-coarse:hidden">
        /
      </Kbd>
    </Button>
  )
}

export function DockSearch({ className }: { className: string }) {
  const t = useT()
  const open = use(OpenSearch)
  return (
    <Button variant="ghost" onClick={open} className={className}>
      <SearchIcon className="size-5" aria-hidden="true" />
      {t('Search')}
    </Button>
  )
}
