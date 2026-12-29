const HERE = 'http://here.invalid'

/** Where to go after signing in. Anything that isn't a page of this app becomes the library. */
export function safeNext(next: string | string[] | undefined): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return '/'
  // Browsers drop tabs and line breaks, and read "\" as "/". Parsing first shows where the address really leads.
  const url = URL.parse(next, HERE)
  if (!url || url.origin !== HERE) return '/'
  // "/.//elsewhere" stays on this site here, but its path would be read as another site when used on its own.
  if (url.pathname.startsWith('//') || url.pathname === '/login') return '/'
  return url.pathname + url.search + url.hash
}
