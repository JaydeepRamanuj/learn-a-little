'use client'

import { useT } from '@/components/shell/words'
import { CircleHelp, History, MonitorPlay, Settings } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment } from 'react'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { DockSearch } from '@/components/search/search'
import { cn } from '@/lib/utils'

/** Only screens that exist. */
const SCREENS = [
  { href: '/', label: 'Library' as const, icon: MonitorPlay, inside: ['/series', '/watch', '/quiz'] },
  { href: '/review', label: 'Review' as const, icon: History, inside: [] as string[] },
  { href: '/settings', label: 'Settings' as const, icon: Settings, inside: [] as string[] },
  { href: '/how-to', label: 'How to use' as const, short: 'Help' as const, icon: CircleHelp, inside: [] as string[] },
]

const isCurrent = (path: string, screen: (typeof SCREENS)[number]) =>
  path === screen.href || screen.inside.some((start) => path === start || path.startsWith(`${start}/`))

/** Questions come from the owner's own notes, so invited people never have any. */
const screensFor = (isOwner: boolean) => SCREENS.filter(({ href }) => isOwner || href !== '/review')

/** How many questions came back. */
function Due({ count, className }: { count: number; className?: string }) {
  const t = useT()
  if (!count) return null
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'grid h-5.25 min-w-5.25 place-items-center rounded-full bg-primary px-1.5 text-xs leading-none font-semibold text-primary-foreground tabular-nums',
          className,
        )}
      >
        {count > 99 ? '99+' : count}
      </span>
      <span className="sr-only">, {t('{count} due', { count })}</span>
    </>
  )
}

/** Down the side, from tablet size up. */
export function SideNavigation({
  due,
  isOwner,
  series,
}: {
  due: number
  isOwner: boolean
  series: { slug: string; title: string }[]
}) {
  const t = useT()
  const path = usePathname()
  return (
    <>
      <SidebarGroup>
        <SidebarGroupContent>
          <nav aria-label={t('Main')}>
            <SidebarMenu className="gap-1">
              {screensFor(isOwner).map((screen) => (
                <SidebarMenuItem key={screen.href}>
                  <SidebarMenuButton
                    isActive={isCurrent(path, screen)}
                    tooltip={t(screen.label)}
                    render={<Link href={screen.href} aria-current={isCurrent(path, screen) ? 'page' : undefined} />}
                  >
                    <screen.icon aria-hidden="true" />
                    <span className="truncate group-data-[collapsible=icon]:sr-only">{t(screen.label)}</span>
                    {screen.href === '/review' && (
                      <Due count={due} className="ml-auto group-data-[collapsible=icon]:hidden" />
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroupContent>
      </SidebarGroup>
      {series.length > 0 && (
        <SidebarGroup className="simple-hide group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel className="text-xs">{t('Series')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {series.map(({ slug, title }) => (
                <SidebarMenuItem key={slug}>
                  <SidebarMenuButton
                    isActive={path === `/series/${slug}`}
                    render={<Link href={`/series/${slug}`} />}
                    className="text-muted-foreground"
                  >
                    <span className="truncate">{title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}
    </>
  )
}

const IN_DOCK =
  'relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium text-muted-foreground aria-[current=page]:text-brand-text'

/** Along the bottom of a phone, within reach of a thumb. */
export function Dock({ due, isOwner }: { due: number; isOwner: boolean }) {
  const t = useT()
  const path = usePathname()
  return (
    <nav
      aria-label={t('Main')}
      data-dock=""
      className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-card px-1.5 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:hidden"
    >
      {screensFor(isOwner).map((screen) => (
        <Fragment key={screen.href}>
          {screen.href === '/settings' && <DockSearch className={cn(IN_DOCK, 'h-auto px-0')} />}
          <Link href={screen.href} aria-current={isCurrent(path, screen) ? 'page' : undefined} className={IN_DOCK}>
            <screen.icon className="size-5" aria-hidden="true" />
            {t('short' in screen ? screen.short! : screen.label)}
            {screen.href === '/review' && (
              <Due
                count={due}
                className="absolute top-0.5 left-[calc(50%+0.4rem)] h-4.5 min-w-4.5 px-1 text-[0.8125rem]"
              />
            )}
          </Link>
        </Fragment>
      ))}
    </nav>
  )
}
