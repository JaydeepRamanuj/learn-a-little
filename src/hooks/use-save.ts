'use client'

import { unstable_rethrow } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { Result } from '@/server/result'

export const NO_CONNECTION = "Couldn't reach Learn-a-little. Check your connection, then try again."

/** Runs a server action for a form: whether it is busy, and what to show when it didn't work. */
export function useSave() {
  const [message, setMessage] = useState<string>()
  const [pending, startTransition] = useTransition()

  const save = <T>(action: () => Promise<Result<T>>, done?: (data: T) => void) =>
    startTransition(async () => {
      setMessage(undefined)
      let result: Result<T>
      try {
        result = await action()
      } catch (error) {
        // Going to another page arrives as an error too.
        unstable_rethrow(error)
        startTransition(() => setMessage(NO_CONNECTION))
        return
      }
      startTransition(() => {
        if (result.ok) done?.(result.data)
        else setMessage(result.message)
      })
    })

  return { save, pending, message, clear: () => setMessage(undefined) }
}
