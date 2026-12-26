import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { env } from '@/lib/env'
import type { Database } from './database.types'

/**
 * Skips row-level security. Only upload tickets, file deletion, the daily job, the MCP server, accepting invitations
 * and scripts may use it, and every query must filter by `owner_id`.
 */
export const createAdminClient = () =>
  createClient<Database>(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
