#!/usr/bin/env node
// The poststruct pack runner - the TEXT leg's own campaign lane, in the
// family shape (zero dependencies, moduleCtx-armed, committed verdict
// ledger). Today it runs one real pack:
//
//   packs/public/eyes-reference/  - the eye companion: every og/twitter
//     image a baked page declares must be REAL pixels the scrapers see
//     (magic bytes, IHDR dims vs declared og:image:width/height, plausible
//     size; SVG refs rasterize through the eyestruct raster gate).
//
// Crashledger semantics on packs/eye-ledger.json: a NEW EXPLOITED fails,
// a verdict change vs a recorded row fails, re-baseline is explicit
// --adopt. Targets the audited site via --dist (default ../gistory dist).
// A second leg ships with eyestruct-shapes: file checks over a canon-
// carrying lab tree (the default walks OUT for the nearest labs/.eyes
// canon; EYESTRUCT_TREE overrides) - absent tree, one BOUNDED docket,
// never a fake pass.

'use strict'

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverPackDirs, loadPackDir, realDir, resolvePackSpec } from '../src/packs.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const LEDGER = path.join(ROOT, 'packs', 'eye-ledger.json')
const PKG = 'poststruct-pack-runner'

const adopt = process.argv.includes('--adopt')
const distIdx = process.argv.indexOf('--dist')

// Resolution order for the audited site: --dist <path>, else
// POSTSTRUCT_DIST (the HOST DECISION env knob - on a standalone checkout the
// honest default is ./dist; the gistory-relative sibling only wins when
// someone audits gistory FROM poststruct, and even there the env knob
// outranks the sibling guess), then the gistory-mount sibling, then ./dist.
const distEnv = process.env.POSTSTRUCT_DIST
const candidates = [
  distIdx !== -1 ? path.resolve(process.cwd(), process.argv[distIdx + 1]) : null,
  distEnv ? path.resolve(distEnv) : null,
  path.resolve(ROOT, '..', 'dist'),
  path.resolve(ROOT, 'dist'),
].filter(Boolean)
const distDir = candidates.find((p) => fs.existsSync(path.join(p, 'index.html')))

// The eyestruct interop resolver: bounded remote refs mirrored to the
// local staging copy (production absolute URLs point at this same repo's
// own card, so a local twin is the deterministic stand-in). A missing twin
// keeps the BOUNDED verdict - an absent mirror must never look like a PASS.
const localTwinRels = new Map([
  ['https://gistory.creadev.org/og-image.png', ['og-image.png', 'public/og-image.png']],
  ['https://docs.creadev.org/gistory/og-image.png', ['../gistory/docs/og-image.png']],
])

// EYESTRUCT_BIN: the raster leg's host-decision knob. Eyestruct is an npm
// dependency now (EXACT pin "1.0.0" in devDependencies, the packstruct
// discipline): the standalone default walks OUT from ROOT for
// node_modules/eyestruct/bin/eyestruct.js - it finds the staging tree's
// own install AND a host repo's root install. Env still outranks it - a
// checkout picks its own truth. Never a bare `npx eyestruct`: the pin
// discipline the ecosystem carries everywhere else.
let eyestructBin = null
if (process.env.EYESTRUCT_BIN) {
  eyestructBin = path.resolve(process.env.EYESTRUCT_BIN)
} else {
  for (let dir = ROOT; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', 'eyestruct', 'bin', 'eyestruct.js')
    if (fs.existsSync(candidate)) { eyestructBin = candidate; break }
    if (path.dirname(dir) === dir) break
  }
}

// EYESTRUCT_TREE: the canon-tree leg's host-decision knob, same discipline
// as EYESTRUCT_BIN - env outranks the derived default. The canon leg
// audits a canon-carrying tree (a repo with the labs/.eyes convention):
// the derived default walks OUT for the nearest one - gistory's tree is
// the family's record (labs/.eyes beside crashledger.json). This is where
// the eyestruct-shapes pack audits: resolve a repo root or hand the pack
// null and let it docket BOUNDED (never fabricate a verdict with no target).
const eyestructTreeRoot = process.env.EYESTRUCT_TREE
  ? (fs.existsSync(path.resolve(process.env.EYESTRUCT_TREE)) ? path.resolve(process.env.EYESTRUCT_TREE) : null)
  : (function walkOut() {
      for (let dir = ROOT; ; dir = path.dirname(dir)) {
        if (fs.existsSync(path.join(dir, 'labs', '.eyes', 'manifest.yml'))) return dir
        if (path.dirname(dir) === dir) return null
      }
    })()

