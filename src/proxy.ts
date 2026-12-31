import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { publicEnv } from '@/lib/env.public'

/**
 * Refreshes the session, because Server Components can't write cookies, and sends signed-out visitors to login.
 * It must stay beside `app/`; anywhere else it silently never runs. It is a convenience, not the lock: every page and
 * action still checks for itself, and row-level security is behind them.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changed, headers) {
        for (const { name, value } of changed) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of changed) response.cookies.set(name, value, options)
        // Keeps a cache from giving one person's session to another.
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
      },
    },
  })

  // Nothing may come between making the client and this call, or people get signed out at random.
  const { data } = await supabase.auth.getClaims()

  const { pathname, search } = request.nextUrl
  // Whoever opens an invitation, has a code or sets a new password may have no account yet, or not be signed in. A
  // disabled account is banned, so its token no longer counts as signed in here, and it still has to be signed out.
  const isOpen = ['/login', '/register', '/signed-out'].includes(pathname) || /^\/(join|reset)\//.test(pathname)
  // Route handlers answer for themselves; a redirect to a page would only confuse whoever called them.
  if (data?.claims || isOpen || pathname.startsWith('/api/')) return response

  const login = new URL('/login', request.url)
  if (pathname !== '/' || search) login.searchParams.set('next', pathname + search)
  const redirect = NextResponse.redirect(login)
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}

export const config = {
  // Uploads to the local storage driver stay out: a request that passes through here is cut off at 10 MB.
  // The manifest and icons do too: browsers ask for them without saying who it is, and install nothing from a redirect.
  // So do the fonts for PDFs, which are nobody's secret, and what works without a connection: it holds nothing personal.
  matcher: [
    '/((?!api/dev-storage|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|icons/|pdfjs/|offline$|serwist/).*)',
  ],
}
