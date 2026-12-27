import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { probe, takeSound } from '../../scripts/ingest/ffmpeg'
import { makeAudio } from '../helpers/media'

let folder: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'sound-'))
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

test('a part whose sound is too short or too long doesn’t move what comes after it', async () => {
  const path = makeAudio(folder, 'tone.wav', 1)
  const sound = await takeSound(
    [
      { path, seconds: 3 },
      { path, seconds: 0.5 },
      { path, seconds: 2 },
    ],
    folder,
  )
  expect((await probe(sound)).seconds).toBeCloseTo(5.5, 2)
  const { stderr } = spawnSync('ffmpeg', ['-i', sound, '-af', 'silencedetect=noise=-50dB:d=0.2', '-f', 'null', '-'], {
    encoding: 'utf8',
  })
  const silences = [...stderr.matchAll(/silence_(?:start|end): ([\d.]+)/g)].map(([, time]) => Number(time))
  expect(silences.map((time) => Math.round(time * 10) / 10)).toEqual([1, 3, 4.5, 5.5])
})
