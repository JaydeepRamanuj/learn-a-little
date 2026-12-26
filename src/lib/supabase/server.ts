import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { publicEnv } from '@/lib/env.public'
import type { Database } from './database.types'

/** Acts as the signed-in person, so row-level security applies. Make a new one for each request. */
export async function createClient() {
  const store = await cookies()
  return createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(changed) {
        try {
          for (const { name, value, options } of changed) store.set(name, value, options)
        } catch {
          // A Server Component can't write cookies. proxy.ts has already refreshed the session for this request.
        }
      },
    },
  })
}
