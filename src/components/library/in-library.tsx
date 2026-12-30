'use client'

import { BookmarkMinus, BookmarkPlus, LogOut } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button } from '@/components/ui/button'
import { useSave } from '@/hooks/use-save'
import type { Relation } from '@/server/library'
import { addToLibrary, leaveSeries, removeFromLibrary } from '@/server/saves'

/** For a series of someone else's: add it, take it out again, or leave one that was shared by name. */
export function InLibrary({
  series,
  relation,
}: {
  series: { id: string; title: string }
  relation: Exclude<Relation, 'own'>
}) {
  const router = useRouter()
  const { save, pending, message } = useSave()
  if (relation === 'shared')
    return (
      <DeleteDialog
        trigger={
          <Button variant="outline">
            <LogOut data-icon="inline-start" />
            Leave
          </Button>
        }
        title={`Leave “${series.title}”?`}
        action="Leave"
        busy="Leaving…"
        onDelete={() => leaveSeries(series.id)}
        onDeleted={() => {
          toast.success(`You left “${series.title}”`)
          router.push('/')
        }}
      >
        It goes from your library, and you can&apos;t open it any more. Your notes are kept, and come back if it is
        shared with you again.
      </DeleteDialog>
    )
  const adding = relation === 'visiting'
  return (
    <div className="flex flex-col gap-1">
      <Button
        variant={adding ? 'default' : 'outline'}
        disabled={pending}
        onClick={() =>
          save(
            () => (adding ? addToLibrary(series.id) : removeFromLibrary(series.id)),
            () =>
              void toast.success(adding ? 'Added to your library' : 'Removed from your library. Your notes are kept.'),
          )
        }
      >
        {adding ? <BookmarkPlus data-icon="inline-start" /> : <BookmarkMinus data-icon="inline-start" />}
        {adding ? 'Add to my library' : 'Remove from my library'}
      </Button>
      <FormMessage>{message}</FormMessage>
    </div>
  )
}
