'use client'

import { MonitorPlay, Settings } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment } from 'react'
import { DockSearch } from '@/components/search/search'
import { cn } from '@/lib/utils'

/** Only screens that exist. Add Review here when it is built. */
const SCREENS = [
  { href: '/', label: 'Library', icon: MonitorPlay, inside: ['/series', '/watch'] },
  { href: '/settings', label: 'Settings', icon: Settings, inside: [] as string[] },
]

const isCurrent = (path: string, screen: (typeof SCREENS)[number]) =>
  path === screen.href || screen.inside.some((start) => path === start || path.startsWith(`${start}/`))

/** In the top bar, from tablet size up. */
export function TopNavigation() {
  const path = usePathname()
  return (
    <nav aria-label="Main" className="hidden gap-1 md:flex">
      {SCREENS.map((screen) => (
        <Link
          key={screen.href}
          href={screen.href}
          aria-current={isCurrent(path, screen) ? 'page' : undefined}
          className={cn(
            'flex min-h-11 items-center rounded-lg px-3.5 font-medium text-muted-foreground transition-colors',
            'hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground',
          )}
        >
          {screen.label}
        </Link>
      ))}
    </nav>
  )
}

const IN_DOCK =
  'flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium text-muted-foreground aria-[current=page]:text-brand-text'

/** Along the bottom of a phone, within reach of a thumb. */
export function Dock() {
  const path = usePathname()
  return (
    <nav
      aria-label="Main"
      data-dock=""
      className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-card px-1.5 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:hidden"
    >
      {SCREENS.map((screen) => (
        <Fragment key={screen.href}>
          {screen.href === '/settings' && <DockSearch className={cn(IN_DOCK, 'h-auto px-0')} />}
          <Link href={screen.href} aria-current={isCurrent(path, screen) ? 'page' : undefined} className={IN_DOCK}>
            <screen.icon className="size-5" aria-hidden="true" />
            {screen.label}
          </Link>
        </Fragment>
      ))}
    </nav>
  )
}
