'use client'

import { useRef, useState } from 'react'
import { creditsWith, shareUsed, WARN_AT } from '@/lib/storage/types'
import { bytesToSend, type TargetSeries, type UploadQueue } from '@/lib/uploads/queue'
import type { StorageRoom } from '@/server/storage-usage'

/** Files that wait for an answer, because storage would get nearly full. */
export interface Held {
  batches: { files: File[]; series: TargetSeries }[]
  /** In use once they are uploaded. */
  credits: number
  limit: number
  full: boolean
}

/** A warning isn't worth a longer wait. */
const PATIENCE = 5000

async function askRoom(): Promise<StorageRoom | null> {
  try {
    const response = await fetch('/api/storage-usage', { signal: AbortSignal.timeout(PATIENCE) })
    return response.ok ? ((await response.json()) as StorageRoom | null) : null
  } catch {
    return null
  }
}

/**
 * Puts files in the queue, but asks first when they would take storage past the warning. It lives beside the queue and not
 * in the dialog, so that closing the dialog too soon loses no files: `onHeld` can open it again.
 */
export function useRoomCheck(queue: UploadQueue, onHeld: () => void, { asks }: { asks: boolean }) {
  const [held, setHeld] = useState<Held>()
  const [checking, setChecking] = useState(false)
  // One answer holds until the dialog is opened again.
  const agreed = useRef(false)
  const waiting = useRef<Held['batches']>([])
  const busy = useRef(false)
  /** What the open question was based on. */
  const known = useRef<StorageRoom>(null)

  const close = () => {
    known.current = null
    setHeld(undefined)
  }

  const release = () => {
    const batches = waiting.current
    waiting.current = []
    for (const { files, series } of batches) queue.add(files, series)
  }

  const add = async (files: File[], series: TargetSeries) => {
    waiting.current.push({ files, series })
    // The storage covers everyone's files, so only the admin sees how full it is.
    if (!asks || agreed.current || (!bytesToSend(files) && waiting.current.length === 1)) return release()
    // Files that come while it is being looked up are counted with the others.
    if (busy.current) return
    busy.current = true
    setChecking(true)
    // Without an answer files are simply added, but not those someone was already asked about.
    const room = (await askRoom()) ?? known.current
    busy.current = false
    setChecking(false)
    const bytes = waiting.current.reduce((sum, batch) => sum + bytesToSend(batch.files), 0)
    const more = (room?.recentBytes ?? 0) + queue.unsavedBytes + bytes
    if (!room || shareUsed(room.usage, more) < WARN_AT) {
      close()
      return release()
    }
    known.current = room
    setHeld({
      batches: [...waiting.current],
      credits: creditsWith(room.usage, more),
      limit: room.usage.creditsLimit,
      full: shareUsed(room.usage, more) >= 1,
    })
    onHeld()
  }

  const answer = (upload: boolean) => {
    close()
    if (!upload) return void (waiting.current = [])
    agreed.current = true
    release()
  }

  const askAgain = () => void (agreed.current = false)

  // No question while its numbers are being looked up again: it would be about fewer files than there are.
  return { add, held: checking ? undefined : held, checking, answer, askAgain }
}

export type RoomCheck = ReturnType<typeof useRoomCheck>
