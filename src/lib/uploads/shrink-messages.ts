import type { MediaKind } from './files'
import type { CannotShrinkReason } from './plan'

/** What the page tells the worker that makes large files into parts. */
export type FromPage =
  | { type: 'start'; file: File; limit: number; folder: string; copy: boolean }
  /** The part was sent and deleted: make the next. */
  | { type: 'next' }

/** What the worker tells the page. */
export type FromWorker =
  | { type: 'progress'; part: number; parts: number; made: number }
  /** A part is ready, in the folder under `name`. */
  | { type: 'part'; name: string; part: number; parts: number; kind: MediaKind; contentType: string }
  | { type: 'done' }
  | { type: 'cannot'; reason: CannotShrinkReason }
  | { type: 'failed'; message: string }
