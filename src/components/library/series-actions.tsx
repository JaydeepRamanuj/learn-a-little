'use client'

import { Download, Ellipsis, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { SeriesDialog } from '@/components/library/series-dialog'
import { ShareDialog } from '@/components/library/share-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { AddEpisodesButton, useAddEpisodes } from '@/components/uploads/uploads'
import { cn } from '@/lib/utils'
import type { Member } from '@/server/member-rows'
import { deleteSeries } from '@/server/series'

/**
 * What the owner of a series can do with it. Laptops show a button for each; phones keep only what comes before this
 * (Resume) and put the rest in one menu, so that the top of the page isn't a wall of buttons.
 */
export function SeriesActions({
  series,
  members,
  byEmail,
  withAddButton,
  deleteText,
}: {
  series: { id: string; slug: string; title: string; description: string; isPublic: boolean }
  members: Member[]
  /** The admin may invite by email as well. */
  byEmail: boolean
  /** Laptops show Add episodes here once there is an episode; before, the empty list has the button. */
  withAddButton: boolean
  /** What deleting it takes with it. */
  deleteText: ReactNode
}) {
  const [dialog, setDialog] = useState<'share' | 'edit' | 'delete'>()
  const addEpisodes = useAddEpisodes()
  const menu = useRef<HTMLButtonElement>(null)
  const openFor = (name: typeof dialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : undefined),
  })
  const onLaptops = 'max-md:hidden'
  return (
    <>
      {withAddButton && (
        <span className={cn('contents', onLaptops)}>
          <AddEpisodesButton variant="outline" />
        </span>
      )}
      <ShareDialog
        series={series}
        members={members}
        byEmail={byEmail}
        triggerClassName={onLaptops}
        {...openFor('share')}
      />
      <a href={`/api/export/${series.slug}`} download className={cn(buttonVariants({ variant: 'outline' }), onLaptops)}>
        <Download data-icon="inline-start" />
        Export notes
      </a>
      <SeriesDialog
        series={series}
        trigger={
          <Button variant="outline" className={onLaptops}>
            <Pencil data-icon="inline-start" />
            Edit
          </Button>
        }
        {...openFor('edit')}
      />
      <DeleteDialog
        trigger={
          <Button variant="outline" className={onLaptops}>
            <Trash2 data-icon="inline-start" />
            Delete
          </Button>
        }
        {...openFor('delete')}
        returnFocusTo={menu}
        title={`Delete “${series.title}”?`}
        action="Delete series"
        onDelete={() => deleteSeries(series.id)}
      >
        {deleteText}
      </DeleteDialog>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button ref={menu} variant="outline" size="icon" className="md:hidden" aria-label="More for this series" />
          }
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={addEpisodes}>
            <Plus />
            Add episodes
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('share')}>
            <UserPlus />
            Share
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href={`/api/export/${series.slug}`} download />}>
            <Download />
            Export notes
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('edit')}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
