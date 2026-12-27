import { currentPerson, isAppOwner } from '@/server/person'
import { storageRoom } from '@/server/storage-usage'

/** How much room is left, asked before an upload. A route and not an action, because actions wait for each other and the
 * storage provider can be slow. */
export async function GET() {
  if (!(await currentPerson())) return new Response(null, { status: 401 })
  if (!(await isAppOwner())) return new Response(null, { status: 403 })
  return Response.json(await storageRoom(), { headers: { 'cache-control': 'private, no-store' } })
}
