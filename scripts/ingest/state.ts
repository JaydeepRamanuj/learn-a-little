import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

export const STATE_FILE = '.learn-a-little.json'

const file = z.object({
  size: z.number(),
  modified: z.number(),
  seriesId: z.string(),
  parts: z.array(z.object({ storageId: z.string(), bytes: z.number(), seconds: z.number() })),
  episodeId: z.string().optional(),
})
const schema = z.object({ version: z.literal(1), files: z.record(z.string(), file) })
export type State = z.infer<typeof schema>
export type FileRecord = z.infer<typeof file>

/** What earlier runs did in this folder. A file that can't be read is set aside, so that nothing in it is lost. */
export async function loadState(folder: string): Promise<{ state: State; damaged: boolean }> {
  const path = join(folder, STATE_FILE)
  const nothing: State = { version: 1, files: {} }
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: nothing, damaged: false }
    throw error
  }
  try {
    return { state: schema.parse(JSON.parse(text)), damaged: false }
  } catch {
    await writeFile(`${path}.damaged`, text)
    return { state: nothing, damaged: true }
  }
}

/** Written beside it and then put in its place, so that stopping at any moment leaves a whole file. */
export async function saveState(folder: string, state: State): Promise<void> {
  const path = join(folder, STATE_FILE)
  await writeFile(`${path}.new`, `${JSON.stringify(state, null, 2)}\n`)
  await rename(`${path}.new`, path)
}
