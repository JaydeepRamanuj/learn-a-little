import { currentPerson } from '@/server/person'
import { search } from '@/server/search'

const LONGEST_QUERY = 200

/** A route and not an action, because someone types faster than answers come, and an old question can be given up. */
export async function GET(request: Request) {
  if (!(await currentPerson())) return new Response(null, { status: 401 })
  const query = (new URL(request.url).searchParams.get('q') ?? '').slice(0, LONGEST_QUERY)
  return Response.json(await search(query), { headers: { 'cache-control': 'private, no-store' } })
}
