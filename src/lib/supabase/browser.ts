'use client'

import { createBrowserClient } from '@supabase/ssr'
import { publicEnv } from '@/lib/env.public'
import type { Database } from './database.types'

/** Acts as the signed-in person, from the browser. The library gives back the same client each time. */
export const createClient = () =>
  createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey)
