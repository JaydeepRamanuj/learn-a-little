import { withSerwist } from '@serwist/turbopack'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Every page is private and different for each person, so there is no shell worth prerendering (decision D21).
  cacheComponents: false,
  // Both would write an AGENTS.md on `next dev`. CLAUDE.md already points to the bundled docs.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
}

export default withSerwist(nextConfig)
