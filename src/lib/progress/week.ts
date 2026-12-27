import { addDays } from '@/lib/review'

export const GOAL = { min: 30, max: 300, step: 15 } as const

/** The Monday on or before a calendar day. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() // 0 is Sunday
  return addDays(day, -((weekday + 6) % 7))
}

/** Whole minutes, and how far the bar goes. It is full only when the goal is reached. */
export function weekShown(seconds: number, goalMinutes: number) {
  const minutes = Math.floor(seconds / 60)
  return { minutes, percent: goalMinutes > 0 ? Math.min(100, Math.floor((minutes / goalMinutes) * 100)) : 100 }
}
