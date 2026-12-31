import 'server-only'
import { join } from 'node:path'
import { env } from '@/lib/env'
import { createCloudinaryDriver } from './cloudinary'
import { createLocalDriver, type LocalDriver } from './local'
import type { StorageDriver } from './types'

export * from './types'

// Read directly, not through env(), because this must hold as soon as anything imports storage.
if (process.env.STORAGE_DRIVER === 'local' && process.env.VERCEL)
  throw new Error('STORAGE_DRIVER=local keeps files on this machine. A deployment needs STORAGE_DRIVER=cloudinary.')

let local: LocalDriver | undefined
/** For the `/api/dev-storage` routes, which don't exist with any other driver. */
export const devStorage = (): LocalDriver | null =>
  env().STORAGE_DRIVER === 'local'
    ? (local ??= createLocalDriver(join(process.cwd(), '.local-storage'), { mediaBytes: env().LOCAL_MEDIA_BYTES }))
    : null

function createDriver(): StorageDriver {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env()
  if (!cloudName || !apiKey || !apiSecret)
    throw new Error(
      'STORAGE_DRIVER=cloudinary needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.',
    )
  return createCloudinaryDriver({ cloudName, apiKey, apiSecret, folder: env().CLOUDINARY_FOLDER })
}

let chosen: StorageDriver | undefined
const driver = () => (chosen ??= devStorage() ?? createDriver())

/** Chosen on first use, not on import, so that building the app needs no keys. */
export const storage: StorageDriver = {
  get limits() {
    return driver().limits
  },
  createUploadTicket: async (input) => driver().createUploadTicket(input),
  confirmUpload: async (storageId) => driver().confirmUpload(storageId),
  playbackUrl: (storageId) => driver().playbackUrl(storageId),
  uploadFile: async (input) => driver().uploadFile(input),
  downloadFile: async (input) => driver().downloadFile(input),
  remove: async (storageId) => driver().remove(storageId),
  usage: async () => driver().usage(),
}
