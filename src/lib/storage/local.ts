import { execFile } from 'node:child_process'
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { copyFile, link, open, readdir, rm, stat, writeFile, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { checkSize, checkUpload, contentTypeForFormat, contentTypeOf, formatsFor, kindOf } from './formats'
import { AssetNotFoundError, LIMITS, UnsupportedTypeError, type AssetKind, type StorageDriver } from './types'

export interface LocalDriver extends StorageDriver {
  /** Stands in for the provider's upload address. */
  receive(request: Request): Promise<Response>
  /** Stands in for the provider's delivery address. */
  serve(name: string, request: Request): Promise<Response>
}

const run = promisify(execFile)
const ID = /^local\/([0-9a-f-]{36}\.([a-z0-9]+))$/
const GIGABYTE = 1_000_000_000
const ANYWHERE = { 'access-control-allow-origin': '*' }

/** The first bytes of the formats ffprobe is not needed for. */
const STARTS: Record<string, RegExp> = {
  jpg: /^\xff\xd8\xff/,
  png: /^\x89PNG/,
  webp: /^RIFF[^]{4}WEBP/,
  pdf: /^%PDF-/,
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

/** Keeps files in a folder, for development and tests. Refuses what Cloudinary would refuse, wrong signatures too. */
/**
 * `mediaBytes` lowers the limit for videos and recordings, so that browser tests can make a file that is too large in a
 * moment. It can't be raised above the real one.
 */
export function createLocalDriver(
  folder: string,
  { mediaBytes = LIMITS.mediaBytes }: { mediaBytes?: number } = {},
): LocalDriver {
  if (!(mediaBytes > 0 && mediaBytes <= LIMITS.mediaBytes)) throw new Error(`No limit of ${mediaBytes} bytes`)
  const limits = { ...LIMITS, mediaBytes }
  // The comment keeps the build from packing the whole project beside this file.
  const inFolder = (name: string) => join(/* turbopackIgnore: true */ folder, name)
  let key: Buffer | undefined

  function secret() {
    if (key) return key
    const path = inFolder('.key')
    mkdirSync(folder, { recursive: true })
    // Written whole and then put in place, because the app and a test may start at the same moment.
    const draft = inFolder(`.${randomUUID()}`)
    writeFileSync(draft, randomBytes(32), { mode: 0o600 })
    try {
      linkSync(draft, path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    rmSync(draft)
    return (key = readFileSync(path))
  }

  const sign = (purpose: 'upload' | 'play', storageId: string) =>
    createHmac('sha256', secret()).update(`${purpose} ${storageId}`).digest('hex')

  function isSigned(purpose: 'upload' | 'play', storageId: string, signature: unknown) {
    const expected = Buffer.from(sign(purpose, storageId))
    const given = Buffer.from(String(signature))
    return given.length === expected.length && timingSafeEqual(given, expected)
  }

  function parse(storageId: string) {
    // The pattern allows no slash and one dot, so a path can't leave the folder.
    const [, name, format] = ID.exec(storageId) ?? []
    if (!name || !format) throw new Error('This storage id is not from the local driver')
    return { name, format, path: inFolder(name) }
  }

  /** What is really in the file. Throws UnsupportedTypeError when that isn't what its kind may be. */
  async function inspect(path: string, kind: AssetKind) {
    const wrong = () => new UnsupportedTypeError(`This is not a file of the kind ${kind}`)
    const formats = formatsFor(kind)
    if (kind === 'image' || kind === 'pdf') {
      const file = await open(path)
      const { buffer, bytesRead } = await file.read(Buffer.alloc(16), 0, 16, 0).finally(() => file.close())
      if (!formats.some((format) => STARTS[format]?.test(buffer.toString('latin1', 0, bytesRead)))) throw wrong()
      return { kind, durationSeconds: null }
    }
    const { stdout } = await run('ffprobe', [
      ...[
        '-v',
        'error',
        '-show_entries',
        'format=format_name,duration:stream=codec_type:stream_disposition=attached_pic',
        '-of',
        'json',
        path,
      ],
    ]).catch((error) => {
      if (error.code === 'ENOENT')
        throw new Error('ffprobe is missing. Install ffmpeg to use the local storage driver.')
      throw wrong()
    })
    const probed = JSON.parse(stdout) as {
      format: { format_name: string; duration?: string }
      streams: { codec_type: string; disposition: { attached_pic: number } }[]
    }
    const durationSeconds = Number(probed.format.duration)
    // One file can have several names here: mp4, mov and m4a are one family to ffprobe.
    if (!probed.format.format_name.split(',').some((name) => formats.includes(name)) || !(durationSeconds > 0))
      throw wrong()
    // Cover art on a recording is a picture, but not a video.
    const isVideo = probed.streams.some((stream) => stream.codec_type === 'video' && !stream.disposition.attached_pic)
    return { kind: isVideo ? ('video' as const) : ('audio' as const), durationSeconds }
  }

  /** Checks a finished copy, then puts it in place. A file that is already there stays as it was. */
  async function keep(storageId: string, write: (draft: string) => Promise<void>) {
    const { format, path } = parse(storageId)
    secret() // makes the folder
    const draft = inFolder(`.${randomUUID()}.${format}`)
    try {
      await write(draft)
      await inspect(draft, kindOf(format))
      await link(draft, path).catch((error) => {
        if (error.code !== 'EEXIST') throw error
      })
    } finally {
      await rm(draft, { force: true })
    }
  }

  const driver: LocalDriver = {
    limits,

    async createUploadTicket(input) {
      const storageId = `local/${randomUUID()}.${checkUpload(input, limits)}`
      return {
        storageId,
        url: '/api/dev-storage',
        fields: { storage_id: storageId, signature: sign('upload', storageId) },
      }
    },

    async confirmUpload(storageId) {
      const { format, path } = parse(storageId)
      const found = await stat(path).catch((error) => {
        throw isMissing(error) ? new AssetNotFoundError('The file is not in storage') : error
      })
      checkSize(kindOf(format), found.size, limits)
      const inside = await inspect(path, kindOf(format))
      return { storageId, bytes: found.size, ...inside }
    },

    playbackUrl(storageId) {
      return `/api/dev-storage/${parse(storageId).name}?signature=${sign('play', storageId)}`
    },

    async uploadFile({ path, kind, storageId }) {
      const input = { kind, contentType: contentTypeOf(kind, path), bytes: (await stat(path)).size }
      checkUpload(input, limits)
      const id = storageId ?? (await driver.createUploadTicket(input)).storageId
      await keep(id, (draft) => copyFile(path, draft))
      return driver.confirmUpload(id)
    },

    async downloadFile({ storageId, path }) {
      await copyFile(parse(storageId).path, path).catch((error) => {
        throw isMissing(error) ? new AssetNotFoundError('The file is not in storage') : error
      })
    },

    async remove(storageId) {
      try {
        await rm(parse(storageId).path)
        return 'deleted'
      } catch (error) {
        if (isMissing(error)) return 'missing'
        throw error
      }
    },

    async usage() {
      const names = await readdir(folder).catch(() => [])
      const sizes = await Promise.all(
        names.filter((name) => !name.startsWith('.')).map((name) => stat(inFolder(name)).then((file) => file.size)),
      )
      const storageBytes = sizes.reduce((sum, size) => sum + size, 0)
      const storageCredits = storageBytes / GIGABYTE
      return {
        creditsUsed: storageCredits,
        creditsLimit: 25,
        storageCredits,
        bandwidthCredits: 0,
        storageBytes,
        bandwidthBytes: 0,
      }
    },

    async receive(request) {
      const refuse = (status: number, message: string) =>
        Response.json({ error: { message } }, { status, headers: ANYWHERE })
      const form = await request.formData().catch(() => null)
      const storageId = String(form?.get('storage_id'))
      const file = form?.get('file')
      if (!(file instanceof Blob)) return refuse(400, 'Missing required parameter - file')
      if (!isSigned('upload', storageId, form?.get('signature'))) return refuse(401, 'Invalid signature')
      try {
        await keep(storageId, async (draft) => writeFile(draft, Buffer.from(await file.arrayBuffer())))
      } catch (error) {
        if (error instanceof UnsupportedTypeError) return refuse(400, error.message)
        throw error
      }
      return Response.json({ bytes: file.size }, { headers: ANYWHERE })
    },

    async serve(name, request) {
      const refuse = (status: number, headers = {}) =>
        new Response(null, { status, headers: { ...ANYWHERE, ...headers } })
      const storageId = `local/${name}`
      if (!ID.test(storageId)) return refuse(404)
      if (!isSigned('play', storageId, new URL(request.url).searchParams.get('signature'))) return refuse(401)
      const { path, format } = parse(storageId)
      const size = await stat(path).then(
        (file) => file.size,
        () => null,
      )
      if (size === null) return refuse(404)

      const range = readRange(request.headers.get('range'), size)
      if (range === 'outside') return refuse(416, { 'content-range': `bytes */${size}` })
      const { start, end } = range ?? { start: 0, end: size - 1 }
      return new Response(readPart(path, start, end), {
        status: range ? 206 : 200,
        headers: {
          ...ANYWHERE,
          'accept-ranges': 'bytes',
          'content-type': contentTypeForFormat(format),
          'content-length': String(end - start + 1),
          ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }),
        },
      })
    },
  }
  return driver
}

const CHUNK = 256 * 1024

/**
 * Bytes `start` to `end` of a file, read only as fast as they are taken. A browser often drops a range request halfway;
 * Node's own stream, turned into a web stream, then threw from a closed controller and brought down the request.
 */
function readPart(path: string, start: number, end: number): ReadableStream<Uint8Array> {
  let file: FileHandle | undefined
  let position = start
  let cancelled = false
  let reading = false
  const finish = async () => {
    const open = file
    file = undefined
    await open?.close()
  }
  return new ReadableStream(
    {
      async pull(controller) {
        reading = true
        try {
          file ??= await open(path)
          const length = Math.min(CHUNK, end + 1 - position)
          const buffer = Buffer.alloc(Math.max(length, 0))
          const { bytesRead } = length > 0 ? await file.read(buffer, 0, length, position) : { bytesRead: 0 }
          // Closed while reading: the file is closed here, not under the read.
          if (cancelled) return await finish()
          if (!bytesRead) {
            await finish()
            return controller.close()
          }
          position += bytesRead
          controller.enqueue(new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead))
        } finally {
          reading = false
        }
      },
      async cancel() {
        cancelled = true
        if (!reading) await finish()
      },
      // Nothing is opened or read before someone asks: a response nobody reads leaves no file open.
    },
    { highWaterMark: 0 },
  )
}

/** One range: `bytes=0-99`, `bytes=100-` or `bytes=-50`. Anything else is ignored, which HTTP allows. */
function readRange(header: string | null, size: number): { start: number; end: number } | 'outside' | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? []
  if (!from && !to) return null
  const start = from ? Number(from) : Math.max(size - Number(to), 0)
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  return start > end ? 'outside' : { start, end }
}
