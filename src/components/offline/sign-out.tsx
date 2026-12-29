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

/** Signs out on this device, and removes everything it kept. Says so first when something would be lost. */
export function SignOut() {
  const device = useDevice()
  const [busy, setBusy] = useState(false)
  const [losing, setLosing] = useState<ReturnType<typeof wouldLose>>()
  const button = useRef<HTMLButtonElement>(null)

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
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label="Sign out"
        disabled={busy}
        onClick={press}
      >
        <LogOut />
      </Button>
      <AlertDialog open={!!losing} onOpenChange={(open) => !open && setLosing(undefined)}>
        <AlertDialogContent finalFocus={button}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out on this device?</AlertDialogTitle>
            <AlertDialogDescription>
              {[
                losing?.downloads &&
                  (losing.downloads === 1
                    ? 'The downloaded episode is removed from it.'
                    : `The ${losing.downloads} downloaded episodes are removed from it.`),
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
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={leave}>
              {busy ? 'Signing out…' : 'Sign out'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
