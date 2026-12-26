import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')

/** Runs the check on a copy of the documents after changing something in it. */
function check(change = () => {}) {
  const copy = mkdtempSync(join(tmpdir(), 'docs-check-'))
  try {
    for (const name of ['docs', '.claude', 'CLAUDE.md', 'README.md']) cpSync(join(root, name), join(copy, name), { recursive: true })
    execFileSync('git', ['init', '-q', copy])
    // Start from a build where nothing has begun, whatever the real status is.
    edit(copy, 'docs/handoffs/README.md', (text) => text.replace(/^(\| \d{2}[a-z]? \| \[[^\]]+\]\([^)]+\) \|).*$/gm, '$1 planned | |'))
    change(copy)
    const { status, stderr } = spawnSync('node', [join(root, 'scripts/check-docs.mjs'), copy], { encoding: 'utf8' })
    return { status, stderr }
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}
function edit(copy, name, change) {
  const file = join(copy, name)
  const before = readFileSync(file, 'utf8')
  const after = change(before)
  writeFileSync(file, after)
}
const setStatus = (copy, number, value) =>
  edit(copy, 'docs/handoffs/README.md', (text) => text.replace(new RegExp(`^(\\| ${number} \\|.*?\\)) \\| planned \\| \\|$`, 'm'), `$1 | ${value} |`))
const fails = (result, pattern) => {
  assert.equal(result.status, 1)
  assert.match(result.stderr, pattern)
}

test('passes on the documents as they are', () => assert.deepEqual(check(), { status: 0, stderr: '' }))

test('a missing section is reported', () =>
  fails(check((c) => edit(c, 'docs/handoffs/16-release.md', (t) => t.replace('## Watch out for', '## Other'))), /16-release\.md: section "Watch out for"/))

test('a handoff that is not in the table is reported', () =>
  fails(check((c) => cpSync(join(c, 'docs/handoffs/TEMPLATE.md'), join(c, 'docs/handoffs/07b-more.md'))), /07b-more\.md is not in the status table/))

test('done needs an outcome, ticked tasks, a commit and everything before it done', () => {
  const result = check((c) => {
    edit(c, 'docs/handoffs/16-release.md', (t) =>
      t.replace(/## Outcome[\s\S]*/, '## Outcome\n\n_Not written._\n').replace(/^- \[x\]/m, '- [ ]'))
    setStatus(c, '16', 'done | ')
  })
  fails(result, /"Outcome" was never written/)
  assert.match(result.stderr, /unticked tasks/)
  assert.match(result.stderr, /16 is done but has no commit/)
  assert.match(result.stderr, /16 is done but 01 is planned/)
})

test('starting without the state from the session before is reported', () =>
  fails(
    check((c) => {
      edit(c, 'docs/handoffs/16-release.md', (t) => t.replace(/(## State when you arrive\n\n)[\s\S]*?(\n\n## Tasks)/, '$1_Written by the session before this one._$2'))
      setStatus(c, '16', 'in progress | ')
    }),
    /"State when you arrive" was never written/,
  ))

test('two sessions at once are reported', () =>
  fails(check((c) => { setStatus(c, '01', 'in progress | '); setStatus(c, '02', 'in progress | ') }), /more than one session is in progress: 01, 02/))

test('a broken link is reported', () =>
  fails(check((c) => appendFileSync(join(c, 'README.md'), '\n[gone](docs/gone.md)\n')), /broken link to docs\/gone\.md/))

test('a skill whose name does not match its folder is reported', () =>
  fails(check((c) => edit(c, '.claude/skills/verify-ui/SKILL.md', (t) => t.replace('name: verify-ui', 'name: other'))), /name does not match its folder/))

test('secrets and personal addresses are reported without being printed', () => {
  // Built in pieces so that this file doesn't trip the check itself.
  const key = 'sb_' + 'secret_' + 'x'.repeat(30)
  const address = 'someone' + '@' + 'gmail.com'
  const url = 'https://example.com/video/' + 'authenticated/s--' + 'AbCdEfGh' + '--/v1/a.mp4'
  const result = check((c) => writeFileSync(join(c, 'docs/leak.md'), [key, address, url].join('\n')))
  fails(result, /line 1 looks like a Supabase secret key/)
  assert.match(result.stderr, /line 2 looks like a personal email address/)
  assert.match(result.stderr, /line 3 looks like a signed Cloudinary address/)
  assert.ok(!result.stderr.includes(key) && !result.stderr.includes(address))
})
