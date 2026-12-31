'use client'

import { LogOut } from 'lucide-react'
import { useRef, useState } from 'react'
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
import { Button } from '@/components/ui/button'
import { NO_CONNECTION } from '@/hooks/use-save'
import { signOut } from '@/server/auth'
import { forgetEverything, sendKept, wouldLose } from './device'
import { useDevice } from './on-device'

const LONGEST_WAIT = 4000

/**
 * Signs out on this device, and removes everything it kept. Always asks first, in one dialog that also says what would
 * be lost. While it is open, what waits is sent if it can be, and the dialog says what is still left.
 */
export function SignOut() {
  const device = useDevice()
  const [asking, setAsking] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [losing, setLosing] = useState<ReturnType<typeof wouldLose>>()
  const sending = useRef<Promise<unknown>>(undefined)
  const button = useRef<HTMLButtonElement>(null)

  /** Most of what waits can still be saved. Never waits longer than LONGEST_WAIT. */
  const sendWhatWaits = () =>
    Promise.race([sendKept(device).catch(() => {}), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT))])

  const ask = () => {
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
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label="Sign out"
        onClick={ask}
      >
        <LogOut />
      </Button>
      <AlertDialog open={asking} onOpenChange={(open) => !leaving && setAsking(open)}>
        <AlertDialogContent finalFocus={button}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out on this device?</AlertDialogTitle>
            <AlertDialogDescription>
              {[
                losing?.downloads
                  ? losing.downloads === 1
                    ? 'The downloaded episode is removed from it.'
                    : `The ${losing.downloads} downloaded episodes are removed from it.`
                  : 'Anything kept here for watching offline is removed from it.',
                losing?.unsent &&
                  `${losing.unsent === 1 ? 'One thing' : `${losing.unsent} things`} you wrote or watched here ${losing.unsent === 1 ? 'isn’t' : 'aren’t'} saved yet, and would be lost.`,
                losing?.others &&
                  'Someone else who used this device wrote or watched things that aren’t saved yet. Those would be lost too.',
              ]
                .filter(Boolean)
                .join(' ')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leaving}>Stay signed in</AlertDialogCancel>
            <AlertDialogAction variant="destructive" pending={leaving} onClick={leave}>
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
