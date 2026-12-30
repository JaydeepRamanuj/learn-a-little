import { randomUUID } from 'node:crypto'
import { createSerwistRoute } from '@serwist/turbopack'

/** The service worker, made once while the app is built. */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: 'src/app/sw.ts',
  useNativeEsbuild: true,
  esbuildOptions: { format: 'iife', sourcemap: false },
  // The app shell. Not the reader for PDFs, which is large and needs a connection anyway.
  globPatterns: ['.next/static/**/*.{js,css,woff2}'],
  // A worker's first file reads its settings from the part of its address after #, which a kept copy loses.
  globIgnores: ['**/node_modules/**/*', '.next/static/**/turbopack-worker-*.js'],
  // Each build has its own page.
  additionalPrecacheEntries: [{ url: '/offline', revision: randomUUID() }],
})
