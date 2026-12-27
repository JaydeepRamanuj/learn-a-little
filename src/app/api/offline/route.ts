import { askedFor, deviceCopy, episodeIds } from '@/server/on-device'
import { currentPerson } from '@/server/person'

/**
 * Episodes to keep on a device, with the addresses of their files. An episode that is missing from the answer isn't
 * there any more. A route and not an action, because it can be given up, and must not hold up anything else.
 */
export async function GET(request: Request) {
  const person = await currentPerson()
  if (!person || !askedFor(request, person)) return new Response(null, { status: 401 })
  const ids = episodeIds(request)
  if (!ids) return new Response(null, { status: 400 })
  const copies = await Promise.all(ids.map(deviceCopy))
  return Response.json(
    copies.filter((copy) => copy !== null),
    { headers: { 'cache-control': 'no-store' } },
  )
}
