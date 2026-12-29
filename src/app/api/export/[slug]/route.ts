import { seriesAsMarkdown } from '@/lib/export/markdown'
import { getSeries } from '@/server/library'
import { currentPerson } from '@/server/person'

/** The notes of a series, as a file. */
export async function GET(_request: Request, { params }: RouteContext<'/api/export/[slug]'>) {
  if (!(await currentPerson())) return new Response(null, { status: 401 })
  const series = await getSeries((await params).slug)
  if (!series) return new Response(null, { status: 404 })
  return new Response(seriesAsMarkdown(series), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      // A slug holds only small letters, digits and hyphens. The database sees to that.
      'content-disposition': `attachment; filename="${series.slug}-notes.md"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