function armTreeFs() {
  const safe = (rel) => {
    if (eyestructTreeRoot == null) return null
    if (typeof rel !== 'string' || rel.startsWith('/') || rel.split(/[\\/]/).includes('..')) return null
    return rel
  }
  return {
    root: eyestructTreeRoot,
    exists: (rel) => { const r = safe(rel); return r != null && fs.existsSync(path.join(eyestructTreeRoot, r)) },
    read: (rel) => {
      const r = safe(rel)
      try { return r == null ? null : fs.readFileSync(path.join(eyestructTreeRoot, r), 'utf8') } catch { return null }
    },
    readBuf: (rel) => {
      const r = safe(rel)
      try { return r == null ? null : fs.readFileSync(path.join(eyestructTreeRoot, r)) } catch { return null }
    },
    readdir: (rel) => {
      const r = safe(rel)
      try { return r == null ? [] : fs.readdirSync(path.join(eyestructTreeRoot, r)) } catch { return [] }
    },
  }
}

// FREESTRUCT_SITE: the freestruct-shapes leg's target. The docs site is a
// Jekyll bake that freestruct post-renders into docs/_site, so the derived
// default is that dir under ROOT; env overrides it. Absent -> the pack
// dockets BOUNDED (never a fabricated verdict with no target).
const freestructSiteRoot = process.env.FREESTRUCT_SITE
  ? (fs.existsSync(path.resolve(process.env.FREESTRUCT_SITE)) ? path.resolve(process.env.FREESTRUCT_SITE) : null)
  : (fs.existsSync(path.join(ROOT, 'docs', '_site')) ? path.join(ROOT, 'docs', '_site') : null)

function armFreestructTree() {
  const safe = (rel) => {
    if (freestructSiteRoot == null) return null
    if (typeof rel !== 'string' || rel.startsWith('/') || rel.split(/[\\/]/).includes('..')) return null
    return rel
  }
  return {
    root: freestructSiteRoot,
    exists: (rel) => { const r = safe(rel); return r != null && fs.existsSync(path.join(freestructSiteRoot, r)) },
    text: (rel) => {
      const r = safe(rel)
      try { return r == null ? null : fs.readFileSync(path.join(freestructSiteRoot, r), 'utf8') } catch { return null }
    },
    readdir: (rel) => {
      const r = safe(rel)
      try { return r == null ? [] : fs.readdirSync(path.join(freestructSiteRoot, r)) } catch { return [] }
    },
  }
}

// JEKYLL_SITE / WP_SITE: the ecosystem-shape legs' targets. Each defaults to
// a conventional build dir under ROOT; env overrides it. Absent -> the pack
// dockets BOUNDED (never a fabricated verdict with no target).
function makeSiteArm(root) {
  const safe = (rel) => {
    if (root == null) return null
    if (typeof rel !== 'string' || rel.startsWith('/') || rel.split(/[\\/]/).includes('..')) return null
    return rel
  }
  return {
    root,
    exists: (rel) => { const r = safe(rel); return r != null && fs.existsSync(path.join(root, r)) },
    text: (rel) => {
      const r = safe(rel)
      try { return r == null ? null : fs.readFileSync(path.join(root, r), 'utf8') } catch { return null }
    },
    readdir: (rel) => {
      const r = safe(rel)
      try { return r == null ? [] : fs.readdirSync(path.join(root, r)) } catch { return [] }
    },
  }
}

function resolveSiteRoot(envName, ...candidates) {
  if (process.env[envName]) {
    const p = path.resolve(process.env[envName])
    return fs.existsSync(p) ? p : null
  }
  for (const c of candidates) {
    const p = path.join(ROOT, c)
    if (fs.existsSync(p)) return p
  }
  return null
}

