#!/usr/bin/env node
// bin/cli.mjs - poststruct audit [dir ...] [--json] [--module x] [--workspaces] | lint-packs [--deep] [--json] [--against <lib>] [dir]
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { runAudit } from '../src/index.mjs'
import { loadConfig } from '../src/config.mjs'
import { runLintPacks } from '../src/lint-packs.mjs'

const args = process.argv.slice(2)
// The version truth is package.json (the family rule): the publish lane's
// verify job probes the INSTALLED bin with --version, so the answer must
// come from the packaged tree, never a hardcoded literal that can drift.
if (args[0] === '--version') { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); process.exit(0) }
// The leading verb (coreforge/explore family convention: poststruct audit [dir])
// is a dispatch token, never a target path (issue#7 B1: the documented
// `poststruct audit dist/` form previously fed 'audit' into dirArg and died
// with "No HTML files in audit/"). The verbless form `poststruct dist` keeps
// working: only a known verb is ever stripped, so a typo'd first word cannot
// silently become a verb OR a fantasy directory.
const VERBS = new Set(['audit', 'lint-packs'])
if (args[0] === 'lint-packs') {
  // The pack lint lane as a discoverable verb (mirrors crashtest's
  // lint-packs, issue #32): the repo's own packstruct install, never
  // downloaded, pass-through exit codes, loud refusal when absent.
  process.exit(runLintPacks({ argv: args.slice(1), cwd: process.cwd(), json: args.includes('--json') }))
}
const rest = VERBS.has(args[0]) ? args.slice(1) : args
const json = rest.includes('--json')
// Flags that take a VALUE, and the value must never be mistaken for the dir.
// (issue#7 B2: the --module value was once silently fed into dirArg.)
const VALUED = ['--module', '--external-cache', '--external-concurrency', '--external-retries', '--external-timeout', '--max-warnings']
const flags = {}
for (const flag of VALUED) {
  const i = rest.indexOf(flag)
  if (i < 0) { flags[flag] = null; continue }
  const v = rest[i + 1]
  if (v === undefined || v.startsWith('-')) {
    console.error(`poststruct: ${flag} needs a value`)
    process.exit(2)
  }
  flags[flag] = v
}
const moduleFilter = flags['--module']
const consumed = new Set()
for (const flag of VALUED) {
  const at = rest.indexOf(flag)
  if (at >= 0) { consumed.add(at); consumed.add(at + 1) }
}
// Every positional is a target (poststruct#171): `find` kept the first and
// dropped the rest, so a monorepo audit reported one site's verdict for all.
const explicitDirs = rest.filter((a, i) => !a.startsWith('-') && !consumed.has(i))
const workspaces = rest.includes('--workspaces')
const checkExternal = rest.includes('--check-external')
const num = (flag) => (flags[flag] != null ? Number(flags[flag]) : undefined)
// The CI budget: a tree that wants its voice rules to gate says so here, since
// the pack ships its taste rules at warn so a first run reports instead of
// refusing. Unset means unlimited, which is the historical behavior.
let maxWarnings = null
if (flags['--max-warnings'] != null) {
  const raw = flags['--max-warnings']
  if (!/^\d+$/.test(raw)) {
    console.error(`poststruct: --max-warnings needs a non-negative integer, got "${raw}"`)
    process.exit(2)
  }
  maxWarnings = Number(raw)
}

// A monorepo builds more than one site. --workspaces is the root dir the
// config already names plus every workspace's dist/ or web/dist/ that exists;
// a workspace with no build is skipped rather than refused, because a package
// that ships no site is the normal case in a mixed tree.
const workspaceDists = (cwd, rootDir) => {
  let pkg
  try {
    pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
  } catch {
    throw new Error(`--workspaces needs a readable package.json in ${cwd}`)
  }
  const declared = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages
  if (!Array.isArray(declared) || declared.length === 0) {
    throw new Error('package.json declares no workspaces: --workspaces has nothing to expand')
  }
  const dirs = []
  const add = (dir) => {
    const abs = resolve(cwd, dir)
    if (existsSync(abs) && !dirs.includes(abs)) dirs.push(abs)
  }
  add(rootDir)
  const expand = (pattern) => {
    if (!pattern.endsWith('/*')) return [pattern]
    const base = pattern.slice(0, -2)
    try {
      return readdirSync(resolve(cwd, base), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => join(base, e.name))
    } catch {
      return []
    }
  }
  for (const pattern of declared) {
    for (const ws of expand(pattern)) {
      add(join(ws, 'dist'))
      add(join(ws, 'web', 'dist'))
    }
  }
  if (dirs.length === 0) {
    throw new Error(`--workspaces found no built site in ${cwd} (${rootDir}, or <workspace>/dist, <workspace>/web/dist)`)
  }
  return dirs
}

