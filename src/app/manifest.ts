import type { MetadataRoute } from 'next'

/** Lets a phone or laptop install the app. There is no service worker until downloads need one (decision D18). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Learn-a-little',
    short_name: 'Learn-a-little',
    description: 'Watch, take notes, and remember the main ideas.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f1f6f6',
    theme_color: '#f1f6f6',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Phones cut this one to their own shape, so the drawing stays well inside.
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
