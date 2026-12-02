#!/usr/bin/env node
// test/vite-react-spa-shapes-run.mjs - the vite-react-spa-shapes negative test
// is permanent (poststruct#97): the good build must be clean (zero EXPLOITED)
// and each bad build must produce EXACTLY the expected EXPLOITED check id, with
// no cross-check bleed. Fixtures are SCAFFOLDED, not committed: the battery
// builds the good dist in a temp dir and derives each bad one with a single
// honest mutation, so the pack's refusal surface has a permanent negative test
// with zero fixture bytes to transport.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import pack from '../packs/public/vite-react-spa-shapes/index.mjs'

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-spa-shapes-'))
const SHAPES = path.join(BASE, 'fixtures')

function treeFs(root) {
  const safe = (rel) => (typeof rel === 'string' && !rel.startsWith('/') && !rel.split(/[\\/]/).includes('..') ? rel : null)
  return {
    root,
    exists: (rel) => { const r = safe(rel); return r != null && fs.existsSync(path.join(root, r)) },
    text: (rel) => { const r = safe(rel); try { return r == null ? null : fs.readFileSync(path.join(root, r), 'utf8') } catch { return null } },
    readdir: (rel) => { const r = safe(rel); try { return r == null ? [] : fs.readdirSync(path.join(root, r)) } catch { return [] } },
  }
}

// The shell a real `vite build` emits for the react-ts template: one mount,
// one hashed module entry, one hashed stylesheet, and no dev surface.
const ENTRY = '/assets/index-a1b2c3d4.js'
const STYLE = '/assets/index-e5f6g7h8.css'

function shell({ canonical = null, extraBody = '', entry = ENTRY, style = STYLE } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Acme dashboard</title>
  ${canonical ? `<link rel="canonical" href="${canonical}" />` : ''}
  <script type="module" crossorigin src="${entry}"></script>
  <link rel="stylesheet" crossorigin href="${style}">
</head>
<body>
  <div id="root"></div>
  ${extraBody}
</body>
</html>
`
}

function writeFile(root, rel, body) {
  const full = path.join(root, rel)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, body)
}

function scaffoldGoodDist(root) {
  writeFile(root, 'index.html', shell())
  writeFile(root, 'assets/index-a1b2c3d4.js', 'console.log("app")')
  writeFile(root, 'assets/index-e5f6g7h8.css', 'body{margin:0}')
  writeFile(root, 'favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
  return root
}

const GOOD = scaffoldGoodDist(path.join(SHAPES, 'good-dist'))
function derive(name, mutate) {
  const dir = path.join(SHAPES, name)
  scaffoldGoodDist(dir)
  mutate(dir)
  return dir
}

const fails = []
const assert = (cond, msg) => { if (!cond) fails.push(msg) }

function exploitedIds(out) {
  return out.rows.filter((r) => r.verdict === 'EXPLOITED').map((r) => r.id).sort()
}

// 1. the good build is clean.
{
  const out = pack.run({ viteTree: treeFs(GOOD) })
  assert(out.ok, `good dist must report ok, rows: ${JSON.stringify(out.rows)}`)
  assert(exploitedIds(out).length === 0, `good dist must be clean, got ${JSON.stringify(exploitedIds(out))}`)
  assert(out.rows.length === 5, `every check must docket a row, got ${out.rows.length}`)
}

// 2. a missing contract key refuses loudly, never improvises a verdict.
{
  let threw = false
  try { pack.run({}) } catch (e) { threw = /viteTree/.test(e.message) }
  assert(threw, 'a missing viteTree key must refuse loudly')
}

// 3. no target armed -> exactly one BOUNDED row, nothing audited.
{
  const out = pack.run({ viteTree: treeFs(null) })
  assert(out.rows.length === 1, `absent target must docket one row, got ${out.rows.length}`)
  assert(out.rows[0].verdict === 'BOUNDED' && out.rows[0].id === 'vite/baked-site-absent', `absent target must be vite/baked-site-absent BOUNDED, got ${JSON.stringify(out.rows[0])}`)
  assert(out.ok, 'an absent target is not a failure - it is honest absence')
}

// 4. an empty dist -> one BOUNDED row, never a fabricated pass.
{
  const dir = path.join(SHAPES, 'empty-dist')
  fs.mkdirSync(dir, { recursive: true })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(out.rows.length === 1 && out.rows[0].verdict === 'BOUNDED', `empty dist must docket one BOUNDED row, got ${JSON.stringify(out.rows)}`)
  assert(/output-empty/.test(out.rows[0].bound), 'empty dist must name the empty bound')
}

// 5. asset-unresolved: the shell names a hash the tree does not carry.
{
  const dir = derive('hash-drift', (d) => {
    writeFile(d, 'index.html', shell({ entry: '/assets/index-9z9z9z9z.js' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/asset-unresolved']),
    `hash drift must hit exactly vite/asset-unresolved, got ${JSON.stringify(exploitedIds(out))}`)
  assert(!out.ok, 'hash drift must fail the pack')
}

// 6. asset-unresolved also catches a missing stylesheet (the quieter half).
{
  const dir = derive('style-missing', (d) => {
    fs.rmSync(path.join(d, 'assets/index-e5f6g7h8.css'))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/asset-unresolved']),
    `a dropped stylesheet must hit exactly vite/asset-unresolved, got ${JSON.stringify(exploitedIds(out))}`)
}

// 7. asset-unresolved must NOT flag an external CDN reference.
{
  const dir = derive('cdn-ok', (d) => {
    writeFile(d, 'index.html', shell().replace('</head>', '  <link rel="stylesheet" href="https://fonts.example.com/x.css">\n</head>'))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(exploitedIds(out).length === 0, `an absolute CDN href is not the tree's business, got ${JSON.stringify(exploitedIds(out))}`)
}

