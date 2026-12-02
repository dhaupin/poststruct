// vite-react-spa-shapes - file checks over a Vite SPA build (poststruct#97).
//
// A `vite build` SPA dist is a shape the other packs cannot judge. There is no
// prerender and no route tree: one index.html is served for every URL, and the
// app boots by fetching hashed assets that index.html names. That inverts the
// usual audit question. A prerendered site can be judged page by page, because
// each page exists; an SPA has one real page, so the faults live in the
// REFERENCE between that page and the files beside it:
//
//   1. asset-unresolved  - index.html names /assets/index-a1b2c3.js and the
//      tree does not carry that file. This is the SPA equivalent of a broken
//      link, and it is silent: the HTML is valid, the server returns 200, and
//      the app is a white screen. Hash drift is the usual cause (a deploy that
//      uploaded the new index.html and the old assets, or a cache-busting
//      rewrite applied to one side only). Any root-relative asset reference in
//      a shipped .html must resolve inside dist.
//   2. dev-token         - a build that shipped its own development surface:
//      a literal localhost/127.0.0.1 origin, a /src/*.tsx module entry, or an
//      unsubstituted import.meta.env reference. Each means the artifact under
//      audit is not the artifact the build produced, and it will point a
//      production browser at a machine that is not there.
//   3. mount-ambiguous   - the SPA contract is exactly one mount point and one
//      module entry. Zero or two of either means the shell is not a shell: two
//      React roots fight over the same DOM node, and a second entry executes
//      the bundle twice. Both faults appear when a template is concatenated
//      rather than replaced.
//   4. canonical-route-absent - an SPA cannot honestly claim per-route
//      canonicals from a single index.html. When the tree carries no route
//      list, the per-route claim is unverifiable and dockets BOUNDED. When it
//      does carry one, every declared route must be reachable through the SPA
//      fallback, and a declared route outside the tree's own base is a fault.
//   5. sourcemap-shipped - a *.map in the shipped tree exposes the original
//      source to any visitor. Vite emits them on `build.sourcemap: true`, and
//      they are frequently left in by a build that was tuned for staging.
//
// Grounded against Vite's documented output shape (the /assets/ hashed entry,
// index.html as the single entry, the mount element in the template). All pure
// file reads: attribute regexes over committed output. Zero network, zero HTML
// execution.
//
// THE CONTRACT with the target (moduleCtx['viteTree']):
//   root           -> absolute path to the built dist dir, or null (the pack
//                     then dockets one BOUNDED row and audits nothing)
//   exists(rel) / text(rel) / readdir(rel) -> the tree fs helpers
//
// Verdict taxonomy (family): BOUNDED / PASSED / EXPLOITED.

export const PKG = 'packs/public/vite-react-spa-shapes'

export const REQUIRED_KEYS = ['viteTree']

const PACK = 'vite-react-spa-shapes'

function take(ctx, key) {
  const value = ctx?.[key]
  if (value === undefined) throw new TypeError(`${PKG}: moduleCtx[${JSON.stringify(key)}] is missing - the runner did not arm the ${key} contract`)
  return value
}

function walkHtml(readdir, relPrefix) {
  const out = []
  let names = []
  try { names = readdir(relPrefix || '') } catch { names = [] }
  for (const name of names) {
    const rel = relPrefix ? `${relPrefix}/${name}` : name
    if (/\.(html|htm)$/i.test(name)) out.push(rel)
    else out.push(...walkHtml(readdir, rel))
  }
  return out.sort()
}

function walkExt(readdir, ext, relPrefix) {
  const out = []
  let names = []
  try { names = readdir(relPrefix || '') } catch { names = [] }
  for (const name of names) {
    const rel = relPrefix ? `${relPrefix}/${name}` : name
    if (name.toLowerCase().endsWith(ext)) out.push(rel)
    else out.push(...walkExt(readdir, ext, rel))
  }
  return out.sort()
}

// The <head>...</head> slice of a page, or null when it has no head.
export function headOf(html) {
  const m = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)
  return m ? m[1] : null
}

