// Puts the files pdf.js fetches while it reads into public/pdfjs: fonts that many PDFs don't bring along, tables for
// Asian scripts, and decoders for scanned pages. `pnpm dev` and `pnpm build` run this. The worker is not among them:
// the build takes care of that one.
import { cpSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const from = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
const to = join(import.meta.dirname, '../public/pdfjs')
rmSync(to, { recursive: true, force: true })
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
  cpSync(join(from, folder), join(to, folder), { recursive: true })