// 8. dev-token: a localhost origin survived the build.
{
  const dir = derive('localhost-token', (d) => {
    writeFile(d, 'index.html', shell({ extraBody: '<script>window.API="http://localhost:8787"</script>' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/dev-token']),
    `a localhost origin must hit exactly vite/dev-token, got ${JSON.stringify(exploitedIds(out))}`)
}

// 9. dev-token: the dev-server's own source entry shipped.
{
  const dir = derive('src-entry', (d) => {
    writeFile(d, 'index.html', shell({ entry: '/src/main.tsx' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  const ids = exploitedIds(out)
  assert(ids.includes('vite/dev-token'), `a /src entry must hit vite/dev-token, got ${JSON.stringify(ids)}`)
  // and it must ALSO be unresolved: /src/main.tsx is not in the tree.
  assert(ids.includes('vite/asset-unresolved'), `a /src entry is also not a dist file, got ${JSON.stringify(ids)}`)
}

// 10. dev-token: an unsubstituted import.meta.env reference.
{
  const dir = derive('raw-env', (d) => {
    writeFile(d, 'assets/index-a1b2c3d4.js', 'const u = import.meta.env.VITE_API_URL')
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  // The pack reads the shell, not the bundle: a raw env in a hashed chunk is
  // beyond file-level reach, so this must stay clean rather than guess.
  assert(exploitedIds(out).length === 0, `a raw env inside a hashed chunk is not a shell fault, got ${JSON.stringify(exploitedIds(out))}`)
}

// 11. mount-ambiguous: no mount element.
{
  const dir = derive('no-mount', (d) => {
    writeFile(d, 'index.html', shell().replace('<div id="root"></div>', ''))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/mount-ambiguous']),
    `a missing mount must hit exactly vite/mount-ambiguous, got ${JSON.stringify(exploitedIds(out))}`)
}

// 12. mount-ambiguous: two mounts.
{
  const dir = derive('two-mounts', (d) => {
    writeFile(d, 'index.html', shell({ extraBody: '<div id="app"></div>' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/mount-ambiguous']),
    `two mounts must hit exactly vite/mount-ambiguous, got ${JSON.stringify(exploitedIds(out))}`)
}

// 13. mount-ambiguous: two module entries.
{
  const dir = derive('two-entries', (d) => {
    writeFile(d, 'assets/extra.js', 'console.log("second")')
    writeFile(d, 'index.html', shell({ extraBody: '<script type="module" src="/assets/extra.js"></script>' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/mount-ambiguous']),
    `two module entries must hit exactly vite/mount-ambiguous, got ${JSON.stringify(exploitedIds(out))}`)
}

// 14. canonical-route-absent: no route list is BOUNDED, not a pass.
{
  const out = pack.run({ viteTree: treeFs(GOOD) })
  const row = out.rows.find((r) => r.id === 'vite/canonical-route-absent')
  assert(row && row.verdict === 'BOUNDED', `no route list must docket BOUNDED, got ${JSON.stringify(row)}`)
  assert(/no-route-list-declared/.test(row.bound), 'the bound must name the missing declaration')
}

// 15. canonical-route-absent: a good route list passes.
{
  const dir = derive('routes-good', (d) => {
    writeFile(d, 'routes.json', JSON.stringify(['/', '/settings', '/reports']))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  const row = out.rows.find((r) => r.id === 'vite/canonical-route-absent')
  assert(row && row.verdict === 'PASSED', `a valid route list must pass, got ${JSON.stringify(row)}`)
  assert(exploitedIds(out).length === 0, `a valid route list must not fail the pack, got ${JSON.stringify(exploitedIds(out))}`)
}

// 16. canonical-route-absent: a relative route cannot ride the fallback.
{
  const dir = derive('routes-relative', (d) => {
    writeFile(d, 'routes.json', JSON.stringify(['/', 'settings']))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/canonical-route-absent']),
    `a relative route must hit exactly vite/canonical-route-absent, got ${JSON.stringify(exploitedIds(out))}`)
}

// 17. canonical-route-absent: a duplicate route claims two URLs for one page.
{
  const dir = derive('routes-dupe', (d) => {
    writeFile(d, 'routes.json', JSON.stringify(['/', '/settings', '/settings/']))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/canonical-route-absent']),
    `a trailing-slash duplicate must hit exactly vite/canonical-route-absent, got ${JSON.stringify(exploitedIds(out))}`)
}

// 18. canonical-route-absent: a shell canonical outside the declared routes.
{
  const dir = derive('canonical-offlist', (d) => {
    writeFile(d, 'routes.json', JSON.stringify(['/', '/settings']))
    writeFile(d, 'index.html', shell({ canonical: 'https://acme.example.com/nowhere' }))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/canonical-route-absent']),
    `a canonical outside the route list must hit exactly vite/canonical-route-absent, got ${JSON.stringify(exploitedIds(out))}`)
}

// 19. canonical-route-absent: a corrupt route list is a fault, not an absence.
{
  const dir = derive('routes-corrupt', (d) => {
    writeFile(d, 'routes.json', '{ not json')
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/canonical-route-absent']),
    `a corrupt route list must hit exactly vite/canonical-route-absent, got ${JSON.stringify(exploitedIds(out))}`)
}

// 20. sourcemap-shipped: a .map in the tree.
{
  const dir = derive('map-shipped', (d) => {
    writeFile(d, 'assets/index-a1b2c3d4.js.map', '{"version":3}')
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(JSON.stringify(exploitedIds(out)) === JSON.stringify(['vite/sourcemap-shipped']),
    `a shipped map must hit exactly vite/sourcemap-shipped, got ${JSON.stringify(exploitedIds(out))}`)
}

// 21. a nested sub-path base still resolves (base: '/app/').
{
  const dir = derive('subpath-base', (d) => {
    writeFile(d, 'index.html', shell({ entry: '/app/assets/index-a1b2c3d4.js', style: '/app/assets/index-e5f6g7h8.css' }))
    fs.mkdirSync(path.join(d, 'app/assets'), { recursive: true })
    fs.renameSync(path.join(d, 'assets/index-a1b2c3d4.js'), path.join(d, 'app/assets/index-a1b2c3d4.js'))
    fs.renameSync(path.join(d, 'assets/index-e5f6g7h8.css'), path.join(d, 'app/assets/index-e5f6g7h8.css'))
  })
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(exploitedIds(out).length === 0, `a sub-path base must still resolve, got ${JSON.stringify(exploitedIds(out))}`)
}

// 22. no shell index -> the mount and route claims docket BOUNDED, never pass.
{
  const dir = path.join(SHAPES, 'no-shell')
  writeFile(dir, 'about.html', '<html><head><title>About</title></head><body><p>no shell</p></body></html>')
  const out = pack.run({ viteTree: treeFs(dir) })
  assert(out.rows.some((r) => r.id === 'vite/mount-ambiguous' && r.verdict === 'BOUNDED'),
    `a tree without index.html must bound the mount claim, got ${JSON.stringify(out.rows)}`)
}

if (fails.length) {
  console.error('vite-react-spa-shapes: FAIL')
  for (const f of fails) console.error(`  - ${f}`)
  process.exit(1)
}
console.log('vite-react-spa-shapes: PASS (22 legs, good build clean, every fault hits exactly its id)')
fs.rmSync(BASE, { recursive: true, force: true })
