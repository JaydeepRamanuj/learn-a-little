import 'server-only'
import { createClient } from '@/lib/supabase/server'

export interface TokenRow {
  id: string
  name: string
  lastFour: string
  lastUsedAt: string | null
}

/** The person's tokens that still work, newest first. */
export async function workingTokens(): Promise<TokenRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('mcp_tokens')
    .select('id, name, last_four, last_used_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    lastFour: row.last_four,
    lastUsedAt: row.last_used_at,
  }))
}
