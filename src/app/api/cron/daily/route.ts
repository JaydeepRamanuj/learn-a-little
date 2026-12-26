import { env } from '@/lib/env'
import { isSameSecret } from '@/lib/same-secret'
import { runDaily } from '@/server/daily'

/** Started once a day by Vercel, as vercel.json says. Vercel sends CRON_SECRET; without one set, nobody gets in. */
export async function GET(request: Request) {
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!isSameSecret(given, env().CRON_SECRET)) return new Response(null, { status: 401 })
  const result = await runDaily()
  // A failed run shows as failed in Vercel's log. Nobody else would tell.
  return Response.json(result, { status: result.ok ? 200 : 500 })
}
