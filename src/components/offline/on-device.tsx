'use client'

import { translate, type Phrase, type Values } from '@/lib/i18n'
import type { Language } from '@/lib/prefs'
import { usePathname, useRouter } from 'next/navigation'
import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { toast } from 'sonner'
import { writing } from '@/components/capture/connect'
import type { Download } from '@/lib/offline/downloads'
import { isWaiting, notTold, onDevice, onNews, sendKept, told, welcome, type OnDevice } from './device'

const FIRST_RETRY = 2000
const LAST_RETRY = 60_000

const Device = createContext<OnDevice | null>(null)
const NONE: Download[] = []

export const useDevice = () => use(Device)!
export function useDownloads(): Download[] {
  const { downloads } = useDevice()
  return useSyncExternalStore(downloads.subscribe, downloads.getState, () => NONE)
}

const hearNetwork = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}
export const useOnline = () =>
  useSyncExternalStore(
    hearNetwork,
    () => navigator.onLine,
    () => true,
  )

/**
 * Holds what this browser keeps for someone, above the pages: downloads go on while they look around, and what was
 * written without a connection is sent from any page.
 */
export function OnDeviceProvider({ personId, children }: { personId: string; children: ReactNode }) {
  const [device] = useState(() => onDevice(personId))
  const { downloads } = device
  const router = useRouter()
  const path = usePathname()

  useEffect(() => {
    // In development the files change all the time, and there is nothing to keep.
    if (process.env.NODE_ENV === 'production')
      void navigator.serviceWorker?.register('/serwist/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {})
  }, [])

  useEffect(() => {
    let gone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = async (pause = FIRST_RETRY) => {
      clearTimeout(timer)
      const sent = await sendKept(device).catch(() => false)
      const aside = notTold(personId)
      // Read when it is said, from the page: the language may have been changed since the effect began.
      const t = (phrase: Phrase, values?: Values) =>
        translate(document.documentElement.lang as Language, phrase, values)
      if (aside.length)
        toast.error(
          aside.length === 1
            ? t('Something you wrote couldn’t be saved')
            : t('{count} things couldn’t be saved', { count: aside.length }),
          {
            id: 'not-saved',
            duration: 15_000,
            action: { label: t('Show'), onClick: () => router.push('/settings#not-saved') },
            // Not when it is shown: the page may be left before anyone has read it.
            onDismiss: () => told(personId),
            onAutoClose: () => told(personId),
          },
        )
      // The page was made before the server heard of it.
      if (sent) router.refresh()
      // A network that is just back often fails the first request.
      clearTimeout(timer)
      if (!gone && navigator.onLine && isWaiting(device))
        timer = setTimeout(() => void send(Math.min(pause * 2, LAST_RETRY)), pause)
    }
    const now = () => void send()
    const back = () => document.visibilityState === 'visible' && void send()
    void send()
    window.addEventListener('online', now)
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      clearTimeout(timer)
      window.removeEventListener('online', now)
      document.removeEventListener('visibilitychange', back)
    }
    // Also when going to another page: what the last one couldn't send is free then.
  }, [device, personId, router, path])

  useEffect(() => {
    const start = async () => {
      await welcome(device)
      await downloads.open()
      // First, because the server's places and notes are older until then.
      await sendKept(device)
      const waiting = device.places.waiting().map(({ episodeId }) => episodeId)
      if (navigator.onLine) await downloads.refresh([...(await writing()), ...waiting])
    }
    // Storage can be switched off. Then nothing is downloaded, and everything else works.
    start().catch(() => {})
    const stopHearing = onNews((news) => {
      if (news === 'signed out') window.location.replace('/login')
      else downloads.look().catch(() => {})
    })
    const ask = (event: BeforeUnloadEvent) => downloads.busy && event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => {
      stopHearing()
      window.removeEventListener('beforeunload', ask)
    }
  }, [device, downloads])

  return <Device value={device}>{children}</Device>
}
