'use client'

import { useT } from '@/components/shell/words'
import { useRef, useState, type RefObject } from 'react'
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
 * Signs out on this device, and removes everything it kept. Always asks first, in one dialog that also says what would
 * be lost. While it is open, what waits is sent if it can be, and the dialog says what is still left. Put `dialog` on
 * the page. `from` gets the focus back when the person stays.
 */
export function useSignOut(from: RefObject<HTMLElement | null>) {
  const t = useT()
  const device = useDevice()
  const [asking, setAsking] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [losing, setLosing] = useState<ReturnType<typeof wouldLose>>()
  const sending = useRef<Promise<unknown>>(undefined)

  /** Most of what waits can still be saved. Never waits longer than LONGEST_WAIT. */
  const sendWhatWaits = () =>
    Promise.race([sendKept(device).catch(() => {}), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT))])

  const press = () => {
    setLosing(wouldLose(device))
    setAsking(true)
    const sent = sendWhatWaits()
    sending.current = sent
    void sent.then(() => sending.current === sent && setLosing(wouldLose(device)))
  }
  const leave = async () => {
    setLeaving(true)
    await sending.current
    try {
      await signOut()
    } catch {
      setLeaving(false)
      return void toast.error(NO_CONNECTION)
    }
    await forgetEverything(device)
    // A full load, so that nothing kept in memory is left either.
    window.location.replace('/login')
  }
  const dialog = (
    <AlertDialog open={asking} onOpenChange={(open) => !leaving && setAsking(open)}>
      <AlertDialogContent finalFocus={from}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('Sign out on this device?')}</AlertDialogTitle>
          <AlertDialogDescription>
            {[
              losing?.downloads
                ? losing.downloads === 1
                  ? t('The downloaded episode is removed from it.')
                  : t('The {count} downloaded episodes are removed from it.', { count: losing.downloads })
                : t('Anything kept here for watching offline is removed from it.'),
              losing?.unsent &&
                (losing.unsent === 1
                  ? t('One thing you wrote or watched here isn’t saved yet, and would be lost.')
                  : t('{count} things you wrote or watched here aren’t saved yet, and would be lost.', {
                      count: losing.unsent,
                    })),
              losing?.others &&
                t(
                  'Someone else who used this device wrote or watched things that aren’t saved yet. Those would be lost too.',
                ),
            ]
              .filter(Boolean)
              .join(' ')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={leaving}>{t('Stay signed in')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" pending={leaving} onClick={leave}>
            {t('Sign out')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
  return { press, busy: leaving, dialog }
}
