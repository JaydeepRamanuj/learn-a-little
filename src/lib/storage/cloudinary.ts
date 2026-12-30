import { randomUUID } from 'node:crypto'
import { createWriteStream, openAsBlob } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { v2 as cloudinary } from 'cloudinary'
import { z } from 'zod'
import { checkSize, checkUpload, contentTypeOf, formatsFor, kindOf } from './formats'
import { AssetNotFoundError, LIMITS, type AssetInfo, type AssetKind, type StorageDriver } from './types'

export interface CloudinaryOptions {
  cloudName: string
  apiKey: string
  apiSecret: string
  folder: string
}

// The id holds what Cloudinary needs to find the file again: `video/learn-a-little/<uuid>`.
// Audio is `video` to Cloudinary, and a PDF is an `image`.
const ID = /^(video|image)\/([^.?#]+)$/

const assetSchema = z.object({
  resource_type: z.enum(['video', 'image']),
  format: z.string(),
  bytes: z.number(),
  width: z.number().optional(),
  duration: z.number().optional(),
  is_audio: z.boolean().optional(),
})
const amount = z.object({ usage: z.number(), credits_usage: z.number() })
const usageSchema = z.object({
  credits: z.object({ usage: z.number(), limit: z.number() }),
  storage: amount,
  bandwidth: amount,
})

/** Original files only. Nothing here may ask for a transformation: they cost credits. */
export function createCloudinaryDriver(options: CloudinaryOptions): StorageDriver {
  const { cloudName, apiKey, apiSecret, folder } = options
  const api = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}`

  function parse(storageId: string) {
    const [, resourceType, publicId] = ID.exec(storageId) ?? []
    if (!resourceType || !publicId) throw new Error('This storage id is not from Cloudinary')
    return { resourceType, publicId }
  }

  /** Every field sent is signed, so nobody holding a ticket can change what it allows. */
  function sign(fields: Record<string, string>) {
    const signed = { ...fields, timestamp: String(Math.floor(Date.now() / 1000)), type: 'authenticated' }
    return { ...signed, signature: cloudinary.utils.api_sign_request(signed, apiSecret), api_key: apiKey }
  }

  function ticketFor(storageId: string, kind: AssetKind) {
    const { resourceType, publicId } = parse(storageId)
    return {
      storageId,
      url: `${api}/${resourceType}/upload`,
      // Cloudinary refuses a file whose content isn't one of these. A second file under the same id changes nothing.
      fields: sign({ public_id: publicId, allowed_formats: formatsFor(kind).join(','), overwrite: 'false' }),
    }
  }

  async function failure(what: string, response: Response) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    return new Error(`Cloudinary could not ${what} (${response.status}): ${body?.error?.message ?? 'no reason given'}`)
  }

  const ask = (path: string) =>
    fetch(`${api}/${path}`, {
      headers: { authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    })

  const driver: StorageDriver = {
    limits: LIMITS,
    async createUploadTicket(input) {
      checkUpload(input)
      const resourceType = input.kind === 'video' || input.kind === 'audio' ? 'video' : 'image'
      return ticketFor(`${resourceType}/${folder}/${randomUUID()}`, input.kind)
    },

    async confirmUpload(storageId) {
      const { resourceType, publicId } = parse(storageId)
      const response = await ask(`resources/${resourceType}/authenticated/${publicId}?media_metadata=true`)
      if (response.status === 404) throw new AssetNotFoundError('The file is not in storage')
      if (!response.ok) throw await failure('look up the file', response)
      const asset = assetSchema.parse(await response.json())

      const media = asset.resource_type === 'video'
      const info: AssetInfo = {
        storageId,
        // Neither sign is always there: cover art on a recording gives it a width, and some audio isn't marked as audio.
        kind: kindOf(asset.format, !asset.is_audio && !!asset.width),
        bytes: asset.bytes,
        durationSeconds: null,
      }
      checkSize(info.kind, info.bytes)
      if (media) {
        if (!asset.duration) throw new Error('Cloudinary gave no duration for this file')
        info.durationSeconds = asset.duration
      }
      return info
    },

    playbackUrl(storageId) {
      const { resourceType, publicId } = parse(storageId)
      // No extension: that gives the original. One that differs from the real format makes Cloudinary convert the file,
      // which costs credits.
      return cloudinary.url(publicId, {
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        resource_type: resourceType,
        type: 'authenticated',
        sign_url: true,
        secure: true,
        urlAnalytics: false,
      })
    },

    async uploadFile({ path, kind, storageId }) {
      const input = { kind, contentType: contentTypeOf(kind, path), bytes: (await stat(path)).size }
      checkUpload(input)
      const ticket = storageId ? ticketFor(storageId, kind) : await driver.createUploadTicket(input)
      const form = new FormData()
      for (const [name, value] of Object.entries(ticket.fields)) form.append(name, value)
      form.append('file', await openAsBlob(path), 'file')
      const response = await fetch(ticket.url, { method: 'POST', body: form })
      if (!response.ok) throw await failure('take the file', response)
      return driver.confirmUpload(ticket.storageId)
    },

    async downloadFile({ storageId, path, signal }) {
      const response = await fetch(driver.playbackUrl(storageId), { signal })
      if (response.status === 404) throw new AssetNotFoundError('The file is not in storage')
      // Its address is signed, so it must not get into a message.
      if (!response.ok || !response.body) throw new Error(`Cloudinary did not give the file (${response.status})`)
      await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(path))
    },

    async remove(storageId) {
      const { resourceType, publicId } = parse(storageId)
      const response = await fetch(`${api}/${resourceType}/destroy`, {
        method: 'POST',
        // Also clears copies that Cloudinary's delivery network has kept.
        body: new URLSearchParams(sign({ public_id: publicId, invalidate: 'true' })),
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw await failure('delete the file', response)
      const { result } = (await response.json()) as { result?: string }
      if (result === 'ok') return 'deleted'
      if (result === 'not found') return 'missing'
      throw new Error(`Cloudinary could not delete the file: ${result}`)
    },

    async usage() {
      const response = await ask('usage')
      if (!response.ok) throw await failure('report usage', response)
      const { credits, storage, bandwidth } = usageSchema.parse(await response.json())
      return {
        creditsUsed: credits.usage,
        creditsLimit: credits.limit,
        storageCredits: storage.credits_usage,
        bandwidthCredits: bandwidth.credits_usage,
        storageBytes: storage.usage,
        bandwidthBytes: bandwidth.usage,
      }
    },
  }
  return driver
}
