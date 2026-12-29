// Checks the documents that sessions rely on. No dependencies, so it runs before anything is installed.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const root = resolve(process.argv[2] ?? join(import.meta.dirname, '..'))
const problems = []
const report = (file, message) => problems.push(`${relative(root, file)}: ${message}`)
const read = (file) => readFileSync(file, 'utf8')

const SECTIONS = ['Goal', 'State when you arrive', 'Tasks', 'Not in this session', 'Watch out for', 'Done when', 'Outcome']
const STATUSES = ['planned', 'in progress', 'done', 'blocked']
const HANDOFF = /^(\d{2}[a-z]?)-[a-z0-9-]+\.md$/

function section(text, name) {
  const lines = text.split('\n')
  const start = lines.indexOf(`## ${name}`)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith('## '))
  return rest.slice(0, end < 0 ? undefined : end).join('\n').trim()
}
const isPlaceholder = (body) => /^_[^\n]*_$/.test(body)

// Handoffs: complete, listed, and filled in where their status says they should be.
const handoffs = join(root, 'docs/handoffs')
const index = join(handoffs, 'README.md')
const rows = [...read(index).matchAll(/^\| (\d{2}[a-z]?) \| \[[^\]]+\]\(([^)]+)\) \| ([^|]+?) \| ([^|]*?) ?\|$/gm)].map(
  ([, number, file, status, commit]) => ({ number, file, status, commit: commit.trim() }),
)
const files = readdirSync(handoffs).filter((name) => HANDOFF.test(name))
for (const name of files) if (!rows.some((row) => row.file === name)) report(index, `${name} is not in the status table`)

rows.forEach((row, position) => {
  const file = join(handoffs, row.file)
  if (!existsSync(file)) return report(index, `${row.file} is in the table but does not exist`)
  if (!STATUSES.some((status) => row.status === status || (status === 'blocked' && row.status.startsWith('blocked'))))
    report(index, `${row.number} has unknown status "${row.status}"`)
  const text = read(file)
  for (const name of SECTIONS) if (!section(text, name)) report(file, `section "${name}" is missing or empty`)
  const started = row.status !== 'planned'
  if (started && isPlaceholder(section(text, 'State when you arrive') ?? '_x_'))
    report(file, 'has started, but "State when you arrive" was never written')
  if (row.status === 'done') {
    if (isPlaceholder(section(text, 'Outcome') ?? '_x_')) report(file, 'is done, but "Outcome" was never written')
    if (/^- \[ \]/m.test(section(text, 'Tasks') ?? '')) report(file, 'is done, but has unticked tasks')
    if (!row.commit) report(index, `${row.number} is done but has no commit`)
    const earlier = rows.slice(0, position).find((other) => other.status !== 'done')
    if (earlier) report(index, `${row.number} is done but ${earlier.number} is ${earlier.status}`)
  }
})
const running = rows.filter((row) => row.status === 'in progress')
if (running.length > 1) report(index, `more than one session is in progress: ${running.map((row) => row.number).join(', ')}`)

// Everything git tracks or would track, so ignored files are left alone.
const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(Boolean).map((name) => join(root, name)).filter((file) => existsSync(file) && statSync(file).isFile())

// Links between documents.
for (const file of tracked.filter((name) => name.endsWith('.md'))) {
  const text = read(file).replace(/```[\s\S]*?```/g, '')
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue
    if (!existsSync(resolve(dirname(file), decodeURI(target.split('#')[0])))) report(file, `broken link to ${target}`)
  }
}

// Skills need a name that matches their folder and a description, or they are never found.
const skills = join(root, '.claude/skills')
for (const name of existsSync(skills) ? readdirSync(skills) : []) {
  const file = join(skills, name, 'SKILL.md')
  if (!existsSync(file)) { report(file, 'is missing'); continue }
  const header = /^---\n([\s\S]*?)\n---\n/.exec(read(file))?.[1] ?? ''
  if (!new RegExp(`^name: ${name}$`, 'm').test(header)) report(file, 'name does not match its folder')
  if (!/^description: \S/m.test(header)) report(file, 'has no description')
}

// This repository is public. The match itself is never printed.
const SECRETS = [
  ['a Supabase secret key', /sb_secret_[A-Za-z0-9_-]{20,}/],
  ['a Cloudinary address with its secret', /cloudinary:\/\/\d+:[A-Za-z0-9_-]{10,}@/],
  ['a signed Cloudinary address', /\/authenticated\/s--[A-Za-z0-9_-]{8,}--\//],
  ['a Google API key', /AIza[A-Za-z0-9_-]{35}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a JWT', /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/],
  ['a personal email address', /[A-Za-z0-9._%+-]+@(?:gmail|outlook|hotmail|yahoo|icloud|proton)\.[a-z]+/i],
]
for (const file of tracked) {
  if (/\.(png|jpe?g|webp|ico|woff2?|mp4|webm|m4a|mp3|wav|pdf)$|pnpm-lock\.yaml$/.test(file)) continue
  const lines = read(file).split('\n')
  lines.forEach((line, i) => {
    for (const [what, pattern] of SECRETS) if (pattern.test(line)) report(file, `line ${i + 1} looks like ${what}`)
  })
}

if (problems.length) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'))
  process.exit(1)
}
console.log(`Docs are in order: ${rows.length} handoffs, ${rows.filter((row) => row.status === 'done').length} done.`)
