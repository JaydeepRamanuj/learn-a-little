import { getT } from '@/server/words'
import { PanelLeft } from 'lucide-react'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { OnDeviceProvider } from '@/components/offline/on-device'
import { SearchProvider } from '@/components/search/search'
import { Logo } from '@/components/shell/logo'
import { AppSidebar } from '@/components/shell/app-sidebar'
import { Crumbs } from '@/components/shell/crumbs'
import { Dock } from '@/components/shell/navigation'
import { UserMenu } from '@/components/shell/user-menu'
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { NewDay } from '@/components/shell/new-day'
import { PrefsProvider } from '@/components/shell/prefs'
import { ThemeSwitch } from '@/components/shell/theme-switch'
import { NoticeTimeZone } from '@/components/shell/time-zone'
import { Toaster } from '@/components/ui/sonner'
import { AddEpisodesButton, UploadsProvider } from '@/components/uploads/uploads'
import { storage } from '@/lib/storage'
import { listSeries } from '@/server/library'
import { currentSettings, isAppOwner, requirePerson } from '@/server/person'
import { dueCount, today } from '@/server/questions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getT()
  const person = await requirePerson()
  const [series, { timeZone, prefs, displayName, avatar }, due, day, runsApp, jar] = await Promise.all([
    listSeries(),
    currentSettings(),
    dueCount(),
    today(),
    isAppOwner(),
    cookies(),
  ])
  // Written by the sidebar itself when it is folded or opened.
  const sidebarOpen = jar.get('sidebar_state')?.value !== 'false'
  return (
    <PrefsProvider prefs={prefs}>
      <OnDeviceProvider personId={person.id}>
        <UploadsProvider
          runsApp={runsApp}
          mediaLimit={storage.limits.mediaBytes}
          series={series.filter(({ isOwn }) => isOwn).map(({ id, slug, title }) => ({ id, slug, title }))}
        >
          <SearchProvider>
            <SidebarProvider
              defaultOpen={sidebarOpen}
              style={
                {
                  '--sidebar-width': 'calc(15rem * var(--text-scale))',
                  '--sidebar-width-icon': 'calc(var(--control) + 1rem)',
                } as React.CSSProperties
              }
            >
              <a
                href="#main"
                className="sr-only z-50 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-4 focus:py-3"
              >
                {t('Skip to content')}
              </a>
              <AppSidebar due={due} series={series.map(({ slug, title }) => ({ slug, title }))} />
              <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur-md max-md:has-[~main_[data-watching]]:hidden">
                  <div className="flex min-h-14 items-center gap-2 px-4 py-1.5 md:px-6">
                    <Link
                      href="/"
                      aria-label={t('Learn-a-little, go to library')}
                      className="flex min-h-(--control) min-w-0 items-center rounded-lg md:hidden"
                    >
                      <Logo />
                    </Link>
                    <SidebarTrigger size="icon" className="-ml-2 max-md:hidden" aria-label={t('Show or hide the menu')}>
                      <PanelLeft />
                      <span aria-hidden="true" className="icon-label" data-label={t('Menu')} />
                    </SidebarTrigger>
                    <Crumbs
                      series={series.map(({ slug, title, episodes }) => ({
                        slug,
                        title,
                        episodes: episodes.map((one) => one.id),
                      }))}
                    />
                    <div className="ml-auto flex items-center gap-1.5">
                      <span className="max-md:hidden">
                        <ThemeSwitch />
                      </span>
                      <AddEpisodesButton inTopBar />
                      <UserMenu name={displayName} email={person.email} avatar={avatar} />
                    </div>
                  </div>
                </header>
                <main
                  id="main"
                  tabIndex={-1}
                  className="mx-auto w-full max-w-310 px-4 pt-5 pb-28 outline-none max-md:has-[[data-watching]]:pt-0 md:px-6 md:pt-7 md:pb-18"
                >
                  {children}
                </main>
              </div>
              <Dock due={due} />
              {timeZone ? <NewDay timeZone={timeZone} day={day} /> : <NoticeTimeZone />}
              <Toaster position="bottom-center" mobileOffset={{ bottom: '92px' }} />
            </SidebarProvider>
          </SearchProvider>
        </UploadsProvider>
      </OnDeviceProvider>
    </PrefsProvider>
  )
}
