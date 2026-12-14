// src/config.mjs - poststruct.config.js / .json (PRD 4.4).
//
// Small on purpose. The config carries three things: the default dir, per-check
// level overrides, and walk scope. No config at all must still produce a
// sensible audit, so every field here is optional and the defaults are the
// behavior the CLI already had.
//
// Overrides are applied as a post-pass over the findings rather than threaded
// through each check. That keeps checks pure file readers (they always report
// what they see) and makes the mapping one place: 'off' drops a finding, 'warn'
// demotes a fail, 'fail' promotes a warn.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const LEVELS = ['fail', 'warn', 'off']

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const CANDIDATES = ['poststruct.config.js', 'poststruct.config.mjs', 'poststruct.config.json']

export async function loadConfig(cwd = process.cwd()) {
  for (const name of CANDIDATES) {
    const p = join(cwd, name)
    if (!existsSync(p)) continue
    let raw
    if (name.endsWith('.json')) {
      raw = JSON.parse(await (await import('node:fs/promises')).readFile(p, 'utf8'))
    } else {
      const mod = await import(pathToFileURL(p).href)
      raw = mod.default ?? mod
    }
    const cfg = normalize(raw, name)
    // textDirs are directories by contract. Verifying here (not at walk time)
    // lets the refusal name the config field the user actually wrote, instead
    // of surfacing a bare ENOTDIR carrying an absolute temp path later.
    for (const td of cfg.language.textDirs) {
      const abs = join(cwd, td)
      let ok = false
      try { ok = statSync(abs).isDirectory() } catch { ok = false }
      if (!ok) {
        throw new Error(`${name}: language.textDirs['${td}'] is not a directory (resolved to ${abs}) - name existing source directories relative to the config`)
      }
    }
    return cfg
  }
  return normalize({}, null)
}

function normalize(raw, source) {
  const checks = raw.checks || {}
  if (typeof checks !== 'object' || Array.isArray(checks)) {
    throw new Error(`${source}: checks must be an object of { "<id or prefix>": "fail" | "warn" | "off" }`)
  }
  for (const [pattern, level] of Object.entries(checks)) {
    if (!LEVELS.includes(level)) {
      throw new Error(`${source}: checks['${pattern}'] is '${level}' (want fail | warn | off)`)
    }
  }
  // Shape validation, not just the two fields that happened to bite first.
  // A config is user-written, so a wrong shape is a USAGE error and must say
  // so by name - the modules downstream would otherwise die on a raw
  // `TypeError`/`ENOTDIR` carrying a temp path, which reads as a tool bug
  // rather than a fixable config mistake.
  const lang = raw.language || {}
  if (typeof lang !== 'object' || Array.isArray(lang)) {
    throw new Error(`${source}: language must be an object`)
  }
  if (lang.textDirs !== undefined && (!Array.isArray(lang.textDirs) || lang.textDirs.some((d) => typeof d !== 'string' || !d))) {
    throw new Error(`${source}: language.textDirs must be an array of directory paths`)
  }
  // Each entry is a bare term (warn by default) or { term, level } - both are
  // documented, so both must pass. Validate the shape, not one spelling of it.
  if (lang.bannedTerms !== undefined) {
    const bad = !Array.isArray(lang.bannedTerms) || lang.bannedTerms.some((t) => {
      if (typeof t === 'string') return !t
      return !t || typeof t !== 'object' || typeof t.term !== 'string' || !t.term ||
        (t.level !== undefined && !LEVELS.includes(t.level))
    })
    if (bad) throw new Error(`${source}: language.bannedTerms must be an array of terms or { term, level } objects (level: ${LEVELS.join(' | ')})`)
  }
  // dashClasses maps a class name to its regex SOURCE (language.mjs iterates
  // Object.entries), so the shape is an object of string values, not an array.
  if (lang.dashClasses !== undefined && lang.dashClasses !== null) {
    const bad = typeof lang.dashClasses !== 'object' || Array.isArray(lang.dashClasses) ||
      Object.values(lang.dashClasses).some((src) => typeof src !== 'string')
    if (bad) throw new Error(`${source}: language.dashClasses must be an object of { "<class name>": "<regex source>" } (or null)`)
  }
  // A boolean, and only a boolean: `curlyQuotes: "true"` would read as truthy
  // and silently arm a rule the config author did not mean to arm.
  if (lang.curlyQuotes !== undefined && typeof lang.curlyQuotes !== 'boolean') {
    throw new Error(`${source}: language.curlyQuotes must be a boolean`)
  }
  if (raw.packs !== undefined && (!Array.isArray(raw.packs) || raw.packs.some((p) => typeof p !== 'string' || !p))) {
    throw new Error(`${source}: packs must be an array of local paths or npm names`)
  }
  const scope = raw.scope || {}
  if (typeof scope !== 'object' || Array.isArray(scope)) {
    throw new Error(`${source}: scope must be an object`)
  }
  // is404 is a PREDICATE over a page path, so it can only be declared in a
  // .js/.mjs config; a JSON config naming a string is a mistake worth naming.
  if (scope.is404 !== undefined && scope.is404 !== null && typeof scope.is404 !== 'function') {
    throw new Error(`${source}: scope.is404 must be a function of (page) - declare it in a .js/.mjs config, not JSON (got ${typeof scope.is404})`)
  }
  if (scope.skip !== undefined && (!Array.isArray(scope.skip) || scope.skip.some((g) => typeof g !== 'string' || !g))) {
    throw new Error(`${source}: scope.skip must be an array of glob strings`)
  }
  // The CI budget belongs to the tree, not to the caller: coreforge's shipped
  // leg and this audit must read one number, or a tree has to order its gates
  // around the one that refuses. A string would read as truthy and arm a
  // budget nobody declared, so the shape is checked here by name.
  if (raw.maxWarnings !== undefined && raw.maxWarnings !== null && !(Number.isInteger(raw.maxWarnings) && raw.maxWarnings >= 0)) {
    throw new Error(`${source}: maxWarnings must be a non-negative integer (got ${JSON.stringify(raw.maxWarnings)})`)
  }
  return {
    source,
    dir: raw.dir || null,
    checks,
    maxWarnings: raw.maxWarnings ?? null,
    // The language module's knobs: where source prose lives, which dash classes
    // are banned, and any per-org banned terms. All optional; core names none.
    language: {
      textDirs: lang.textDirs || [],
      dashClasses: lang.dashClasses || null,
      bannedTerms: lang.bannedTerms || [],
      curlyQuotes: lang.curlyQuotes === true,
    },
    // The frontmatter module's rules (per-file glob -> required keys + types).
    // Shape-validated here; the key/type vocabulary is validated in the module
    // so the type list lives in one place.
    frontmatter: { rules: raw.frontmatter?.rules || [], source },
    // The pack arm (packstruct SPEC v1, section 3: config-is-the-arm). Each
    // entry is a local path or an installed npm name; the loader resolves and
    // validates them, never downloads. Absent = no packs armed.
    packs: raw.packs || [],
    scope: { is404: scope.is404 ?? null, skip: scope.skip || [] },
  }
}

