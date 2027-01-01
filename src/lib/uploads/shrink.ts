import { CannotShrink } from './plan'
import type { QueueSteps, ShrunkPart } from './queue'
import { UploadRefused } from './send'
import type { FromPage, FromWorker } from './shrink-messages'

const PREFIX = 'shrink-'

/** A worker and a file system of the site's own. The worker checks that it can write there in place. */
const canSplitHere = () => typeof Worker === 'function' && typeof navigator.storage?.getDirectory === 'function'
/** Making a file smaller needs WebCodecs too. */
const canShrinkHere = () => canSplitHere() && typeof VideoEncoder === 'function' && typeof AudioEncoder === 'function'

/**
 * Removes a folder of parts. Right after a worker was stopped, its last file may still be locked for a moment. Folders
 * left by a tab that was closed go too; one another tab is writing to stays.
 */
async function clearAway(names: (name: string) => boolean) {
  const root = await navigator.storage.getDirectory()
  for (let attempt = 0; attempt < 10; attempt++) {
    const left: string[] = []
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys())
      if (name.startsWith(PREFIX) && names(name))
        await root.removeEntry(name, { recursive: true }).catch(() => left.push(name))
    if (!left.length) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

/** The worker's messages, one at a time, as they come. Rejects when stopped. */
function listen(worker: Worker, signal: AbortSignal) {
  const waiting: FromWorker[] = []
  let wake = () => {}
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    waiting.push(data)
    wake()
  }
  worker.onerror = (event) => {
    event.preventDefault()
    waiting.push({ type: 'failed', message: event.message })
    wake()
  }
  return async (): Promise<FromWorker> => {
    for (;;) {
      signal.throwIfAborted()
      const message = waiting.shift()
      if (message) return message
      await new Promise<void>((resolve) => {
        wake = resolve
        signal.addEventListener('abort', () => resolve(), { once: true })
      })
    }
  }
}

/** Makes a file that is too large into parts that fit, one at a time, each deleted once the next is asked for. */
export const shrinkFile: QueueSteps['shrink'] = async function* (file, { limit, copy, signal, onProgress }) {
  if (!(copy ? canSplitHere() : canShrinkHere())) throw new CannotShrink('no-browser')
  const folder = `${PREFIX}${crypto.randomUUID()}`
  const worker = new Worker(new URL('./shrink.worker.ts', import.meta.url), { type: 'module', name: 'shrink' })
  // At once: a worker that can't start says so straight away.
  const next = listen(worker, signal)
  try {
    // What closed tabs left behind.
    await clearAway((name) => name !== folder)
    worker.postMessage({ type: 'start', file, limit, folder, copy } satisfies FromPage)
    for (;;) {
      const message = await next()
      if (message.type === 'progress') onProgress(message)
      else if (message.type === 'cannot') throw new CannotShrink(message.reason)
      else if (message.type === 'failed' && copy) throw new CannotShrink('cannot-cut')
      else if (message.type === 'failed')
        throw new UploadRefused("This file couldn't be made smaller. Try again, or try another browser.")
      else if (message.type === 'done') return
      else {
        const parts = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)
        const { name, kind, contentType, part, parts: count } = message
        try {
          // A file on disk: sending it doesn't read it into memory first.
          const file = await (await parts.getFileHandle(name)).getFile()
          yield { file, kind, contentType, part, parts: count } satisfies ShrunkPart
        } finally {
          await parts.removeEntry(name).catch(() => {})
        }
        worker.postMessage({ type: 'next' } satisfies FromPage)
      }
    }
  } finally {
    worker.terminate()
    await clearAway((name) => name === folder).catch(() => {})
  }
}
