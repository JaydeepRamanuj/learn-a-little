import type { createAdminClient } from '@/lib/supabase/admin'

/** The id of the account with this email address, if there is one. */
export async function findPersonId(supabase: ReturnType<typeof createAdminClient>, email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw new Error(`Couldn't read the accounts: ${error.message}`)
    const found = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())
    if (found || data.users.length < 200) return found?.id
  }
}