// A check pattern is an exact id or a prefix glob ('a11y/*'). The longest
// matching pattern wins, so 'head/*' can set a default and a specific id can
// override it without depending on object key order.
export function levelFor(id, checks) {
  let best = null
  let bestLen = -1
  for (const [pattern, level] of Object.entries(checks)) {
    const hit = pattern.endsWith('/*') ? id.startsWith(pattern.slice(0, -1)) : id === pattern
    if (hit && pattern.length > bestLen) { best = level; bestLen = pattern.length }
  }
  return best
}

export function applyOverrides(findings, checks) {
  const out = []
  for (const fd of findings) {
    const level = levelFor(fd.id, checks)
    if (level === 'off') continue
    out.push(level && level !== fd.level ? { ...fd, level } : fd)
  }
  return out
}

// Minimal glob for scope.skip: '**' spans separators, '*' does not.
export function matchesSkip(page, globs) {
  return globs.some((g) => matchesGlob(page, g))
}

// One glob matcher, shared by scope.skip and the frontmatter file rules.
// '**' spans separators and, when followed by '/', matches zero or more whole
// segments - so 'docs/**/*.md' matches both 'docs/a.md' and 'docs/x/a.md'.
// '*' does not cross a separator.
export function matchesGlob(page, glob) {
  const re = new RegExp('^' + globToRe(glob) + '$')
  return re.test(page)
}

function globToRe(glob) {
  let out = ''
  const parts = glob.split('/')
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i]
    const last = i === parts.length - 1
    if (seg === '**') {
      // '**/' -> zero or more whole segments; a trailing '**' -> anything.
      out += last ? '.*' : '(?:[^/]+/)*'
      continue
    }
    out += seg.split('*').map(escapeRe).join('[^/]*')
    if (!last) out += '/'
  }
  return out
}

// Walk a dir and return every file whose repo-relative path matches the glob.
// Used by the frontmatter module's per-rule file selection. Sorted for the
// determinism the family law requires.
export function walkFiles(root, glob) {
  const out = []
  const visit = (dir, prefix) => {
    let names
    try { names = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of names) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name
      if (e.isDirectory()) visit(join(dir, e.name), rel)
      else if (matchesGlob(rel, glob)) out.push(join(dir, e.name))
    }
  }
  visit(root, '')
  return out.sort()
}