try {
  const config = await loadConfig(process.cwd())
  // The flag overrides; the config is the tree's own declaration, so the shell
  // that drives this audit and the tree that owns the backlog share one number
  // (coreforge #206).
  if (maxWarnings == null && config.maxWarnings != null) maxWarnings = config.maxWarnings
  if (workspaces && explicitDirs.length) {
    console.error(`poststruct: --workspaces names the dirs itself (got ${explicitDirs.length} dir(s) as well)`)
    process.exit(2)
  }
  // An explicit CLI dir wins; otherwise the config's dir, then the default.
  const dirs = workspaces
    ? workspaceDists(process.cwd(), config.dir || 'dist')
    : explicitDirs.length
      ? explicitDirs
      : [config.dir || 'dist']
  const external = checkExternal
    ? {
        cache: flags['--external-cache'],
        concurrency: num('--external-concurrency'),
        retries: num('--external-retries'),
        timeoutMs: num('--external-timeout'),
        allowPrivate: rest.includes('--external-allow-private'),
      }
    : null
  const results = []
  for (const dir of dirs) {
    const r = await runAudit(dir, { module: moduleFilter, config, checkExternal, external })
    results.push({ dir, r })
  }
  const counts = results.reduce((acc, { r }) => ({ fail: acc.fail + r.counts.fail, warn: acc.warn + r.counts.warn }), { fail: 0, warn: 0 })
  const pagesChecked = results.reduce((n, { r }) => n + r.pagesChecked, 0)
  const findings = results.flatMap(({ r }) => r.findings)
  const externalTotal = results.some(({ r }) => r.external)
    ? results.reduce((acc, { r }) => (r.external
      ? { checked: acc.checked + r.external.checked, cached: acc.cached + r.external.cached, broken: acc.broken + r.external.broken, blocked: acc.blocked + r.external.blocked }
      : acc), { checked: 0, cached: 0, broken: 0, blocked: 0 })
    : null
  const overBudget = maxWarnings != null && counts.warn > maxWarnings
  const ok = counts.fail === 0 && !overBudget
  if (json) {
    console.log(JSON.stringify({
      schema: 1,
      counts,
      ok,
      maxWarnings,
      findings,
      ...(externalTotal ? { external: externalTotal } : {}),
      // Additive (schema 1): the fields above stay the whole-tree totals, so a
      // single-dir caller reads exactly the 1.6 shape, and `roots` is where a
      // monorepo run says which site carried which finding.
      roots: results.map(({ dir, r }) => ({
        dir,
        pagesChecked: r.pagesChecked,
        sitemapLocs: r.sitemapLocs,
        counts: r.counts,
        ok: r.counts.fail === 0,
        findings: r.findings,
        ...(r.external ? { external: r.external } : {}),
      })),
    }, null, 2))
  } else {
    const mod = moduleFilter ? ` (module: ${moduleFilter})` : ''
    const extNote = (x) => (x ? `, external ${x.checked} url(s) (${x.cached} cached, ${x.broken} broken${x.blocked ? `, ${x.blocked} blocked` : ''})` : '')
    const sitemap = (locs) => (locs == null ? 'not audited' : `has ${locs} loc entries`)
    for (const { dir, r } of results) {
      const cfg = r.config ? `, config ${r.config}` : ''
      const where = results.length > 1 ? ` in ${dir}` : ''
      console.log(`poststruct: ${r.pagesChecked} baked page(s) checked${mod}${cfg}${extNote(r.external)}, sitemap ${sitemap(r.sitemapLocs)}${where}`)
      for (const fd of r.findings) console.log(`  ${fd.level.toUpperCase()} ${fd.page}: ${fd.message}`)
    }
    if (results.length > 1) {
      console.log(`poststruct: ${pagesChecked} baked page(s) checked across ${results.length} dir(s), ${counts.fail} fail(s), ${counts.warn} warn(s)`)
    }
    if (overBudget) console.error(`poststruct: ${counts.warn} warning(s) over the --max-warnings budget of ${maxWarnings}`)
  }
  process.exit(ok ? 0 : 1)
} catch (e) {
  console.error(`poststruct: ${e.message}`)
  process.exit(2)
}
