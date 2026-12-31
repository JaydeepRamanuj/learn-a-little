import 'server-only'
import {
  AssetNotFoundError,
  FileTooLargeError,
  limitFor,
  storage,
  UnsupportedTypeError,
  type AssetInfo,
  type AssetKind,
  type StorageId,
  type UploadRequest,
  type UploadTicket,
} from '@/lib/storage'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Result } from './result'

const DAY = 86_400_000
const NAMES: Record<AssetKind, string> = { video: 'video', audio: 'recording', image: 'picture', pdf: 'PDF' }

const tooLarge = (kind: AssetKind) =>
  `This ${NAMES[kind]} is over ${limitFor(kind, storage.limits) / 1_000_000} MB, which is the most that can be stored.`

/** Remembers the file before anyone can send it, so that an upload nobody saves is deleted a day later. */
export async function createUpload(ownerId: string, input: UploadRequest): Promise<Result<UploadTicket>> {
  let ticket: UploadTicket
  try {
    ticket = await storage.createUploadTicket(input)
  } catch (error) {
    if (error instanceof FileTooLargeError) return { ok: false, message: tooLarge(input.kind) }
    if (error instanceof UnsupportedTypeError)
      return { ok: false, message: `This type of ${NAMES[input.kind]} can't be added.` }
    throw error
  }
  const { error } = await createAdminClient()
    .from('storage_deletions')
    .insert({
      storage_id: ticket.storageId,
      owner_id: ownerId,
      not_before: new Date(Date.now() + DAY).toISOString(),
    })
  if (error) throw error
  return { ok: true, data: ticket }
}

/**
 * What really arrived, for the person whose upload it is. Call it before saving a row that points to the file, and take
 * the duration and size from here. Saving the row claims the file; nothing needs clearing up afterwards.
 */
export async function confirmUpload(
  ownerId: string,
  storageId: StorageId,
  kind: AssetKind,
): Promise<Result<AssetInfo>> {
  const { data: pending, error } = await createAdminClient()
    .from('storage_deletions')
    .select('id')
    .eq('storage_id', storageId)
    .eq('owner_id', ownerId)
    .gt('not_before', new Date().toISOString())
    .maybeSingle()
  if (error) throw error
  // The same answer for someone else's file, so nobody can find out which ids exist.
  if (!pending) return { ok: false, message: "This upload isn't available any more. Add the file again." }

  try {
    const asset = await storage.confirmUpload(storageId)
    if (asset.kind === kind) return { ok: true, data: asset }
    return { ok: false, message: `This file isn't a ${NAMES[kind]}. Choose another one.` }
  } catch (problem) {
    if (problem instanceof AssetNotFoundError)
      return { ok: false, message: "This file didn't finish uploading. Try it again." }
    if (problem instanceof FileTooLargeError) return { ok: false, message: tooLarge(kind) }
    throw problem
  }
}

/**
 * Deletes the files that nothing points to any more. Call it for one person after they delete something; the daily job
 * calls it for everyone. A failure is written down and tried again next time.
 */
export async function processDueDeletions(ownerId?: string): Promise<{ deleted: number; failed: number }> {
  const table = () => createAdminClient().from('storage_deletions')
  let query = table().select('storage_id, owner_id, attempts').lte('not_before', new Date().toISOString())
  if (ownerId) query = query.eq('owner_id', ownerId)
  // The least tried first, so that files that keep failing don't hold up the rest.
  const { data: due, error } = await query.order('attempts').order('not_before').limit(500)
  if (error) throw error

  const counts = { deleted: 0, failed: 0 }
  const removeOne = async (row: (typeof due)[number]) => {
    try {
      await storage.remove(row.storage_id)
      const done = await table().delete().eq('storage_id', row.storage_id).eq('owner_id', row.owner_id)
      if (done.error) throw done.error
      counts.deleted++
    } catch (problem) {
      counts.failed++
      const last_error = (problem instanceof Error ? problem.message : 'Unknown problem').slice(0, 500)
      await table()
        .update({ attempts: row.attempts + 1, last_error })
        .eq('storage_id', row.storage_id)
        .eq('owner_id', row.owner_id)
    }
  }
  for (let next = 0; next < due.length; next += 10) await Promise.all(due.slice(next, next + 10).map(removeOne))
  return counts
}
