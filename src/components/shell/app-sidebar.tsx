import { getT } from '@/server/words'
import Link from 'next/link'
import { SearchButton } from '@/components/search/search'
import { Logo, LogoMark } from '@/components/shell/logo'
import { SideNavigation } from '@/components/shell/navigation'
import { Sidebar, SidebarContent, SidebarHeader } from '@/components/ui/sidebar'

/** Beside every page on a laptop. It folds away to a strip of icons. */
export async function AppSidebar(props: React.ComponentProps<typeof SideNavigation>) {
  const t = await getT()
  return (
    <Sidebar collapsible="icon">
      {/* A landmark, so that nothing on the page stands outside one. */}
      <aside aria-label={t('Menu')} className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader className="gap-3 p-2 group-data-[collapsible=icon]:items-center">
          <Link
            href="/"
            aria-label={t('Learn-a-little, go to library')}
            className="flex min-h-(--control) items-center overflow-hidden rounded-lg px-1"
          >
            <span className="group-data-[collapsible=icon]:hidden">
              <Logo />
            </span>
            <LogoMark className="hidden h-5 w-6.5 group-data-[collapsible=icon]:block" />
          </Link>
          <SearchButton className="group-data-[collapsible=icon]:w-(--control) group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0" />
        </SidebarHeader>
        <SidebarContent>
          <SideNavigation {...props} />
        </SidebarContent>
      </aside>
    </Sidebar>
  )
}
