import { drawFrame } from '@/lib/uploads/frame'
import type { QueueSteps } from '@/lib/uploads/queue'
import { NotSaved, sendFile, UploadRefused } from '@/lib/uploads/send'
import { shrinkFile } from '@/lib/uploads/shrink'
import { saveEpisode } from '@/server/episodes'
import { SIGNED_OUT, TRY_AGAIN } from '@/server/result'

const WIDEST = 640

/** A frame at 10% of a video on this device. Rejects when the browser can't play it or takes too long. */
async function captureFrame(file: File): Promise<Blob> {
  const video = document.createElement('video')
  const address = URL.createObjectURL(file)
  const timeout = AbortSignal.timeout(10_000)
  const happens = (name: string) =>
    new Promise<void>((resolve, reject) => {
      video.addEventListener(name, () => resolve(), { once: true })
      video.addEventListener('error', () => reject(new Error("This browser can't play it")), { once: true })
      timeout.addEventListener('abort', () => reject(new Error('It took too long')), { once: true })
    })
  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const loaded = happens('loadeddata')
    video.src = address
    // Phones load nothing without this.
    video.load()
    await loaded
    if (Number.isFinite(video.duration) && video.duration > 0) {
      const there = happens('seeked')
      video.currentTime = video.duration / 10
      await there
    }
    return await drawFrame(video, WIDEST, ['image/jpeg'])
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(address)
  }
}

/** Nothing was wrong with the file then. */
const WORKS_LATER: string[] = [TRY_AGAIN.message, SIGNED_OUT.message]

export const browserSteps: QueueSteps = {
  send: sendFile,
  shrink: shrinkFile,
  picture: async (file, signal) =>
    sendFile(await captureFrame(file), { kind: 'image', contentType: 'image/jpeg' }, { signal }),
  async save(input) {
    const result = await saveEpisode(input)
    if (!result.ok)
      throw WORKS_LATER.includes(result.message) ? new NotSaved(result.message) : new UploadRefused(result.message)
    return result.data.id
  },
}
