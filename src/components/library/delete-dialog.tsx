'use client'

import { useT } from '@/components/shell/words'
import { useState, type ReactElement, type ReactNode, type RefObject } from 'react'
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
  /** On the button while it happens. */
  busy?: string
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
  busy = 'Deleting…',
  onDelete,
  onDeleted,
}: Props & {
  trigger?: ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  returnFocusTo?: RefObject<HTMLElement | null>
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
            disabled={pending}
            onClick={() =>
              save(onDelete, () => {
                change(false)
                onDeleted?.()
              })
            }
          >
            {pending ? busy : action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
