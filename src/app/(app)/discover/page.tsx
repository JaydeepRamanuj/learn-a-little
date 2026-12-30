import { Search } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { PictureOr } from '@/components/library/drawing'
import { Button, buttonVariants } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { seriesLength } from '@/lib/library/length'
import { cn } from '@/lib/utils'
import { discover } from '@/server/discover'
import { requirePerson } from '@/server/person'

export const metadata: Metadata = { title: 'Discover' }

/** Series that others shared with everyone with an account. */
export default async function DiscoverPage({ searchParams }: PageProps<'/discover'>) {
  await requirePerson()
  const asked = await searchParams
  const query = (typeof asked.q === 'string' ? asked.q : '').trim().slice(0, 200)
  const page = Math.max(0, Math.min(1000, Number.parseInt(typeof asked.page === 'string' ? asked.page : '', 10) || 0))
  const { series, more } = await discover({ query, page })
  const pageHref = (to: number) => {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (to) params.set('page', String(to))
    const search = params.toString()
    return search ? `/discover?${search}` : '/discover'
  }
  return (
    <>
      <h1 className="mb-2">Discover</h1>
      <p className="mb-6 max-w-[60ch] text-muted-foreground">
        Series that others shared with everyone. Open one to watch it, and add it to your library to keep it there.
      </p>
      <form action="/discover" role="search" className="mb-8 flex max-w-xl gap-2">
        <label htmlFor="discover-query" className="sr-only">
          Search by title or username
        </label>
        <Input
          id="discover-query"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Title or username"
          maxLength={200}
          autoComplete="off"
        />
        <Button type="submit" variant="outline">
          <Search data-icon="inline-start" />
          Search
        </Button>
      </form>
      {series.length === 0 ? (
        <Empty className="rounded-xl border border-dashed bg-card py-16">
          <EmptyHeader>
            <EmptyTitle className="text-xl font-semibold">
              {query ? `Nothing matches “${query}”` : page ? 'No more series' : 'Nothing shared with everyone yet'}
            </EmptyTitle>
            <EmptyDescription className="text-base">
              {query
                ? 'Try fewer words, or part of a username.'
                : page
                  ? 'Go back to the first page.'
                  : 'When someone shares a series with everyone, it shows up here.'}
            </EmptyDescription>
          </EmptyHeader>
          {(query || page > 0) && (
            <Link href="/discover" className={cn(buttonVariants({ variant: 'outline' }))}>
              Show all
            </Link>
          )}
        </Empty>
      ) : (
        <ul aria-label="Shared with everyone" className="grid gap-3.5 md:grid-cols-3 md:gap-5.5">
          {series.map((one) => (
            <li key={one.id}>
              <Link
                href={`/series/${one.slug}`}
                className="group grid grid-cols-[7.75rem_minmax(0,1fr)] items-center gap-3.75 rounded-xl md:block"
              >
                <div className="aspect-4/3 overflow-hidden rounded-xl transition-transform duration-200 md:mb-3.25 md:aspect-16/10 motion-safe:md:group-hover:-translate-y-1">
                  <PictureOr url={one.coverUrl} id={one.id} lazy />
                </div>
                <div className="min-w-0">
                  <h2 className="mb-0.75 line-clamp-3 text-xl wrap-anywhere">{one.title}</h2>
                  <p className="text-sm wrap-anywhere">
                    by <span className="font-medium">{one.username}</span>
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {seriesLength(one.episodes, one.duration)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 0 || more) && (
        <nav aria-label="Pages" className="mt-8 flex justify-between gap-3">
          {page > 0 ? (
            <Link href={pageHref(page - 1)} className={cn(buttonVariants({ variant: 'outline' }))}>
              Newer
            </Link>
          ) : (
            <span />
          )}
          {more && (
            <Link href={pageHref(page + 1)} className={cn(buttonVariants({ variant: 'outline' }))}>
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  )
}
