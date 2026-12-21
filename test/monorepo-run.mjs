// test/monorepo-run.mjs - audit takes every dir it is given, and --workspaces
// expands a monorepo's built sites (poststruct#171).
//
// The parser used `find` for the target dir, so every dir after the first was
// dropped without a word: `poststruct audit dist packages/*/dist` printed the
// first site's verdict as if it covered the tree. These legs drive the real
// binary over the real fixtures plus a temp monorepo.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const fail = (m) => { console.error(`FAIL monorepo: ${m}`); process.exit(1) }
const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ps-mono-')); dirs.push(d); return d }
const CLI = resolve('bin/cli.mjs')

function run(args, opts = {}) {
  try {
    const out = execFileSync('node', [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: opts.cwd })
    return { code: 0, out }
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` }
  }
}

try {
  // Two dirs: both are named in the readout, and the total line sums them.
  const two = run(['audit', 'test/fixtures/good', 'test/fixtures/bad'])
  if (!/in test\/fixtures\/good/.test(two.out)) fail(`first dir missing from readout: ${two.out.trim()}`)
  if (!/in test\/fixtures\/bad/.test(two.out)) fail(`second dir dropped from readout: ${two.out.trim()}`)
  if (!/across 2 dir\(s\), \d+ fail\(s\), \d+ warn\(s\)/.test(two.out)) fail(`no aggregate line: ${two.out.trim()}`)
  if (two.code !== 1) fail(`a failing dir must fail the run, got exit ${two.code}`)

  // A dir that does not exist refuses instead of vanishing.
  const missing = run(['audit', 'test/fixtures/good', join(tmp(), 'no-such-dist')])
  if (missing.code !== 2) fail(`missing dir must exit 2, got ${missing.code}`)
  if (!/No .*no-such-dist\/ directory/.test(missing.out)) fail(`missing dir must be named, got "${missing.out.trim()}"`)

  // A single dir keeps the 1.6 readout (no " in <dir>" suffix).
  const one = run(['audit', 'test/fixtures/good'])
  if (/in test\/fixtures\/good/.test(one.out)) fail(`single-dir readout changed: ${one.out.trim()}`)

  // --json: per-dir roots plus whole-tree totals that are the sum.
  const json = JSON.parse(run(['audit', 'test/fixtures/good', 'test/fixtures/bad', '--json']).out)
  if (json.schema !== 1) fail(`schema moved: ${json.schema}`)
  if (!Array.isArray(json.roots) || json.roots.length !== 2) fail(`roots must carry both dirs: ${JSON.stringify(json.roots)}`)
  const summed = json.roots.reduce((n, r) => n + r.counts.fail, 0)
  if (json.counts.fail !== summed) fail(`aggregate fail ${json.counts.fail} != roots sum ${summed}`)

  // --workspaces: the tree root plus each workspace's dist/ or web/dist/.
  const mono = tmp()
  mkdirSync(join(mono, 'dist'), { recursive: true })
  copyFileSync('test/fixtures/good/index.html', join(mono, 'dist', 'index.html'))
  mkdirSync(join(mono, 'lib', 'a', 'web', 'dist'), { recursive: true })
  copyFileSync('test/fixtures/good/index.html', join(mono, 'lib', 'a', 'web', 'dist', 'index.html'))
  mkdirSync(join(mono, 'lib', 'b', 'dist'), { recursive: true })
  copyFileSync('test/fixtures/good/index.html', join(mono, 'lib', 'b', 'dist', 'index.html'))
  mkdirSync(join(mono, 'lib', 'c'), { recursive: true })
  writeFileSync(join(mono, 'package.json'), JSON.stringify({ name: 'mono', workspaces: ['lib/*'] }))
  const ws = run(['audit', '--workspaces'], { cwd: mono })
  if (!/across 3 dir\(s\)/.test(ws.out)) fail(`--workspaces must find root + two workspaces (skipping lib/c): ${ws.out.trim()}`)

  // --workspaces refuses to be combined with a named dir.
  const both = run(['audit', '--workspaces', 'dist'], { cwd: mono })
  if (both.code !== 2) fail(`--workspaces + dir must exit 2, got ${both.code}`)
  if (!/--workspaces names the dirs itself/.test(both.out)) fail(`refusal must say why: ${both.out.trim()}`)

  // --workspaces in a tree with no built site refuses rather than passing.
  const empty = tmp()
  writeFileSync(join(empty, 'package.json'), JSON.stringify({ name: 'mono', workspaces: ['lib/*'] }))
  const none = run(['audit', '--workspaces'], { cwd: empty })
  if (none.code !== 2) fail(`empty --workspaces must exit 2, got ${none.code}`)
  if (!/found no built site/.test(none.out)) fail(`empty --workspaces must say so: ${none.out.trim()}`)

  console.log('ok monorepo: multi-dir audit, refusal, --workspaces, and the unchanged single-dir readout')
} finally {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
}
