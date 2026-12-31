// In the page: the worker takes the sound out of each piece, the server sends it to Google, and the lines come back.
// What is done is kept on the device, so that a stopped run goes on where it stopped instead of starting again.
import type { Piece } from './pieces'
import type { Segment } from './segments'
import type { CannotListenReason, FromSound, ToSound } from './sound-messages'

export class ListenProblem extends Error {
  override name = 'ListenProblem'
}

const CANNOT: Record<CannotListenReason, string> = {
  'no-browser': 'This browser can’t take the sound out of a video. Try Chrome or Edge on a computer.',
  'no-sound': 'This episode has no sound to listen to.',
  unreadable: 'The video couldn’t be read here. Reload the page and try again.',
}
const BY_STATUS: Record<number, string> = {
  401: 'You are signed out. Sign in again, then try once more.',
  403: 'Transcribing isn’t switched on for you. The admin can do that.',
  404: 'This episode isn’t yours any more.',
  413: 'A piece of sound came out too large to send.',
}

interface Kept {
  /** The plan the lines belong to. Another plan, and they are thrown away. */
  plan: string
  lines: (Segment[] | null)[]
}
const keyOf = (episodeId: string) => `transcribing:${episodeId}`
const planOf = (pieces: Piece[]) => pieces.map(({ start, from, to }) => `${start}:${from}:${to}`).join(',')

function kept(episodeId: string, pieces: Piece[]): Kept {
  const fresh = { plan: planOf(pieces), lines: pieces.map(() => null) }
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(episodeId)) ?? 'null') as Kept | null
    return saved?.plan === fresh.plan && saved.lines.length === pieces.length ? saved : fresh
  } catch {
    return fresh
  }
}

/** How many pieces were done before, for "Go on". */
export function piecesDone(episodeId: string, pieces: Piece[]): number {
  return kept(episodeId, pieces).lines.filter(Boolean).length
}

export function forget(episodeId: string) {
  localStorage.removeItem(keyOf(episodeId))
}

export interface Progress {
  piece: number
  pieces: number
  /** From 0 to 1, for the whole episode. */
  share: number
}

/** Listens to every piece that isn't done yet, and gives all lines in order. Throws `ListenProblem`, or the abort. */
export async function listenToEpisode(
  episodeId: string,
  pieces: Piece[],
  { signal, onProgress }: { signal: AbortSignal; onProgress: (progress: Progress) => void },
): Promise<Segment[]> {
  const state = kept(episodeId, pieces)
  const worker = new Worker(new URL('./sound.worker.ts', import.meta.url), { type: 'module', name: 'sound' })
  const waiting = new Map<number, { resolve: (bytes: ArrayBuffer) => void; reject: (error: unknown) => void }>()
  let onMade: (made: number) => void = () => {}
  // At once, before anything is awaited: a worker that can't start says so straight away.
  worker.onerror = (event) => {
    event.preventDefault()
    for (const { reject } of waiting.values()) reject(new ListenProblem(CANNOT['no-browser']))
  }
  worker.onmessage = ({ data }: MessageEvent<FromSound>) => {
    if (data.type === 'progress') return onMade(data.made)
    const one = waiting.get(data.id)
    if (!one) return
    waiting.delete(data.id)
    if (data.type === 'sound') one.resolve(data.bytes)
    else if (data.type === 'cannot') one.reject(new ListenProblem(CANNOT[data.reason]))
    else one.reject(new ListenProblem('The sound couldn’t be taken out. Try again.'))
  }
  const stop = () => {
    for (const { reject } of waiting.values()) reject(signal.reason)
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    for (const [index, piece] of pieces.entries()) {
      signal.throwIfAborted()
      if (state.lines[index]) continue
      const done = state.lines.filter(Boolean).length
      const tell = (share: number) =>
        onProgress({ piece: done + 1, pieces: pieces.length, share: (done + share) / pieces.length })
      tell(0)
      onMade = (made) => tell(made * 0.3)
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        waiting.set(index, { resolve, reject })
        worker.postMessage({
          type: 'piece',
          id: index,
          url: piece.url,
          from: piece.from,
          to: piece.to,
        } satisfies ToSound)
      })
      tell(0.3)
      state.lines[index] = await send(episodeId, piece.start, bytes, signal)
      localStorage.setItem(keyOf(episodeId), JSON.stringify(state))
      tell(1)
    }
    return state.lines.flatMap((lines) => lines ?? [])
  } finally {
    signal.removeEventListener('abort', stop)
    worker.terminate()
  }
}

async function send(episodeId: string, start: number, bytes: ArrayBuffer, signal: AbortSignal): Promise<Segment[]> {
  const form = new FormData()
  form.set('episodeId', episodeId)
  form.set('start', String(start))
  form.set('sound', new Blob([bytes], { type: 'audio/ogg' }), 'piece.ogg')
  const answer = await fetch('/api/transcribe', { method: 'POST', body: form, signal }).catch(() => {
    signal.throwIfAborted()
    throw new ListenProblem('The connection was lost. Try again; what is done is kept.')
  })
  if (BY_STATUS[answer.status]) throw new ListenProblem(BY_STATUS[answer.status])
  const result = (await answer.json().catch(() => null)) as
    { ok: true; data: Segment[] } | { ok: false; message: string } | null
  if (!result) throw new ListenProblem('This didn’t work. Try again; what is done is kept.')
  if (!result.ok) throw new ListenProblem(result.message)
  return result.data
}
