import { findByAddress } from '@/lib/library/slug'
import type { createAdminClient } from '@/lib/supabase/admin'
import { findPersonId } from './people'
import { Stop } from './stop'

/** The series with this address, of the person whose email address is in INGEST_OWNER_EMAIL. */
export async function findSeries(admin: ReturnType<typeof createAdminClient>, email: string, slug: string) {
  const ownerId = await findPersonId(admin, email)
  if (!ownerId)
    throw new Stop('No account has the address in INGEST_OWNER_EMAIL. Make it with pnpm owner:create <email>.')
  const { data: all, error } = await admin.from('series').select('id, slug').eq('owner_id', ownerId).order('position')
  if (error) throw new Stop(`Couldn't read your series: ${error.message}`)
  const { found: series, several } = findByAddress(all, slug)
  if (several) throw new Stop(`"${slug}" could be any of these: ${several.join(', ')}. Give the whole address.`)
  if (!series)
    throw new Stop(
      `You have no series "${slug}". ${all.length ? `Yours are: ${all.map((one) => one.slug).join(', ')}` : 'You have none yet'}.`,
    )
  return { ownerId, seriesId: series.id }
}
