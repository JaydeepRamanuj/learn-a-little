import { UploadRefused, type QueueSteps } from '@/lib/uploads/queue'
import type { UploadTicket } from '@/lib/storage/types'
import { saveEpisode } from '@/server/episodes'

interface SendOptions {
  signal: AbortSignal
  onProgress?: (part: number) => void
}

/** Asks for permission, then sends the file straight to storage. Gives its storage id. */
async function sendFile(
  file: Blob,
  { kind, contentType }: { kind: string; contentType: string },
  { signal, onProgress }: SendOptions,
): Promise<string> {
  const answer = await fetch('/api/uploads/ticket', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind, contentType, bytes: file.size }),
    signal,
  })
  if (answer.status === 400 || answer.status === 401)
    throw new UploadRefused(((await answer.json()) as { message: string }).message)
  if (!answer.ok) throw new Error('No ticket')
  const ticket = (await answer.json()) as UploadTicket

  const form = new FormData()
  for (const [name, value] of Object.entries(ticket.fields)) form.append(name, value)
  form.append('file', file)
  // fetch can't tell how much has been sent.
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    const stop = () => request.abort()
    request.upload.onprogress = (event) => event.lengthComputable && onProgress?.(event.loaded / event.total)
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve()
      else if (request.status === 400)
        reject(new UploadRefused("This file couldn't be stored. It may be damaged, or not be what its name says."))
      else reject(new Error('Not stored'))
    }
    request.onerror = () => reject(new Error('Connection lost'))
    request.onabort = () => reject(new DOMException('Stopped', 'AbortError'))
    request.onloadend = () => signal.removeEventListener('abort', stop)
    signal.addEventListener('abort', stop)
    if (signal.aborted) return reject(new DOMException('Stopped', 'AbortError'))
    request.open('POST', ticket.url)
    request.send(form)
  })
  return ticket.storageId
}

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
    if (!video.videoWidth) throw new Error('It has no picture')
    const scale = Math.min(1, WIDEST / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture came out'))), 'image/jpeg', 0.8),
    )
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(address)
  }
}

export const browserSteps: QueueSteps = {
  send: sendFile,
  picture: async (file, signal) =>
    sendFile(await captureFrame(file), { kind: 'image', contentType: 'image/jpeg' }, { signal }),
  async save(input) {
    const result = await saveEpisode(input)
    if (!result.ok) throw new UploadRefused(result.message)
    return result.data.id
  },
}
