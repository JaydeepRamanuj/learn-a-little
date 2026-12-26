import { applyChange, changeInput } from '@/server/capture'
import { currentPerson } from '@/server/person'

/** Notes and unclear moments. A route and not an action, because a page that is closing must still be able to save. */
export async function POST(request: Request) {
  const person = await currentPerson()
  if (!person) return new Response(null, { status: 401 })
  const wanted = changeInput.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return new Response(null, { status: 400 })
  return new Response(null, { status: (await applyChange(person.id, wanted.data)) === 'saved' ? 204 : 404 })
}
