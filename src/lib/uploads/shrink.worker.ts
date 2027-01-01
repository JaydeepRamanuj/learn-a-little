/// <reference lib="webworker" />
// Makes a video or recording that is too large into parts that fit, one at a time: split as it is, with nothing encoded
// anew (D184), or made smaller (D149, D150). Each part is its own conversion, written to the origin private file system,
// never held in memory. The page reads the part from there, sends it, deletes it, and then asks for the next.
import {
  ALL_FORMATS,
  BlobSource,
  canEncodeAudio,
  Conversion,
  EncodedPacketSink,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny'
import {
  AUDIO_BITS_PER_SECOND,
  canKeep,
  heightFor,
  planCuts,
  planParts,
  shorterPart,
  splitEvenly,
  VIDEO_BITS_PER_SECOND,
  type CannotShrinkReason,
  type Span,
} from './plan'
import type { FromPage, FromWorker } from './shrink-messages'

declare const self: DedicatedWorkerGlobalScope

const tell = (message: FromWorker) => self.postMessage(message)

let asked: () => void = () => {}
self.onmessage = ({ data }: MessageEvent<FromPage>) => {
  if (data.type === 'start')
    void makeParts(data).catch((error: unknown) =>
      error instanceof Refused
        ? tell({ type: 'cannot', reason: error.reason })
        : tell({ type: 'failed', message: error instanceof Error ? error.message : String(error) }),
    )
  if (data.type === 'next') asked()
}

class Refused extends Error {
  constructor(readonly reason: CannotShrinkReason) {
    super(reason)
  }
}

/** The tracks to keep, as they are shown. Throws when the file can't be read at all. */
async function tracksOf(input: Input) {
  try {
    const [video, audio, seconds] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
      input.computeDuration(),
    ])
    if ((!video && !audio) || !(seconds > 0)) throw new Refused('unreadable')
    return { video, audio, seconds }
  } catch (error) {
    throw error instanceof Refused ? error : new Refused('unreadable')
  }
}

/** Even, as H.264 needs, at most 720 lines high, never enlarged. */
function sizeFor(video: InputVideoTrack) {
  const height = heightFor(video.displayHeight)
  return { width: Math.max(2, Math.round((video.displayWidth * height) / video.displayHeight / 2) * 2), height }
}

const audioFor = (audio: InputAudioTrack) => ({
  codec: 'aac' as const,
  quality: new Quality({ bitrate: AUDIO_BITS_PER_SECOND }),
  forceTranscode: true,
  // The encoders know these well.
  ...(audio.numberOfChannels > 2 && { numberOfChannels: 2 }),
  ...(![44_100, 48_000].includes(audio.sampleRate) && { sampleRate: 48_000 }),
})

/** The file from one key frame to the next, with what each such stretch weighs, sound included. */
async function stretchesOf(video: InputVideoTrack | null, audio: InputAudioTrack | null) {
  const stretches: { start: number; bytes: number }[] = []
  if (video)
    for await (const packet of new EncodedPacketSink(video).packets(undefined, undefined, { metadataOnly: true })) {
      if (packet.type === 'key' || !stretches.length) stretches.push({ start: packet.timestamp, bytes: 0 })
      stretches.at(-1)!.bytes += packet.byteLength
    }
  if (audio) {
    let at = 0
    for await (const packet of new EncodedPacketSink(audio).packets(undefined, undefined, { metadataOnly: true })) {
      // A recording can be cut before any of its packets.
      if (!video) stretches.push({ start: packet.timestamp, bytes: packet.byteLength })
      else {
        while (at + 1 < stretches.length && stretches[at + 1]!.start <= packet.timestamp) at++
        stretches[at]!.bytes += packet.byteLength
      }
    }
  }
  if (stretches[0]) stretches[0].start = 0
  return stretches
}

/** Where to cut a file that is split as it is. Refuses what wouldn't play everywhere, or can't be cut small enough. */
async function cutsFor(
  { video, audio, seconds }: Awaited<ReturnType<typeof tracksOf>>,
  limit: number,
): Promise<Span[]> {
  const codecs = {
    video: video ? await video.getCodecParameterString() : undefined,
    audio: audio ? await audio.getCodecParameterString() : undefined,
  }
  if (!canKeep(codecs)) throw new Refused('needs-converting')
  const spans = planCuts(await stretchesOf(video, audio), seconds, limit)
  if (!spans) throw new Refused('cannot-cut')
  return spans
}

