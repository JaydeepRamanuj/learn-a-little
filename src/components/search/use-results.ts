import { useEffect, useState } from 'react'
import { NO_CONNECTION } from '@/hooks/use-save'
import type { Results } from '@/server/search'

/** Long enough that a word typed quickly is one question. */
const PAUSE_MS = 150

interface Answer {
  /** What it is the answer to. */
  query: string
  results?: Results
  message?: string
}

/** What was found for the words in the box. Only the answer to the latest question is ever shown. */
export function useResults(query: string) {
  const [answer, setAnswer] = useState<Answer>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const asking = new AbortController()
    const { signal } = asking
    const ask = async () => {
      let next: Answer
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal })
        if (response.ok) next = { query, results: (await response.json()) as Results }
        else if (response.status === 401) next = { query, message: 'You are signed out. Sign in again to search.' }
        else next = { query, message: "Search didn't work. Try again in a moment." }
      } catch {
        next = { query, message: NO_CONNECTION }
      }
      // A newer question has been asked, or the box is closed.
      if (!signal.aborted) setAnswer(next)
    }
    const timer = setTimeout(ask, query ? PAUSE_MS : 0)
    return () => {
      clearTimeout(timer)
      asking.abort()
    }
  }, [query, attempt])

  return { answer, waiting: answer?.query !== query, again: () => setAttempt((before) => before + 1) }
}
