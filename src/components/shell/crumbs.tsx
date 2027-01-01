'use client'

import type { Phrase, T } from '@/lib/i18n'
import { useT } from '@/components/shell/words'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment } from 'react'

export interface CrumbSeries {
  slug: string
  title: string
  episodes: string[]
}

const SCREENS: Record<string, Phrase> = {
  '/': 'Library',
  '/review': 'Review',
  '/settings': 'Settings',
  '/how-to': 'How to use',
}

/** Where this page is, from the library down. The last part is this page. */
function crumbsFor(t: T, path: string, series: CrumbSeries[]): { label: string; href?: string }[] {
  if (SCREENS[path]) return [{ label: t(SCREENS[path]) }]
  const [, kind, id] = path.split('/')
  const inside =
    kind === 'series' ? series.find((one) => one.slug === id) : series.find((one) => one.episodes.includes(id!))
  if (!inside) return []
  const library = { label: t('Library'), href: '/' }
  if (kind === 'series') return [library, { label: inside.title }]
  return [
    library,
    { label: inside.title, href: `/series/${inside.slug}` },
    {
      label: t(kind === 'quiz' ? 'Quiz, episode {number}' : 'Episode {number}', {
        number: inside.episodes.indexOf(id!) + 1,
      }),
    },
  ]
}

export function Crumbs({ series }: { series: CrumbSeries[] }) {
  const t = useT()
  const crumbs = crumbsFor(t, usePathname(), series)
  return (
    <nav aria-label={t('Breadcrumb')} className="min-w-0 max-md:hidden">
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
