import { askSeries, questionInput } from '@/server/ask'
import { currentPerson } from '@/server/person'

/** Google may think for a while. */
export const maxDuration = 60

/** A route and not an action: actions wait for each other, and an answer can take half a minute. */
export async function POST(request: Request) {
  if (!(await currentPerson())) return new Response(null, { status: 401 })
  const wanted = questionInput.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return new Response(null, { status: 400 })
  return Response.json(await askSeries(wanted.data), { headers: { 'cache-control': 'private, no-store' } })
}
