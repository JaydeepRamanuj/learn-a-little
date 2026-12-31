'use client'

import { Download, X } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'

/** What a browser hands over when it is ready to install the app: Chrome, Edge and Samsung Internet do. */
interface InstallOffer extends Event {
  prompt(): Promise<void>
}

declare global {
  interface Window {
    __installOffer?: InstallOffer
  }
}

/**
 * `installed`: open as the installed app, or installed just now. `offer`: the browser will open its own prompt.
 * `apple`: an iPhone or iPad, where Safari installs it from its Share menu. `other`: the browser decides by itself, or
 * can't. `unknown`: on the server, and until the page is taken over.
 */
export type InstallWay = 'installed' | 'offer' | 'apple' | 'other' | 'unknown'

const STANDALONE = '(display-mode: standalone)'

function subscribe(changed: () => void) {
  const standalone = window.matchMedia(STANDALONE)
  window.addEventListener('installchange', changed)
  standalone.addEventListener('change', changed)
  return () => {
    window.removeEventListener('installchange', changed)
    standalone.removeEventListener('change', changed)
  }
}

function currentWay(): InstallWay {
  const installedNow = (window as { __installed?: boolean }).__installed
  // Safari on iPhone says so in its own way.
  const homeScreen = (navigator as { standalone?: boolean }).standalone
  if (installedNow || homeScreen || window.matchMedia(STANDALONE).matches) return 'installed'
  if (window.__installOffer) return 'offer'
  // An iPad asks for pages as a Mac does, but a Mac has no touch screen.
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  return apple ? 'apple' : 'other'
}

export function useInstallWay(): InstallWay {
  return useSyncExternalStore(subscribe, currentWay, () => 'unknown')
}

/** Opens the browser's own prompt. An offer can be used once; the browser may make another later. */
async function openOffer() {
  const offer = window.__installOffer
  if (!offer) return
  window.__installOffer = undefined
  window.dispatchEvent(new Event('installchange'))
  await offer.prompt()
}

const HOW_ON_APPLE = 'In Safari, tap Share, then Add to Home Screen.'

const DISMISSED = 'install-card-dismissed'

const subscribeStorage = (changed: () => void) => {
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}

/** A small card on the library, until the app is installed or someone says "Not now" on this device. */
export function InstallCard() {
  const way = useInstallWay()
  const stored = useSyncExternalStore(
    subscribeStorage,
    () => localStorage.getItem(DISMISSED) === 'yes',
    () => true,
  )
  const [dismissedNow, setDismissedNow] = useState(false)
  if (stored || dismissedNow || (way !== 'offer' && way !== 'apple')) return null
  const dismiss = () => {
    localStorage.setItem(DISMISSED, 'yes')
    setDismissedNow(true)
  }
  return (
    <section
      aria-labelledby="install-card"
      className="mb-9 flex items-start gap-3.5 rounded-xl bg-card p-4 ring-1 ring-foreground/10 md:mb-13 md:items-center md:p-5"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
        <Download />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="install-card" className="text-base font-semibold">
          Install Learn-a-little
        </h2>
        <p className="text-muted-foreground">
          {way === 'apple'
            ? `Open it from your Home Screen, without the browser around it. ${HOW_ON_APPLE}`
            : 'Open it from your home screen, without the browser around it.'}
        </p>
        {way === 'offer' && (
          <Button className="mt-3" onClick={openOffer}>
            Install
          </Button>
        )}
      </div>
      <Button variant="ghost" size="icon" className="-mt-1.5 -mr-1.5 shrink-0" aria-label="Not now" onClick={dismiss}>
        <X />
      </Button>
    </section>
  )
}

/** The Install app section of Settings: it says what this browser can do. */
export function InstallChoice() {
  const way = useInstallWay()
  if (way === 'unknown') return <p className="text-muted-foreground">Looking at what this browser can do…</p>
  if (way === 'installed') return <p className="text-muted-foreground">Installed on this device.</p>
  if (way === 'apple') return <p className="text-muted-foreground">{HOW_ON_APPLE}</p>
  if (way === 'offer')
    return (
      <>
        <p className="mb-3.5 text-muted-foreground">Open it from your home screen, without the browser around it.</p>
        <Button variant="outline" onClick={openOffer}>
          <Download data-icon="inline-start" />
          Install app
        </Button>
      </>
    )
  return (
    <p className="text-muted-foreground">
      Your browser keeps it in its menu: look for Install app or Add to Home screen. Some browsers, such as Firefox on a
      computer, can&rsquo;t install apps.
    </p>
  )
}