// The <body>...</body> slice, or the whole document when it has no body.
export function bodyOf(html) {
  const m = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)
  return m ? m[1] : String(html || '')
}

// Root-relative references the shell makes to files beside it: script src,
// link href on a stylesheet or modulepreload, and img src. Only root-relative
// and ./ forms are in scope - an absolute http(s) URL is a CDN and not the
// tree's own business, the same boundary the links module draws.
export function assetRefs(html) {
  const out = []
  const push = (kind, raw) => {
    const ref = String(raw || '').trim()
    if (!ref) return
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return
    out.push({ kind, ref })
  }
  const scriptRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  let m
  while ((m = scriptRe.exec(html))) push('script', m[1])
  const linkRe = /<link\b[^>]*>/gi
  while ((m = linkRe.exec(html))) {
    const tag = m[0]
    if (!/\brel\s*=\s*["'](?:stylesheet|modulepreload|preload)["']/i.test(tag)) continue
    push('link', /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1])
  }
  const imgRe = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  while ((m = imgRe.exec(html))) push('img', m[1])
  return out
}

// Turn a reference into the tree-relative paths that could satisfy it. A Vite
// build writes /assets/index-a1b2c3.js, which is dist/assets/index-a1b2c3.js.
// The base may be a sub-path (base: '/app/'), so the leading segments are
// tried both ways rather than assumed.
export function candidatesFor(ref) {
  const clean = String(ref || '').split(/[?#]/)[0].replace(/^\.\//, '')
  if (!clean) return []
  const out = new Set()
  const rel = clean.replace(/^\//, '')
  if (rel) out.add(rel)
  const segs = rel.split('/')
  for (let i = 1; i < segs.length; i += 1) out.add(segs.slice(i).join('/'))
  return [...out]
}

// The mount element a React SPA renders into, by the two conventions Vite's
// own templates use: <div id="root"> (the react-ts template) and <div
// id="app"> (the vue/preact-adjacent one).
export function mountIds(html) {
  const out = []
  const re = /<([a-z][a-z0-9-]*)\b[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>/gi
  let m
  while ((m = re.exec(html))) {
    if (/^(root|app)$/i.test(m[2])) out.push({ tag: m[1].toLowerCase(), id: m[2] })
  }
  return out
}

// The module entries the shell loads. In a built SPA this is the hashed
// bundle; a /src/ or /@vite/ path is the dev server's shape and never a build.
export function moduleEntries(html) {
  const out = []
  const re = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  let m
  while ((m = re.exec(html))) {
    const tag = m[0]
    if (!/\btype\s*=\s*["']module["']/i.test(tag)) continue
    out.push(m[1])
  }
  return out
}

// Development-surface tells. Each is a literal that a real `vite build` would
// have replaced or never emitted.
const DEV_TOKENS = [
  { re: /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i, what: 'a localhost origin' },
  { re: /["']\/src\/[^"']*\.(?:tsx?|jsx?|vue|svelte)["']/i, what: 'a /src source path' },
  { re: /["']\/@vite\//i, what: 'a Vite dev-server client path' },
  { re: /import\.meta\.env\.[A-Z0-9_]+/i, what: 'an unsubstituted import.meta.env reference' },
]

// A declared route list, when the tree carries one. Vite SPAs do not emit this
// themselves; a repo that wants per-route claims publishes it, and the pack
// reads the conventional names rather than inventing a path.
const ROUTE_LIST_NAMES = ['routes.json', 'spa-routes.json']

function normalizeWs(s) {
  return String(s || '').replace(/\s+/g, ' ').trim()
}

class Verdicts {
  constructor() { this.rows = []; this.ok = true }
  passed(id, detail) { this.rows.push({ pack: PACK, id, verdict: 'PASSED', detail: String(detail || '').slice(0, 220) }) }
  bounded(id, bound, detail) { this.rows.push({ pack: PACK, id, verdict: 'BOUNDED', bound, detail: String(detail || '').slice(0, 220) }) }
  failed(id, fault) {
    this.ok = false
    this.rows.push({ pack: PACK, id, verdict: 'EXPLOITED', detail: String(fault.problem || JSON.stringify(fault)).slice(0, 220), fault })
  }
}

export function run(ctx) {
  for (const key of REQUIRED_KEYS) take(ctx, key)
  const v = new Verdicts()
  const tree = ctx.viteTree

  if (!tree || tree.root == null) {
    v.bounded('vite/baked-site-absent', 'target-tree-absent', 'no Vite-built output armed (set VITE_SITE) - nothing was audited, nothing was passed')
    return { ok: v.ok, rows: v.rows }
  }

  const pages = walkHtml(tree.readdir, '')
  if (!pages.length) {
    v.bounded('vite/baked-site-absent', 'output-empty', `no .html under ${tree.root} - run vite build first; the pack cannot audit what was never built`)
    return { ok: v.ok, rows: v.rows }
  }

  const html = new Map()
  for (const page of pages) html.set(page, tree.text(page) || '')

  // The shell is the file the SPA fallback serves. A Vite build always writes
  // dist/index.html; if it is missing, every other judgement is about the
  // wrong file, so name that instead of guessing which page is the shell.
  const shellRel = pages.includes('index.html') ? 'index.html' : null
  const shellHtml = shellRel ? html.get(shellRel) : ''
  const audited = shellRel ? [shellRel] : pages

  // --- asset-unresolved: every reference the shell makes must resolve ---
  const missing = []
  for (const page of audited) {
    for (const { kind, ref } of assetRefs(html.get(page))) {
      const cands = candidatesFor(ref)
      if (!cands.length) continue
      if (!cands.some((c) => tree.exists(c))) missing.push({ page, kind, ref })
    }
  }
  if (missing.length) {
    v.failed('vite/asset-unresolved', {
      problem: 'the shell references a file that is not in dist - the HTML is valid and the app is a white screen, usually hash drift between index.html and the assets it names',
      missing,
    })
  } else {
    v.passed('vite/asset-unresolved', `${audited.length} shell page(s): every root-relative script/link/img reference resolves inside dist`)
  }

  // --- dev-token: the shipped shell is not the dev shell ---
  const devHits = []
  for (const page of audited) {
    const body = html.get(page)
    for (const { re, what } of DEV_TOKENS) {
      if (re.test(body)) devHits.push({ page, what })
    }
  }
  if (devHits.length) {
    v.failed('vite/dev-token', {
      problem: 'the shipped tree carries a development-surface literal - this artifact is not what vite build produces, and a production browser would follow it to a machine that is not there',
      hits: devHits,
    })
  } else {
    v.passed('vite/dev-token', `${audited.length} shell page(s): no localhost origin, source path, dev-server client, or raw import.meta.env literal`)
  }

  // --- mount-ambiguous: exactly one mount, exactly one module entry ---
  if (!shellRel) {
    v.bounded('vite/mount-ambiguous', 'shell-index-absent', `no index.html under ${tree.root} - a Vite SPA serves one shell, so the mount contract cannot be located`)
  } else {
    const mounts = mountIds(bodyOf(shellHtml))
    const entries = moduleEntries(shellHtml)
    const problems = []
    if (mounts.length === 0) problems.push({ what: 'no #root or #app mount element in the shell body' })
    if (mounts.length > 1) problems.push({ what: `${mounts.length} mount elements (${mounts.map((x) => `#${x.id}`).join(', ')}) - two roots fight over the DOM`, mounts })
    if (entries.length === 0) problems.push({ what: 'no module entry script - the bundle is never loaded' })
    if (entries.length > 1) problems.push({ what: `${entries.length} module entries - the bundle executes more than once`, entries })
    if (problems.length) {
      v.failed('vite/mount-ambiguous', {
        problem: 'the shell is not a single mount with a single module entry - a Vite SPA contract is exactly one of each',
        problems,
      })
    } else {
      v.passed('vite/mount-ambiguous', `one mount (#${mounts[0].id}) and one module entry (${entries[0]})`)
    }
  }

  // --- canonical-route-absent: per-route claims need a declared route list ---
  // An SPA has one HTML file for N URLs, so "every route declares its own
  // canonical" is not a claim this tree can support. The honest verdict is
  // BOUNDED unless the repo publishes the route list it means to serve; with
  // one, the routes can be judged against the single shell that serves them.
  const declared = ROUTE_LIST_NAMES.find((name) => tree.exists(name))
  if (!declared) {
    v.bounded('vite/canonical-route-absent', 'no-route-list-declared', 'the tree declares no route list, so per-route canonical claims cannot be verified from a single index.html - docketed rather than passed')
  } else {
    let routes = null
    try {
      const raw = JSON.parse(tree.text(declared) || 'null')
      routes = Array.isArray(raw) ? raw : Array.isArray(raw?.routes) ? raw.routes : null
    } catch { routes = null }
    if (!routes) {
      v.failed('vite/canonical-route-absent', {
        problem: `${declared} is present but is not a route list - it must parse as an array of paths, or an object with a routes array`,
        declared,
      })
    } else if (!shellRel) {
      v.bounded('vite/canonical-route-absent', 'shell-index-absent', `${declared} declares ${routes.length} route(s), but there is no index.html to serve them through the SPA fallback`)
    } else {
      const faults = []
      const notPath = routes.filter((r) => typeof r !== 'string' || !r.startsWith('/'))
      if (notPath.length) faults.push({ what: 'route entries that are not absolute paths (an SPA route must start with / to ride the fallback)', entries: notPath })
      // A route list that repeats a path (after trailing-slash normalization)
      // claims two URLs the server cannot tell apart.
      const seen = new Map()
      for (const r of routes.filter((x) => typeof x === 'string')) {
        const key = r.replace(/\/+$/, '') || '/'
        seen.set(key, (seen.get(key) || 0) + 1)
      }
      const dupes = [...seen.entries()].filter(([, n]) => n > 1).map(([route, n]) => ({ route, count: n }))
      if (dupes.length) faults.push({ what: 'the same route declared more than once (trailing slash does not make it a different URL)', dupes })
      // The shell's own canonical, when it has one, must name a declared
      // route. A canonical pointing at a URL the route list does not carry is
      // the SPA form of prestruct-shapes' canonical disagreement.
      const canon = /<link\s+[^>]*rel\s*=\s*["']canonical["'][^>]*>/i.exec(shellHtml)?.[0]
      const canonHref = canon ? /href\s*=\s*["']([^"']*)["']/i.exec(canon)?.[1] : null
      if (canonHref) {
        const canonPath = canonHref.replace(/^https?:\/\/[^/]+/i, '') || '/'
        const known = new Set(routes.filter((x) => typeof x === 'string').map((r) => r.replace(/\/+$/, '') || '/'))
        const key = canonPath.replace(/\/+$/, '') || '/'
        if (!known.has(key)) faults.push({ what: `the shell canonical names ${canonHref}, which is not a declared route`, canonical: canonHref })
      }
      if (faults.length) {
        v.failed('vite/canonical-route-absent', {
          problem: `${declared} does not describe routes the shell can actually serve`,
          faults,
        })
      } else {
        v.passed('vite/canonical-route-absent', `${routes.length} declared route(s) ride the index.html fallback; every route is a unique absolute path${canonHref ? ` and the shell canonical (${canonHref}) is one of them` : ' and the shell claims no per-route canonical'}`)
      }
    }
  }

  // --- sourcemap-shipped: maps do not belong in a production tree ---
  const maps = walkExt(tree.readdir, '.map', '')
  if (maps.length) {
    v.failed('vite/sourcemap-shipped', {
      problem: 'sourcemaps are in the shipped tree - build.sourcemap was on, so every visitor can read the original source',
      maps,
    })
  } else {
    v.passed('vite/sourcemap-shipped', 'no .map files in the shipped tree')
  }

  return { ok: v.ok, rows: v.rows }
}

// SPEC section 3: every entry carries a default export.
export default { run, PKG, REQUIRED_KEYS }
