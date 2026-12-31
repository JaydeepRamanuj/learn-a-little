/// <reference lib="webworker" />
// Takes the sound out of a stretch of an episode's file, as Opus in Ogg, small enough to send to the server. The file
// is read from its address in ranges, never whole. Mediabunny stays out of the page's own code.
import {
  ALL_FORMATS,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  Input,
  OggOutputFormat,
  Output,
  Quality,
  UrlSource,
} from 'mediabunny'
import { SOUND_BITS_PER_SECOND } from './listening'
import type { CannotListenReason, FromSound, ToSound } from './sound-messages'

declare const self: DedicatedWorkerGlobalScope

const tell = (message: FromSound, transfer: Transferable[] = []) => self.postMessage(message, transfer)

class Refused extends Error {
  constructor(readonly reason: CannotListenReason) {
    super(reason)
  }
}

/** The parts of one episode, opened once each. */
const inputs = new Map<string, Input>()
const open = (url: string) => {
  let input = inputs.get(url)
  if (!input) {
    // Two tries, then the page hears of it and the person can try again.
    input = new Input({
      source: new UrlSource(url, { getRetryDelay: (tries) => (tries < 2 ? 1 : null) }),
      formats: ALL_FORMATS,
    })
    inputs.set(url, input)
  }
  return input
}

self.onmessage = ({ data }: MessageEvent<ToSound>) => {
  if (data.type !== 'piece') return
  void piece(data).catch((error: unknown) =>
    error instanceof Refused
      ? tell({ type: 'cannot', id: data.id, reason: error.reason })
      : tell({ type: 'failed', id: data.id, message: error instanceof Error ? error.message : String(error) }),
  )
}

async function piece({ id, url, from, to }: ToSound) {
  if (!(await canEncodeAudio('opus'))) throw new Refused('no-browser')
  const input = open(url)
  const audio = await input.getPrimaryAudioTrack().catch(() => {
    throw new Refused('unreadable')
  })
  if (!audio) throw new Refused('no-sound')
  const output = new Output({ format: new OggOutputFormat(), target: new BufferTarget() })
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    trim: { start: from, end: to },
    video: { discard: true },
    // One voice is enough to hear the words, and keeps ten minutes near 2.4 MB.
    audio: {
      codec: 'opus',
      numberOfChannels: 1,
      sampleRate: 48_000,
      bitrate: new Quality({ bitrate: SOUND_BITS_PER_SECOND }),
      forceTranscode: true,
    },
    showWarnings: false,
  })
  if (conversion.discardedTracks.some(({ track }) => track.id === audio.id)) throw new Refused('no-browser')
  if (!conversion.isValid) throw new Refused('unreadable')
  conversion.onProgress = (made) => tell({ type: 'progress', id, made })
  await conversion.execute()
  const bytes = output.target.buffer!
  tell({ type: 'sound', id, bytes }, [bytes])
}