async function makeParts({ file, limit, folder: folderName, copy }: Extract<FromPage, { type: 'start' }>) {
  // Only workers have this, and Safari only since 15.2.
  if (!('createSyncAccessHandle' in FileSystemFileHandle.prototype)) throw new Refused('no-browser')
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const tracks = await tracksOf(input)
  const { video, audio, seconds } = tracks
  // Chromium on Linux, and others, have no AAC encoder of their own. This one is about 1 MB.
  if (!copy && audio && !(await canEncodeAudio('aac'))) (await import('@mediabunny/aac-encoder')).registerAacEncoder()

  const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(folderName, { create: true })
  const ending = video ? 'mp4' : 'm4a'
  let spans = copy ? await cutsFor(tracks, limit) : planParts(seconds, limit, { video: !!video })
  for (let index = 0; index < spans.length; index++) {
    const span = spans[index]!
    const name = `part-${index + 1}.${ending}`
    const bytes = await makePart(input, { video, audio }, span, folder, name, copy, (made) =>
      tell({ type: 'progress', part: index + 1, parts: spans.length, made }),
    )
    if (bytes > limit) {
      if (copy) throw new Refused('cannot-cut')
      // Encoders keep to a rate only roughly. Made again shorter, and the rest planned anew.
      await folder.removeEntry(name)
      spans = [
        ...spans.slice(0, index),
        ...splitEvenly({ start: span.start, end: seconds }, shorterPart(span, bytes, limit)),
      ]
      index--
      continue
    }
    const next = new Promise<void>((resolve) => (asked = resolve))
    tell({
      type: 'part',
      name,
      part: index + 1,
      parts: spans.length,
      kind: video ? 'video' : 'audio',
      contentType: video ? 'video/mp4' : 'audio/mp4',
    })
    await next
  }
  input.dispose()
  tell({ type: 'done' })
}

/** One part, from `span` of the file, into `name`. Gives its size. */
async function makePart(
  input: Input,
  { video, audio }: { video: InputVideoTrack | null; audio: InputAudioTrack | null },
  span: Span,
  folder: FileSystemDirectoryHandle,
  name: string,
  copy: boolean,
  onProgress: (made: number) => void,
) {
  const handle = await folder.getFileHandle(name, { create: true })
  const access = await handle.createSyncAccessHandle()
  try {
    access.truncate(0)
    const output = new Output({
      // The index goes at the front, in room kept for it, so the file plays before it is all there.
      format: new Mp4OutputFormat({ fastStart: 'reserve' }),
      target: new StreamTarget(
        new WritableStream({ write: (chunk) => void access.write(chunk.data, { at: chunk.position }) }),
      ),
    })
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      trim: span,
      // Without `forced`, a track that can't be copied would be encoded anew without a word.
      ...(copy
        ? { copy: { mode: 'forced' as const } }
        : {
            video: video
              ? {
                  ...sizeFor(video),
                  fit: 'fill' as const,
                  codec: 'avc' as const,
                  quality: new Quality({ bitrate: VIDEO_BITS_PER_SECOND }),
                  forceTranscode: true,
                }
              : undefined,
            audio: audio ? audioFor(audio) : undefined,
          }),
      showWarnings: false,
    })
    // Mediabunny leaves out a track it can't read or encode, and succeeds all the same (D150).
    for (const { track } of conversion.discardedTracks) {
      if (track.id === video?.id) throw new Refused(copy ? 'needs-converting' : 'would-lose-picture')
      if (track.id === audio?.id) throw new Refused(copy ? 'needs-converting' : 'would-lose-sound')
    }
    if (!conversion.isValid) throw new Refused('unreadable')
    conversion.onProgress = (made) => onProgress(made)
    await conversion.execute()
    access.flush()
    return access.getSize()
  } finally {
    access.close()
  }
}