const jekyllSiteRoot = resolveSiteRoot('JEKYLL_SITE', 'docs/_site', '_site')
const wpSiteRoot = resolveSiteRoot('WP_SITE', 'wp/_site', 'public_html', 'wp-content/uploads/_site')
// The WordPress static-EXPORT leg (WP2Static / Simply Static class). Distinct
// from WP_SITE (a live-install bake): wp-static audits what the export did to
// the theme head before it is web-facing, so its default targets a nested
// export dir, never the repo's own root.
const wpStaticSiteRoot = resolveSiteRoot('WP_STATIC_SITE', 'wp-static/_site', 'wp-static/dist')

// The five ecosystem-shape legs (astro/shopify/gatsby/hugo/eleventy). Each
// defaults to a NESTED conventional build dir under ROOT (never the repo's
// own root dist/ or public/, which would make a shape pack audit the wrong
// tree); env overrides it. Absent -> the pack dockets BOUNDED (never a
// fabricated verdict with no target).
const astroSiteRoot = resolveSiteRoot('ASTRO_SITE', 'astro/dist', 'astro/_site')
const shopifySiteRoot = resolveSiteRoot('SHOPIFY_SITE', 'shopify/_site', 'shopify/dist')
const gatsbySiteRoot = resolveSiteRoot('GATSBY_SITE', 'gatsby/public')
const hugoSiteRoot = resolveSiteRoot('HUGO_SITE', 'hugo/public', 'hugo/_site')
const eleventySiteRoot = resolveSiteRoot('ELEVENTY_SITE', 'eleventy/_site')

// The Vite SPA leg (poststruct#97). A `vite build` dist has no route tree and
// no prerender, so it is a shape the prerender packs cannot judge. Defaults to
// a NESTED conventional dir for the same reason the five above do: auditing
// the repo's own root dist/ would grade the wrong tree.
const viteSiteRoot = resolveSiteRoot('VITE_SITE', 'vite/dist', 'vite-spa/dist')

function twinBuf(rel) {
  for (const twin of localTwinRels.get(rel) || []) {
    try {
      return fs.readFileSync(path.resolve(ROOT, '..', twin))
    } catch { /* try the next twin candidate */ }
  }
  return null
}

function armModuleCtx() {
  return {
    distDir,
    // Interop: the EYES leg's raster gate is the renderer of record for SVG.
    raster(rel) {
      const abs = path.join(distDir, rel)
      if (!eyestructBin) {
        return { code: 2, out: `MISSING_RENDER: eyestruct not resolved (the devDependency pin eyestruct@1.0.0 is not installed) - set EYESTRUCT_BIN to override` }
      }
      try {
        return { code: 0, out: execFileSync(process.execPath, [eyestructBin, 'raster', abs], { cwd: ROOT, encoding: 'utf8' }) }
      } catch (err) {
        return { code: err.status == null ? 2 : err.status, out: (err.stdout || '') + (err.stderr || '') }
      }
    },
    readdir(rel) {
      try { return fs.readdirSync(path.join(distDir, rel)) } catch { return [] }
    },
    exists(rel) {
      return fs.existsSync(path.join(distDir, rel))
    },
    readBuf(rel) {
      try { return fs.readFileSync(path.join(distDir, rel)) } catch { return null }
    },
    text(rel) {
      try { return fs.readFileSync(path.join(distDir, rel), 'utf8') } catch { return null }
    },
    // Remote og:image refs verify deterministically through a LOCAL twin of
    // the same file (production URLs point at this repo's own card). No
    // twin -> the pack's own docketed BOUNDED, never a fake pass.
    twinLookup(ref) {
      for (const twin of localTwinRels.get(ref) || []) {
        try {
          return { buf: fs.readFileSync(path.resolve(ROOT, '..', twin)), label: twin }
        } catch { /* next twin candidate */ }
      }
      return null
    },
    // The canon-tree leg: eyestruct-shapes audits a checked-out lab tree.
    eyestructTree: armTreeFs(),
    // The docs-bake leg: freestruct-shapes audits a freestruct post-rendered
    // output tree (docs/_site by default).
    freestructTree: armFreestructTree(),
    // The ecosystem-shape legs. jekyll-shapes audits a Jekyll bake; the repo's
    // own docs/_site is one (Jekyll output, then freestruct post-rendered), so
    // the derived default is honest rather than a stand-in.
    jekyllTree: makeSiteArm(jekyllSiteRoot),
    wpTree: makeSiteArm(wpSiteRoot),
    // The WordPress static-EXPORT leg: wp-static audits what an export
    // (WP2Static / Simply Static class) did to the theme head.
    wpStaticTree: makeSiteArm(wpStaticSiteRoot),
    // The five ecosystem-shape legs. Each arms a site-tree fsapi under the
    // pack's contract key; a null root makes the pack docket BOUNDED.
    astroTree: makeSiteArm(astroSiteRoot),
    shopifyTree: makeSiteArm(shopifySiteRoot),
    gatsbyTree: makeSiteArm(gatsbySiteRoot),
    hugoTree: makeSiteArm(hugoSiteRoot),
    eleventyTree: makeSiteArm(eleventySiteRoot),
    // The Vite SPA leg: one shell, hashed assets, no prerender.
    viteTree: makeSiteArm(viteSiteRoot),
  }
}

