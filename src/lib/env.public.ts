/**
 * The two values that may reach the browser. Next.js replaces these exact expressions when it builds, so they can't be
 * read in a loop or by a computed name.
 */
export const publicEnv = {
  get supabaseUrl() {
    return process.env.NEXT_PUBLIC_SUPABASE_URL!
  },
  get supabasePublishableKey() {
    return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  },
}
