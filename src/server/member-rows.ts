import 'server-only'
import { hashInLink } from '@/lib/share/invitation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { usernamesOf } from './library'

export interface Member {
  id: string
  /** Of someone invited by a link, the admin's way. Null for someone shared with by username. */
  email: string | null
  /** Of someone with an account: shared with by username, or who accepted an invitation. */
  username: string | null
  /** An invitation that ran out can still be renewed. */
  state: 'invited' | 'expired' | 'watching'
  showsNotes: boolean
}

/** Who was invited to a series, the latest first, so that a new link is in sight. Empty for anyone but its owner. */
export async function membersOf(seriesId: string, now = new Date()): Promise<Member[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series_members')
    .select('id, invited_email, user_id, accepted_at, expires_at, show_owner_notes')
    .eq('series_id', seriesId)
    .is('removed_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  const names = await usernamesOf(data.flatMap(({ user_id }) => (user_id ? [user_id] : [])))
  return data.map((row) => ({
    id: row.id,
    email: row.invited_email,
    username: row.user_id ? (names.get(row.user_id) ?? null) : null,
    state: row.accepted_at
      ? 'watching'
      : row.expires_at && Date.parse(row.expires_at) > now.getTime()
        ? 'invited'
        : 'expired',
    showsNotes: row.show_owner_notes,
  }))
}

/** Whether anyone else ever watched it. What someone wrote is kept after they are removed, and goes with the series. */
export async function wasShared(seriesId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series_members')
    .select('id')
    .eq('series_id', seriesId)
    .not('accepted_at', 'is', null)
    .limit(1)
  if (error) throw error
  return data.length > 0
}

export interface Invitation {
  email: string
  series: string
  slug: string
  /** Who used it, or null while it is open. */
  acceptedBy: string | null
  hasAccount: boolean
  tooMany: boolean
}

/**
 * What a link is for. Null when it is unknown, expired or taken back. Whoever holds the link needn't be signed in, so
 * this asks with the server's own key, and only by the hash. `counts` for every try at a password.
 */
export async function readInvitation(token: string, counts = false): Promise<Invitation | null> {
  const hash = hashInLink(token)
  if (!hash) return null
  const { data, error } = await createAdminClient().rpc('read_invitation', { p_token_hash: hash, p_try: counts })
  if (error) throw error
  const row = data[0]
  return row
    ? {
        email: row.invited_email,
        series: row.series_title,
        slug: row.series_slug,
        acceptedBy: row.accepted_by,
        hasAccount: row.has_account,
        tooMany: row.too_many,
      }
    : null
}
