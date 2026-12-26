import { execFileSync } from 'node:child_process'
import { appendFileSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const make = (path: string, ...args: string[]) => {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, path], { stdio: ['ignore', 'ignore', 'inherit'] })
  return path
}
const tone = (seconds: number) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`]

/** How much lighter the picture gets each second, on a scale that starts at 16. Good for about 10 seconds. */
const STEP = 20

/**
 * A video whose picture shows the time: as grey that gets lighter, for tests to read, and as digits, for people.
 * `from` is where the clip begins in a longer episode.
 */
export const makeVideo = (folder: string, { name = 'clip.mp4', seconds = 2, from = 0, rate = 25 } = {}) =>
  make(
    join(folder, name),
    ...['-f', 'lavfi', '-i', `color=black:size=320x180:rate=${rate}:duration=${seconds}`, ...tone(seconds)],
    '-vf',
    `geq=lum='16+(T+${from})*${STEP}':cb=128:cr=128,drawtext=text='%{pts\\:hms\\:${from}}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black`,
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', '-g', '25'],
    ...['-c:a', 'aac', '-shortest', '-movflags', '+faststart', '-f', 'mp4'],
  )

/** The time a grey value from `makeVideo` stands for. Browsers stretch 16–235 to 0–255. */
export const secondsShown = (grey: number) => ((grey / 255) * 219) / STEP

export const makeAudio = (folder: string, name = 'clip.m4a', seconds = 2) =>
  make(join(folder, name), ...tone(seconds), ...(name.endsWith('.m4a') ? ['-c:a', 'aac'] : []))

/** An .m4a that is a plain MP4 inside, as many programs write them. */
export const makePlainM4a = (folder: string, seconds = 2) =>
  make(join(folder, 'plain.m4a'), ...tone(seconds), '-c:a', 'aac', '-f', 'mp4')

export const makeImage = (folder: string, name = 'picture.png') =>
  make(join(folder, name), '-f', 'lavfi', '-i', 'testsrc=size=160x90', '-frames:v', '1')

export const makeAudioWithCover = (folder: string) =>
  make(
    join(folder, 'cover.mp3'),
    ...['-i', makeAudio(folder, 'plain.mp3'), '-i', makeImage(folder, 'cover.jpg')],
    ...['-map', '0', '-map', '1', '-c', 'copy', '-disposition:v', 'attached_pic'],
  )

/** A video with a lot going on in it, saved wastefully, so that compressing makes a difference. */
export const makeBusyVideo = (folder: string, name: string, seconds: number) =>
  make(
    join(folder, name),
    ...['-f', 'lavfi', '-i', `testsrc2=size=96x54:rate=25:duration=${seconds}`, ...tone(seconds)],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '4', '-pix_fmt', 'yuv420p'],
    ...['-c:a', 'aac', '-shortest', '-movflags', '+faststart', '-f', 'mp4'],
  )

/** Makes an MP4 larger without adding anything to it, and without using the disk space. */
export function pad(path: string, bytes: number) {
  const extra = bytes - statSync(path).size
  const header = Buffer.alloc(8)
  header.writeUInt32BE(extra)
  header.write('free', 4)
  appendFileSync(path, header)
  truncateSync(path, bytes)
  return path
}

/** A PDF whose pages say "Page 1 of 10" and so on. Its font isn't inside it, as is allowed for the usual ones. */
export function makePdf(folder: string, name = 'paper.pdf', pages = 1) {
  const numbers = Array.from({ length: pages }, (_, index) => index + 1)
  const words = (page: number) => `BT /F1 24 Tf 60 700 Td (Page ${page} of ${pages}) Tj ET`
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Count ${pages}/Kids[${numbers.map((page) => `${page * 2 + 2} 0 R`).join(' ')}]>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    ...numbers.flatMap((page) => [
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${page * 2 + 3} 0 R>>`,
      `<</Length ${words(page).length}>>stream\n${words(page)}\nendstream`,
    ]),
  ]
  let text = '%PDF-1.4\n'
  const places = objects.map((object, index) => {
    const place = text.length
    text += `${index + 1} 0 obj${object}endobj\n`
    return place
  })
  const table = places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}`
  text += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${text.lastIndexOf('xref')}\n%%EOF\n`
  const path = join(folder, name)
  writeFileSync(path, text, 'latin1')
  return path
}