function loadLedger() {
  try {
    return JSON.parse(fs.readFileSync(LEDGER, 'utf8'))
  } catch {
    return { schemaVersion: 1, rows: [] }
  }
}

function rowKey(row) {
  return `${row.pack}:${row.id}`
}

// Overridable packs root: packstruct's audit-conformance drives the loader
// with a scratch bundle root (SPEC section 7), so a positional non-flag argv
// replaces packs/public. Fixture mode (an audit bundle) has no committed
// ledger and no baked site - the exit contract is the whole claim there.
// Collect --pack specs and find the positional packs-dir arg in one pass, so
// a --pack VALUE is never mistaken for the positional root.
const packSpecs = []
let packsDirArg = null
{
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pack') { if (argv[i + 1]) packSpecs.push(argv[i + 1]); i++; continue }
    if (!argv[i].startsWith('-') && packsDirArg === null) packsDirArg = argv[i]
  }
}
const DEFAULT_PACKS = path.resolve(ROOT, 'packs', 'public')
let packsRoot = DEFAULT_PACKS
let fixtureMode = false
if (packsDirArg) {
  const resolved = path.resolve(packsDirArg)
  const defaultResolved = path.resolve(DEFAULT_PACKS)
  packsRoot = resolved === defaultResolved || fs.existsSync(path.join(resolved, 'public')) ? path.join(resolved, 'public') : resolved
  fixtureMode = resolved !== defaultResolved && path.basename(resolved) !== 'public'
}

// Explicit pack specs (SPEC section 4: explicit loads only): repeated --pack
// flags and the config's `packs:` arm both resolve through the shared loader,
// so a local path OR an npm name ('@poststruct/wp-seo-shapes') arms a pack
// with no auto-download. Env knob POSTSTRUCT_PACKS (comma/space separated)
// lets a host arm packs without editing argv.
if (process.env.POSTSTRUCT_PACKS) {
  for (const s of process.env.POSTSTRUCT_PACKS.split(/[,\s]+/).filter(Boolean)) packSpecs.push(s)
}
// The config's packs: arm. Read once, never downloaded.
try {
  const cfgPath = path.join(ROOT, 'poststruct.config.json')
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
    if (Array.isArray(cfg.packs)) for (const s of cfg.packs) packSpecs.push(s)
  }
} catch { /* a malformed config is the audit path's to refuse, not the runner's */ }

if (!fixtureMode && !distDir) {
  console.error(`${PKG}: no baked site found ( tried: ${candidates.map((c) => c || '(null)').join(', ')} ) - bake first; the pack cannot audit what was never built`)
  process.exit(2)
}

function fail(message) {
  console.error(`${PKG}: ${message}`)
  process.exit(2)
}

