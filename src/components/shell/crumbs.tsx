'use client'

import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment } from 'react'

export interface CrumbSeries {
  slug: string
  title: string
  episodes: string[]
}

const SCREENS: Record<string, string> = {
  '/': 'Library',
  '/review': 'Review',
  '/settings': 'Settings',
  '/how-to': 'How to use',
}

/** Where this page is, from the library down. The last part is this page. */
function crumbsFor(path: string, series: CrumbSeries[]): { label: string; href?: string }[] {
  if (SCREENS[path]) return [{ label: SCREENS[path] }]
  const [, kind, id] = path.split('/')
  const inside =
    kind === 'series' ? series.find((one) => one.slug === id) : series.find((one) => one.episodes.includes(id!))
  if (!inside) return []
  const library = { label: 'Library', href: '/' }
  if (kind === 'series') return [library, { label: inside.title }]
  return [
    library,
    { label: inside.title, href: `/series/${inside.slug}` },
    { label: `${kind === 'quiz' ? 'Quiz, episode' : 'Episode'} ${inside.episodes.indexOf(id!) + 1}` },
  ]
}

export function Crumbs({ series }: { series: CrumbSeries[] }) {
  const crumbs = crumbsFor(usePathname(), series)
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 max-md:hidden">
      <ol className="flex items-center gap-1.5 text-muted-foreground">
        {crumbs.map(({ label, href }, index) => (
          <Fragment key={index}>
            {index > 0 && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
            <li className="min-w-0 truncate">
              {href ? (
                <Link href={href} className="rounded-sm hover:text-foreground">
                  {label}
                </Link>
              ) : (
                <span aria-current="page" className="font-medium text-foreground">
                  {label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  )
}
