export type CannotListenReason = 'no-browser' | 'no-sound' | 'unreadable'

export type ToSound = { type: 'piece'; id: number; url: string; from: number; to: number }
export type FromSound =
  | { type: 'progress'; id: number; made: number }
  | { type: 'sound'; id: number; bytes: ArrayBuffer }
  | { type: 'cannot'; id: number; reason: CannotListenReason }
  | { type: 'failed'; id: number; message: string }
