'use client'

import { useT } from '@/components/shell/words'
import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { FormMessage } from '@/components/form-message'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { useSave } from '@/hooks/use-save'
import type { Result } from '@/server/result'

interface Props {
  title: string
  /** What goes with it. */
  children: ReactNode
  action: string
  onDelete: () => Promise<Result>
  onDeleted?: () => void
}

/** Asks before deleting. Opened by its own `trigger`, or by whoever holds `open`. */
export function DeleteDialog({
  trigger,
  open: openFromOutside,
  onOpenChange,
  returnFocusTo,
  title,
  children,
  action,
  onDelete,
  onDeleted,
}: Props & {
  trigger?: ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  returnFocusTo?: ComponentProps<typeof AlertDialogContent>['finalFocus']
}) {
  const t = useT()
  const [ownOpen, setOwnOpen] = useState(false)
  const { save, pending, message, clear } = useSave()
  const change = (next: boolean) => {
    clear()
    ;(onOpenChange ?? setOwnOpen)(next)
  }
  return (
    <AlertDialog open={openFromOutside ?? ownOpen} onOpenChange={change}>
      {trigger && <AlertDialogTrigger render={trigger} />}
      <AlertDialogContent finalFocus={returnFocusTo}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{children}</AlertDialogDescription>
        </AlertDialogHeader>
        <FormMessage>{message}</FormMessage>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('Keep it')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={() =>
              save(onDelete, () => {
                change(false)
                onDeleted?.()
              })
            }
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
