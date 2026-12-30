import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isActive } from '@/server/person'

/**
 * Where a page sends someone whose account was disabled: a page can't change cookies, a route can. It signs out only
 * those, so a link here does nothing to anyone else.
 */
export async function GET(request: Request) {
  if (await isActive()) return NextResponse.redirect(new URL('/', request.url))
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: 'local' })
  return NextResponse.redirect(new URL('/login?disabled=1', request.url))
}
