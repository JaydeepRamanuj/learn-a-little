import {
  FileTooLargeError,
  limitFor,
  LIMITS,
  UnsupportedTypeError,
  type AssetKind,
  type Limits,
  type UploadRequest,
} from './types'

/** What each kind may be. Browsers disagree on some names, so a format can have more than one. */
const FORMATS: Record<AssetKind, Record<string, string>> = {
  video: { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' },
  audio: {
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
  },
  image: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  pdf: { 'application/pdf': 'pdf' },
}

/** The format for an upload that is allowed. Throws for one that isn't. */
export function checkUpload({ kind, contentType, bytes }: UploadRequest, limits: Limits = LIMITS): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase()
  const format = Object.hasOwn(FORMATS[kind], type) ? FORMATS[kind][type] : undefined
  if (!format) throw new UnsupportedTypeError(`${kind} can't be ${type || 'of an unknown type'}`)
  checkSize(kind, bytes, limits)
  return format
}

export function checkSize(kind: AssetKind, bytes: number, limits: Limits = LIMITS) {
  const most = limitFor(kind, limits)
  if (bytes > most) throw new FileTooLargeError(`${bytes} bytes is over the limit of ${most}`)
}

/**
 * What the content may turn out to be. The family of a file is checked, not its exact name: many .m4a and .mov files
 * are plain MP4 inside, and the provider reports them as that.
 */
export const formatsFor = (kind: AssetKind) => [
  ...new Set([...Object.values(FORMATS[kind]), ...(kind === 'audio' ? ['mp4'] : [])]),
]

/** For files on disk, which have a name but no content type. */
export function contentTypeOf(kind: AssetKind, path: string): string {
  const extension = path.split('.').at(-1)!.toLowerCase().replace('jpeg', 'jpg')
  const type = Object.entries(FORMATS[kind]).find(([, format]) => format === extension)?.[0]
  if (!type) throw new UnsupportedTypeError(`${kind} can't be a .${extension} file`)
  return type
}

/** The first name listed for a format is its standard one. */
export const contentTypeForFormat = (format: string) =>
  Object.values(FORMATS)
    .flatMap((types) => Object.entries(types))
    .find(([, name]) => name === format)?.[0] ?? 'application/octet-stream'

/** The kind a stored file turned out to be. An MP4 with no picture is audio. */
export function kindOf(format: string, hasPicture = true): AssetKind {
  const kind = (['audio', 'video', 'image', 'pdf'] as const).find((name) =>
    Object.values(FORMATS[name]).includes(format),
  )
  if (!kind) throw new UnsupportedTypeError(`${format} is not a format this app stores`)
  return kind === 'video' && !hasPicture ? 'audio' : kind
}
