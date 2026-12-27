'use client'

import { Tags } from 'lucide-react'
import { createContext, use, useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { byName, type Tag, type UsedTag } from '@/lib/tags'
import { EditTagsDialog } from './edit-tags-dialog'

interface Filter {
  /** Every tag the person has. */
  all: UsedTag[]
  /** Those on episodes of this series. */
  here: Tag[]
  chosen: string | undefined
  choose: (id: string | undefined) => void
  /** The episode whose tags are being changed. It stays in the list until that is done. */
  editing: string | undefined
  edit: (episodeId: string | undefined) => void
}
const TagFilter = createContext<Filter>({
  ...{ all: [], here: [], chosen: undefined, choose() {}, editing: undefined, edit() {} },
})

/** Holds which tag the list of episodes is narrowed to. */
export function TagFilterProvider({
  tags,
  episodes,
  children,
}: {
  tags: UsedTag[]
  episodes: { tags: Tag[] }[]
  children: ReactNode
}) {
  const [wanted, choose] = useState<string>()
  const [editing, edit] = useState<string>()
  const here = byName([...new Map(episodes.flatMap((episode) => episode.tags).map((tag) => [tag.id, tag])).values()])
  // A tag that is on no episode here any more can't be chosen, and shouldn't leave an empty list behind.
  const chosen = here.some((tag) => tag.id === wanted) ? wanted : undefined
  // And it is over then: the list must not narrow by itself when the tag comes back.
  if (wanted && !chosen && !editing) choose(undefined)
  return <TagFilter value={{ all: tags, here, chosen, choose, editing, edit }}>{children}</TagFilter>
}

export const useTagFilter = () => use(TagFilter)

/** The tags to choose from, above the episodes. */
export function TagFilterBar({ episodes }: { episodes: { tags: Tag[] }[] }) {
  const { all, here, chosen, choose } = useTagFilter()
  const [open, setOpen] = useState(false)
  // The list of tags stays while someone deletes the last one in it.
  if (!all.length && !open) return null
  const shown = episodes.filter(({ tags }) => tags.some((tag) => tag.id === chosen)).length
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      {here.length > 0 && (
        <ToggleGroup
          aria-label="Show only episodes with this tag"
          variant="outline"
          spacing={2}
          className="max-w-full flex-wrap"
          value={chosen ? [chosen] : []}
          onValueChange={([id]) => choose(id)}
        >
          {here.map(({ id, name }) => (
            <ToggleGroupItem key={id} value={id} className="max-w-full">
              <span className="truncate">{name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <Button variant="ghost" className="px-3 text-muted-foreground" onClick={() => setOpen(true)}>
        <Tags data-icon="inline-start" />
        Edit tags
      </Button>
      <p role="status" className="text-sm text-muted-foreground tabular-nums empty:hidden">
        {chosen && `${shown} of ${episodes.length} episodes`}
      </p>
      <EditTagsDialog open={open} onOpenChange={setOpen} tags={all} />
    </div>
  )
}

/** A row of the list. Gone while the list is narrowed to a tag that this episode doesn't have. */
export function TaggedRow({
  episodeId,
  tags,
  className,
  children,
}: {
  episodeId: string
  tags: Tag[]
  className: string
  children: ReactNode
}) {
  const { chosen, editing } = useTagFilter()
  if (chosen && editing !== episodeId && !tags.some((tag) => tag.id === chosen)) return null
  return <li className={className}>{children}</li>
}

export function TagList({ tags }: { tags: Tag[] }) {
  if (!tags.length) return null
  return (
    <ul aria-label="Tags" className="mt-1.5 mb-1 flex flex-wrap gap-1.5">
      {tags.map(({ id, name }) => (
        <li key={id} className="flex max-w-full">
          <Badge variant="secondary" className="max-w-full shrink rounded-md">
            <span className="truncate">{name}</span>
          </Badge>
        </li>
      ))}
    </ul>
  )
}
