import { NetworkOnly, Serwist, type PrecacheEntry, type SerwistGlobalConfig } from 'serwist'

declare const self: SerwistGlobalConfig & { __SW_MANIFEST: (PrecacheEntry | string)[] | undefined }

/**
 * Keeps the app's own files and the page for downloads, and nothing else. Every other request goes past it: pages and
 * answers hold someone's data, and addresses of videos are signed. What is downloaded is kept in the browser's own
 * database (src/lib/offline/shelf.ts), not here.
 */
const worker = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // Pages always come from the server, so an old worker has nothing worth waiting for.
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // An address under /api/ is a download, or an answer for a program.
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin && request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
      handler: new NetworkOnly(),
    },
  ],
  fallbacks: { entries: [{ url: '/offline', matcher: () => true }] },
})

worker.addEventListeners()