async function discoverPacks(packsDir) {
  let dirs
  try {
    dirs = discoverPackDirs(packsDir)
  } catch (err) {
    fail(`${packsDir} is not a readable pack tree: ${err.message}`)
  }
  const loaded = []
  const seen = new Map()
  const seenDirs = new Set()
  const add = async (dir, source) => {
    // The same dir given twice (a packs root that contains the pack AND a spec
    // naming it) is one pack; a shared NAME at different dirs still refuses.
    const real = realDir(dir)
    if (seenDirs.has(real)) return
    let pack
    try {
      pack = await loadPackDir(dir, source)
    } catch (err) {
      fail(err.message)
    }
    seenDirs.add(real)
    if (seen.has(pack.name)) fail(`pack name "${pack.name}" collides: ${seen.get(pack.name)} and ${pack.source}`)
    seen.set(pack.name, pack.source)
    // A pack declares ONE profile (packstruct SPEC v1, section 3). This
    // campaign lane runs the `run(ctx)` verdict profile; a check-profile pack
    // (`{ checks: [...] }`) belongs to the AUDIT lane (runAudit arms and runs
    // its checks), so this runner loads it for the discovery census but never
    // demands run(ctx) of it - a conforming check-profile pack must be
    // shippable in packs/public/ without tripping this lane.
    const isCheckProfile = Array.isArray(pack.module?.checks)
    if (!isCheckProfile && !fixtureMode && (!pack.module || typeof pack.module.run !== 'function')) {
      fail(`pack ${pack.name}: entry "${pack.spec.entry}" does not export run(ctx) - an armed pack must be runnable`)
    }
    loaded.push(pack)
  }
  for (const dir of dirs) await add(dir, null)
  // Explicit specs (local paths or npm names) arm ADDITIONAL packs. They load
  // through the same validator, so a packstruct@1 violation refuses here too.
  for (const spec of packSpecs) {
    let resolved
    try {
      resolved = resolvePackSpec(spec, ROOT)
    } catch (err) {
      fail(err.message)
    }
    await add(resolved.dir, resolved.source)
  }
  if (!loaded.length) fail('no packs found - an unarmed leg must not read as clean')
  return loaded
}

const packs = await discoverPacks(packsRoot)
const ctx = fixtureMode ? null : armModuleCtx()
const allRows = []
let allOk = true
for (const pack of packs) {
  // Fixture-mode entries may be inert (no run) - zero rows from a loaded
  // module is a clean audit, never a crash.
  if (typeof pack.module.run !== 'function') continue
  let result
  try {
    result = pack.module.run(ctx)
  } catch (err) {
    // A REFUSED-shape throw (missing contract key) is a config error, not
    // a crash: name the pack and exit the setup contract (2). A bare stack
    // would mute which pack mis-armed.
    fail(`pack ${pack.name}: run refused - ${err.message}`)
  }
  allRows.push(...(result.rows || []))
  if (!result.ok) allOk = false
}

let problems = []
const exploited = allRows.filter((r) => r.verdict === 'EXPLOITED')
if (exploited.length) {
  console.log('EXPLOITED case(s) found - the pack failed:')
  for (const row of exploited) {
    console.log(`  ${row.pack ? row.pack + ':' : ''}${row.id} - ${row.detail}`)
  }
} else if (!adopt && !fixtureMode) {
  const ledger = loadLedger()
  const pinned = new Map(ledger.rows.map((r) => [rowKey(r), r]))
  for (const row of allRows) {
    const prev = pinned.get(rowKey(row))
    if (!prev) problems.push(`NEW ${rowKey(row)} -> ${row.verdict} (adopt with: npm run packs -- --adopt)`)
    else if (prev.verdict !== row.verdict) problems.push(`VERDICT DRIFT ${rowKey(row)}: ${prev.verdict} -> ${row.verdict}`)
  }
}

for (const row of allRows) {
  console.log(`  ${String(row.verdict).padEnd(11)} ${row.pack ? row.pack + ':' : ''}${row.id}${row.detail ? ' | ' + row.detail : ''}`)
}
// A ledger problem that is not a drift/EXPLOITED row still gates the exit
// (it is a NEW row the baseline never carried), so name it before exiting -
// otherwise a red run with no visible reason looks like a crash.
if (problems.length) {
  console.log('pack ledger problems (the baseline and this run disagree):')
  for (const p of problems) console.log(`  ${p}`)
}
if (adopt && !fixtureMode) {
  const rows = allRows.map((r) => ({ pack: r.pack, id: r.id, verdict: r.verdict }))
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true })
  fs.writeFileSync(LEDGER, JSON.stringify({ schemaVersion: 1, rows }, null, 2) + '\n')
  console.log('pack ledger re-baselined (explicit adopt)')
}
process.exit(exploited.length || problems.length ? 1 : 0)
