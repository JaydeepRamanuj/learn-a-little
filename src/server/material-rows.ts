import 'server-only'
import type { Material } from '@/lib/materials'
import { storage } from '@/lib/storage'

export const MATERIAL_COLUMNS = 'materials (id, episode_id, kind, title, storage_id, url, body_md, created_at)' as const

/** Signs the addresses of files, so give it only rows the person was allowed to read. */
export const materialsOf = (row: {
  materials: {
    id: string
    episode_id: string | null
    kind: string
    title: string
    storage_id: string | null
    url: string | null
    body_md: string | null
    created_at: string
  }[]
}): Material[] =>
  row.materials
    .toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .map((one) => ({
      id: one.id,
      episodeId: one.episode_id,
      kind: one.kind as Material['kind'],
      title: one.title,
      url: one.storage_id ? storage.playbackUrl(one.storage_id) : one.url,
      body: one.body_md,
    }))
