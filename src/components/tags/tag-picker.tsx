'use client'

import { Plus } from 'lucide-react'
import { useEffect, useOptimistic, useRef, useState, useTransition, type RefObject } from 'react'
import { toast } from 'sonner'
import { FormMessage } from '@/components/form-message'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTitle } from '@/components/ui/popover'
import { NO_CONNECTION } from '@/hooks/use-save'
import { LONGEST_TAG, sameTag, tagName, type Tag } from '@/lib/tags'
import type { Result } from '@/server/result'
import { tagEpisode, untagEpisode } from '@/server/tags'
import { useTagFilter } from './filter'

/** Puts tags on an episode and takes them off. Opens beside the button of the episode's menu. */
export function TagPicker({
  episode,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  episode: { id: string; title: string; tags: Tag[] }
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: RefObject<HTMLElement | null>
}) {
  const { chosen } = useTagFilter()
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverContent
        anchor={returnFocusTo}
        align="end"
        className="w-[min(20rem,var(--available-width))] p-1.5"
        finalFocus={() =>
          // The row leaves with this when it no longer has the tag that the list is narrowed to.
          chosen && !episode.tags.some((tag) => tag.id === chosen)
            ? document.getElementById('main')
            : returnFocusTo.current
        }
      >
        <PopoverTitle className="sr-only">Tags of {episode.title}</PopoverTitle>
        <Picker episode={episode} />
      </PopoverContent>
    </Popover>
  )
}

function Picker({ episode }: { episode: { id: string; title: string; tags: Tag[] } }) {
  const { all } = useTagFilter()
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState<string>()
  // Ticked at once, and put back by itself when saving fails.
  const [ticked, tick] = useOptimistic(
    episode.tags.map((tag) => tag.id),
    (ids, { id, on }: { id: string; on: boolean }) => (on ? [...ids, id] : ids.filter((other) => other !== id)),
  )
  const [, startTransition] = useTransition()
  const isOpen = useRef(true)
  useEffect(() => {
    isOpen.current = true
    return () => void (isOpen.current = false)
  }, [])
  const name = tagName(typed)
  const shown = all.filter((tag) => tag.name.toLowerCase().includes(name.toLowerCase()))
  const isNew = name && !all.some((tag) => sameTag(tag.name, name))

  const save = (change: { id: string; on: boolean } | undefined, action: () => Promise<Result>) =>
    startTransition(async () => {
      if (change) tick(change)
      setMessage(undefined)
      const result = await action().catch(() => ({ ok: false, message: NO_CONNECTION }) as const)
      if (result.ok) return
      if (!isOpen.current) return void toast.error(`The tags of “${episode.title}” weren't saved. ${result.message}`)
      startTransition(() => {
        setMessage(result.message)
        // To try again, unless something else is being typed by now.
        if (!change) setTyped((now) => now || name)
      })
    })
  const make = () => {
    // At once, because the next name may be begun before this one is saved.
    setTyped('')
    save(undefined, () => tagEpisode({ episodeId: episode.id, name }))
  }
  const toggle = ({ id, name }: Tag) => {
    const on = !ticked.includes(id)
    save({ id, on }, () =>
      on ? tagEpisode({ episodeId: episode.id, name }) : untagEpisode({ episodeId: episode.id, tagId: id }),
    )
  }

  return (
    <Command label="Tags" shouldFilter={false} className="h-auto p-0">
      <CommandInput
        value={typed}
        onValueChange={setTyped}
        placeholder={all.length ? 'Find or make a tag' : 'Make a tag'}
        maxLength={LONGEST_TAG}
      />
      {message && (
        <div className="px-1 pt-2">
          <FormMessage>{message}</FormMessage>
        </div>
      )}
      <CommandList label="Tags">
        <CommandGroup>
          {shown.map((tag) => {
            const on = ticked.includes(tag.id)
            return (
              <CommandItem key={tag.id} value={tag.id} data-checked={on} onSelect={() => toggle(tag)}>
                <span className="min-w-0 truncate">
                  {tag.name}
                  {on && <span className="sr-only">(on this episode)</span>}
                </span>
              </CommandItem>
            )
          })}
          {isNew && (
            <CommandItem value="new" onSelect={make}>
              <Plus />
              <span className="min-w-0 truncate">Make “{name}”</span>
            </CommandItem>
          )}
        </CommandGroup>
      </CommandList>
      {!all.length && !name && (
        <p className="px-3 pt-1 pb-3 text-muted-foreground">No tags yet. Type a name to make the first one.</p>
      )}
    </Command>
  )
}
