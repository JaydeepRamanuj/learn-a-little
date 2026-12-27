import { askedFor } from '@/server/on-device'
import { currentPerson } from '@/server/person'
import { progressInput, recordProgress } from '@/server/progress'

/** Someone's place in an episode. A route and not an action, because a page that is closing can only send a beacon. */
export async function POST(request: Request) {
  // Before anything that takes a while. A page that closes sends its last place while an older one may be on its way.
  const arrivedAt = Date.now()
  const person = await currentPerson()
  if (!person || !askedFor(request, person)) return new Response(null, { status: 401 })
  const wanted = progressInput.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return new Response(null, { status: 400 })
  const outcome = await recordProgress(wanted.data, arrivedAt)
  if (typeof outcome === 'object') return Response.json(outcome, { status: 409 })
  return new Response(null, { status: outcome === 'saved' ? 204 : 404 })
}
