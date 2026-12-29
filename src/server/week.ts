import 'server-only'
import { mondayOf } from '@/lib/progress/week'
import { addDays } from '@/lib/review'
import { createClient } from '@/lib/supabase/server'
import { today } from './questions'

/** How long the signed-in person has watched since Monday, in real time and not in video time (D16). */
export async function secondsThisWeek(): Promise<number> {
  const monday = mondayOf(await today())
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('watch_log')
    .select('seconds_watched')
    .gte('day', monday)
    .lt('day', addDays(monday, 7))
  if (error) throw error
  return data.reduce((sum, row) => sum + row.seconds_watched, 0)
}
