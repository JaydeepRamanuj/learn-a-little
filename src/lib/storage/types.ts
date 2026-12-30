export type AssetKind = 'video' | 'audio' | 'image' | 'pdf'
/** Opaque outside this folder. Stored in the database as text. */
export type StorageId = string

export interface UploadTicket {
  storageId: StorageId
  /** POST multipart/form-data here. */
  url: string
  /** Send all of these, then the file as "file". */
  fields: Record<string, string>
}
export interface AssetInfo {
  storageId: StorageId
  kind: AssetKind
  bytes: number
  /** Null for an image or a PDF. */
  durationSeconds: number | null
}
export interface StorageUsage {
  creditsUsed: number
  creditsLimit: number
  storageCredits: number
  bandwidthCredits: number
  storageBytes: number
  /** Over the last 30 days. */
  bandwidthBytes: number
}
export interface UploadRequest {
  kind: AssetKind
  contentType: string
  bytes: number
}
export interface StorageDriver {
  /** The largest file of each kind that it takes. */
  readonly limits: Limits
  /** Throws FileTooLargeError or UnsupportedTypeError. The type becomes part of the id, so the provider can check it. */
  createUploadTicket(input: UploadRequest): Promise<UploadTicket>
  /** Asks the provider, never trusts the browser. Throws AssetNotFoundError, or FileTooLargeError for the real size. */
  confirmUpload(storageId: StorageId): Promise<AssetInfo>
  playbackUrl(storageId: StorageId): string
  /** For scripts. To leave a trace of the file before it is sent, make a ticket first and pass its id. */
  uploadFile(input: { path: string; kind: AssetKind; storageId?: StorageId }): Promise<AssetInfo>
  /** For scripts. Writes the file as it was uploaded to `path`. Throws AssetNotFoundError. */
  downloadFile(input: { storageId: StorageId; path: string; signal?: AbortSignal }): Promise<void>
  remove(storageId: StorageId): Promise<'deleted' | 'missing'>
  usage(): Promise<StorageUsage>
}

/** 1 MB as 1,000,000 bytes: safe whichever way the provider counts. */
export const LIMITS = { mediaBytes: 100_000_000, imageBytes: 10_000_000, pdfBytes: 10_000_000 } as const
export interface Limits {
  mediaBytes: number
  imageBytes: number
  pdfBytes: number
}

export const limitFor = (kind: AssetKind, limits: Limits = LIMITS) =>
  ({ video: limits.mediaBytes, audio: limits.mediaBytes, image: limits.imageBytes, pdf: limits.pdfBytes })[kind]

export class FileTooLargeError extends Error {
  override name = 'FileTooLargeError'
}
export class UnsupportedTypeError extends Error {
  override name = 'UnsupportedTypeError'
}
export class AssetNotFoundError extends Error {
  override name = 'AssetNotFoundError'
}

/** From this share on, the app says that storage is getting full. */
export const WARN_AT = 0.8
/** One credit is a gigabyte stored. Counted as 1,000,000,000 bytes, which warns a little early at worst. */
const CREDIT_BYTES = 1_000_000_000

/** Credits in use once this many more bytes are stored. */
export const creditsWith = (usage: StorageUsage, moreBytes: number) => usage.creditsUsed + moreBytes / CREDIT_BYTES

/** How much of the plan is used: 1 is all of it. */
export const shareUsed = (usage: StorageUsage, moreBytes = 0) =>
  usage.creditsLimit > 0 ? creditsWith(usage, moreBytes) / usage.creditsLimit : 1

/** For whoever set the app up. The provider doesn't hand out PDF files until it is told to. */
export const PDF_REFUSED =
  'Storage refused to hand out this PDF. If no PDF opens, sign in to Cloudinary, go to Settings, then Security, and turn on “Allow delivery of PDF and ZIP files”.'
