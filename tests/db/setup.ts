import { existsSync } from 'node:fs'

// Written by scripts/session-setup.sh from the local Supabase stack.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
if (!url) throw new Error('Run ./scripts/session-setup.sh first: .env.local is missing.')
// These tests create and delete people and rows. They must never run against a real project.
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
  throw new Error('Database tests only run against local Supabase.')
