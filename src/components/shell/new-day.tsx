'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { dayIn } from '@/lib/progress/day'

/** An app left open overnight says in the morning what is due that day. */
export function NewDay({ timeZone, day }: { timeZone: string; day: string }) {
  const router = useRouter()
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible' && dayIn(timeZone, new Date()) !== day) router.refresh()
    }
    document.addEventListener('visibilitychange', look)
    window.addEventListener('focus', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('focus', look)
    }
  }, [router, timeZone, day])
  return null
}
