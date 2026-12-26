import { currentPerson } from '@/server/person'
import { progressInput, recordProgress } from '@/server/progress'

/** Someone's place in an episode. A route and not an action, because a page that is closing can only send a beacon. */
export async function POST(request: Request) {
  if (!(await currentPerson())) return new Response(null, { status: 401 })
  const wanted = progressInput.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return new Response(null, { status: 400 })
  return new Response(null, { status: (await recordProgress(wanted.data)) ? 204 : 404 })
}
