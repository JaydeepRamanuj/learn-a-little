import { applyChange, capturedInAll, changeInput } from '@/server/capture'
import { askedFor, episodeIds } from '@/server/on-device'
import { currentPerson } from '@/server/person'

/** Notes and unclear moments. A route and not an action, because a page that is closing must still be able to save. */
export async function POST(request: Request) {
  const person = await currentPerson()
  if (!person || !askedFor(request, person)) return new Response(null, { status: 401 })
  const wanted = changeInput.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return new Response(null, { status: 400 })
  return new Response(null, { status: (await applyChange(person.id, wanted.data)) === 'saved' ? 204 : 404 })
}

/** What the server has for some episodes, before a device sends what it kept. */
export async function GET(request: Request) {
  const person = await currentPerson()
  if (!person || !askedFor(request, person)) return new Response(null, { status: 401 })
  const ids = episodeIds(request)
  if (!ids) return new Response(null, { status: 400 })
  return Response.json(await capturedInAll(ids, person.id), { headers: { 'cache-control': 'no-store' } })
}
