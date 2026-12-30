import 'server-only'
import { createClient } from '@/lib/supabase/server'

/** How many series one page of Discover shows. */
export const PAGE = 24

export interface Found {
  id: string
  slug: string
  title: string
  /** Of whoever shared it. */
  username: string
  episodes: number
  /** Episode seconds, of all its episodes together. */
  duration: number
}

/**
 * Series that others shared with everyone, the most recently shared first. Every word must be in the title or the
 * sharer's username. `page` counts from 0.
 */
export async function discover({ query = '', page = 0 }: { query?: string; page?: number }) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('discover_series', {
    p_query: query.slice(0, 200),
    p_offset: Math.max(0, Math.floor(page)) * PAGE,
  })
  if (error) {
    if (error.code === '42501') return { series: [], more: false }
    throw error
  }
  return {
    series: data.slice(0, PAGE).map((row): Found => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      username: row.username,
      episodes: row.episode_count,
      duration: Number(row.total_seconds),
    })),
    more: data.length > PAGE,
  }
}
