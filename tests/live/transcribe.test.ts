import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { linesFrom } from '@/lib/transcript/words'
import { takeSound } from '../../scripts/ingest/ffmpeg'
import { hear } from '../../scripts/transcribe/gemini'

const key = process.env.GEMINI_API_KEY
// ffmpeg can speak only if it was built with flite.
const speaks = execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).includes(' flite ')

let folder: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'live-transcribe-'))
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

test.skipIf(!key || !speaks)(
  'Gemini gives the words of a clip, each at the time it is said',
  { timeout: 300_000 },
  async () => {
    const speak = (name: string, text: string) => {
      const path = join(folder, name)
      execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `flite=text='${text}'`, path])
      return path
    }
    // Each sentence begins where its file does: at 0, at 10 and at 20 seconds.
    const sound = await takeSound(
      [
        { path: speak('one.wav', 'A tool is a function that a model may call.'), seconds: 10 },
        { path: speak('two.wav', 'Memory keeps what was said before.'), seconds: 10 },
        { path: speak('three.wav', 'An agent decides what to do next.'), seconds: 10 },
      ],
      folder,
    )
    const lines = linesFrom(await hear({ path: sound, key: key! }))
    for (const [word, time] of [
      ['function', 0],
      ['memory', 10],
      ['agent', 20],
    ] as const) {
      const line = lines.find(({ text }) => text.toLowerCase().includes(word))
      expect(line, word).toBeDefined()
      expect(Math.abs(line!.start - time), word).toBeLessThan(1)
    }
  },
)
