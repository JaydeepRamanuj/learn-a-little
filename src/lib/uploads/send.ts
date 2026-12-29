import type { UploadTicket } from '@/lib/storage/types'

/** The server said no, with a reason for the person. Any other error counts as a lost connection. */
export class UploadRefused extends Error {
  override name = 'UploadRefused'
}
/** The file arrived and is still good. Only what comes after it went wrong. */
export class NotSaved extends Error {
  override name = 'NotSaved'
}

interface SendOptions {
  signal: AbortSignal
  onProgress?: (part: number) => void
}

/** Asks for permission, then sends the file straight to storage. Gives its storage id. */
export async function sendFile(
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
