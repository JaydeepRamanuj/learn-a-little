import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { isAppOwner } from './person'

export type CodeState = 'working' | 'used up' | 'expired' | 'revoked'
export interface CodeRow {
  id: string
  note: string
  uses: number
  maxUses: number
  createdAt: string
  expiresAt: string
  state: CodeState
}

/** The admin's codes, the newest first. Empty for everyone else. */
export async function codeList(now = new Date()): Promise<CodeRow[]> {
  if (!(await isAppOwner())) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('invite_codes')
    .select('id, note, uses, max_uses, created_at, expires_at, revoked_at')
    .order('created_at', { ascending: false })
    .order('id')
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    note: row.note,
    uses: row.uses,
    maxUses: row.max_uses,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    state: row.revoked_at
      ? 'revoked'
      : row.uses >= row.max_uses
        ? 'used up'
        : Date.parse(row.expires_at) <= now.getTime()
          ? 'expired'
          : 'working',
  }))
}

export interface PersonRow {
  id: string
  username: string
  email: string
  joinedAt: string
  canAsk: boolean
  disabled: boolean
  isAdmin: boolean
}

const PAGE = 1000

/**
 * Everyone with an account, for the admin alone; empty for anyone else. Like the daily job, it is about everyone, so it
 * names no owner. It reads accounts and their flags, never what anyone keeps.
 */
export async function peopleList(): Promise<PersonRow[]> {
  if (!(await isAppOwner())) return []
  const admin = createAdminClient()
  const users = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < PAGE) break
  }
  const [profiles, admins] = await Promise.all([
    admin.from('profiles').select('owner_id, username, can_ask, disabled_at, created_at'),
    admin.from('user_settings').select('owner_id').eq('is_owner', true),
  ])
  if (profiles.error) throw profiles.error
  if (admins.error) throw admins.error
  const byId = new Map(profiles.data.map((profile) => [profile.owner_id, profile]))
  const isAdmin = new Set(admins.data.map(({ owner_id }) => owner_id))
  return users
    .flatMap((user) => {
      const profile = byId.get(user.id)
      if (!profile) return []
      return [
        {
          id: user.id,
          username: profile.username,
          email: user.email ?? '',
          joinedAt: user.created_at,
          canAsk: profile.can_ask || isAdmin.has(user.id),
          disabled: !!profile.disabled_at,
          isAdmin: isAdmin.has(user.id),
        },
      ]
    })
    .toSorted((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || b.joinedAt.localeCompare(a.joinedAt))
}
