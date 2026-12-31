import Link from 'next/link'
import { OnDeviceProvider } from '@/components/offline/on-device'
import { SignOut } from '@/components/offline/sign-out'
import { SearchButton, SearchProvider } from '@/components/search/search'
import { Logo } from '@/components/shell/logo'
import { Dock, TopNavigation } from '@/components/shell/navigation'
import { NewDay } from '@/components/shell/new-day'
import { PrefsProvider } from '@/components/shell/prefs'
import { ThemeSwitch } from '@/components/shell/theme-switch'
import { NoticeTimeZone } from '@/components/shell/time-zone'
import { Toaster } from '@/components/ui/sonner'
import { AddEpisodesButton, UploadsProvider } from '@/components/uploads/uploads'
import { listSeries } from '@/server/library'
import { currentSettings, isAppOwner, requirePerson } from '@/server/person'
import { dueCount, today } from '@/server/questions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const person = await requirePerson()
  const [series, { timeZone, prefs }, due, day, isOwner] = await Promise.all([
    listSeries(),
    currentSettings(),
    dueCount(),
    today(),
    isAppOwner(),
  ])
  return (
    <PrefsProvider prefs={prefs}>
      <OnDeviceProvider personId={person.id}>
        <UploadsProvider
          series={series.filter(({ isOwn }) => isOwn).map(({ id, slug, title }) => ({ id, slug, title }))}
        >
          <SearchProvider>
            <a
              href="#main"
              className="sr-only z-50 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-4 focus:py-3"
            >
              Skip to content
            </a>
            <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur-md max-md:has-[~main_[data-watching]]:hidden">
              <div className="mx-auto flex min-h-14.5 max-w-310 items-center gap-1.5 px-4 md:min-h-16 md:gap-5 md:px-6">
                <Link
                  href="/"
                  aria-label="Learn-a-little, go to library"
                  className="flex min-h-(--control) items-center rounded-lg"
                >
                  <Logo />
                </Link>
                <TopNavigation due={due} isOwner={isOwner} />
                <div className="ml-auto flex min-w-0">
                  <SearchButton />
                  <ThemeSwitch />
                  <SignOut />
                  {isOwner && (
                    <span className="ml-1.5 flex">
                      <AddEpisodesButton inTopBar />
                    </span>
                  )}
                </div>
              </div>
            </header>
            <main
              id="main"
              tabIndex={-1}
              className="mx-auto max-w-310 px-4 pt-5 pb-28 outline-none max-md:has-[[data-watching]]:pt-0 md:px-6 md:pt-9 md:pb-18"
            >
              {children}
            </main>
            <Dock due={due} isOwner={isOwner} />
            {timeZone ? <NewDay timeZone={timeZone} day={day} /> : <NoticeTimeZone />}
            <Toaster position="bottom-center" mobileOffset={{ bottom: '92px' }} />
          </SearchProvider>
        </UploadsProvider>
      </OnDeviceProvider>
    </PrefsProvider>
  )
}
