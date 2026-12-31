import { withSerwist } from '@serwist/turbopack'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Every page is private and different for each person, so there is no shell worth prerendering (decision D21).
  cacheComponents: false,
  // Both would write an AGENTS.md on `next dev`. CLAUDE.md already points to the bundled docs.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Subtitle files up to 2 MB, and the lines of a long episode, are sent to actions. Vercel takes 4.5 MB (D177).
    serverActions: { bodySizeLimit: '4mb' },
  },
  poweredByHeader: false,
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
}

export default withSerwist(nextConfig)
