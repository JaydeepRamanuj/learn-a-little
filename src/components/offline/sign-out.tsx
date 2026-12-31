'use client'

import { useT } from '@/components/shell/words'
import { useState, type RefObject } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { NO_CONNECTION } from '@/hooks/use-save'
import { signOut } from '@/server/auth'
import { forgetEverything, sendKept, wouldLose } from './device'
import { useDevice } from './on-device'

const LONGEST_WAIT = 4000

/**
 * Signs out on this device, and removes everything it kept. Says so first when something would be lost: put `dialog` on
 * the page. `from` gets the focus back when the person stays.
 */
export function useSignOut(from: RefObject<HTMLElement | null>) {
  const t = useT()
  const device = useDevice()
  const [busy, setBusy] = useState(false)
  const [losing, setLosing] = useState<ReturnType<typeof wouldLose>>()

  const leave = async () => {
    setBusy(true)
    try {
      await signOut()
    } catch {
      setBusy(false)
      return void toast.error(NO_CONNECTION)
    }
    await forgetEverything(device)
    // A full load, so that nothing kept in memory is left either.
    window.location.replace('/login')
  }
  const press = async () => {
    setBusy(true)
    // Most of what waits can still be saved.
    await Promise.race([sendKept(device).catch(() => {}), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT))])
    const now = wouldLose(device)
    if (!now.downloads && !now.unsent && !now.others) return leave()
    setBusy(false)
    setLosing(now)
  }
  const dialog = (
    <AlertDialog open={!!losing} onOpenChange={(open) => !open && setLosing(undefined)}>
      <AlertDialogContent finalFocus={from}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('Sign out on this device?')}</AlertDialogTitle>
          <AlertDialogDescription>
            {[
              losing?.downloads &&
                (losing.downloads === 1
                  ? t('The downloaded episode is removed from it.')
                  : t('The {count} downloaded episodes are removed from it.', { count: losing.downloads })),
              losing?.unsent &&
                (losing.unsent === 1
                  ? t('One thing you wrote or watched here isn’t saved yet, and would be lost.')
                  : t('{count} things you wrote or watched here aren’t saved yet, and would be lost.', {
                      count: losing.unsent,
                    })),
              losing?.others &&
                'Someone else who used this device wrote or watched things that aren’t saved yet. Those would be lost too.',
            ]
              .filter(Boolean)
              .join(' ')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('Stay signed in')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={leave}>
            {busy ? t('Signing out…') : t('Sign out')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
  return { press, busy, dialog }
}
