// src/core.mjs - the walk + extraction helpers. Attribute-ORDER tolerant:
// engines emit aligned multi-space attributes, and a naive single-space
// regex false-negatives on their own output (caught on the first audit).
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export class Findings {
  constructor() { this.fails = []; this.warns = [] }
  // `detail` is optional and additive: the language module attaches {count,
  // snippet} so CI can consume counts first and snippets second (issue#7 req 3).
  fail(page, id, message, detail) { this.fails.push({ level: 'fail', page, id, message, ...(detail || {}) }) }
  warn(page, id, message, detail) { this.warns.push({ level: 'warn', page, id, message, ...(detail || {}) }) }
  get counts() { return { fail: this.fails.length, warn: this.warns.length } }
  get hasFails() { return this.fails.length > 0 }
}

// A path that exists but is not a directory is a CALLER mistake (a config
// naming a file where a directory belongs), not a missing build. Naming it here
// keeps the raw `ENOTDIR: scandir '/tmp/...'` from reading as a tool bug.
function requireDir(dir, what) {
  if (!existsSync(dir)) throw new Error(what)
  let isDir = false
  try { isDir = statSync(dir).isDirectory() } catch { /* the existence check owns it */ }
  if (!isDir) throw new Error(`${dir} is not a directory (a file path was given where a directory belongs)`)
}

// Directory order is not guaranteed: ext4 returns hash order, not sorted. Both
// walks sort explicitly, and the sort is plain lexicographic on purpose -
// localeCompare varies with the host's ICU data, which would trade one
// machine-dependence for another. Without this, page order (and therefore
// finding order, and for i18n the verdict itself) would depend on the
// filesystem the build landed on. Same law as walkFiles in config.mjs.
//
// `readdir` is injected because the hazard is invisible on a filesystem that
// happens to sort: the test has to be able to hand in a shuffled order and see
// the walk normalize it, or the law is asserted but never exercised.
export function walkHtml(dir, readdir = readdirSync) {
  requireDir(dir, `No ${dir}/ directory - run the build first.`)
  let out = []
  for (const name of readdir(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out = out.concat(walkHtml(p, readdir))
    else if (name.endsWith('.html')) out.push(p)
  }
  return out.sort()
}

// The text-shaped input profile (issue#7): the language module grades source
// prose, not only baked HTML. Same walk shape as walkHtml, one extension set.
export const TEXT_EXTS = ['.md', '.markdown', '.yml', '.yaml', '.json', '.txt']
export function walkText(dir, exts = TEXT_EXTS, readdir = readdirSync) {
  requireDir(dir, `No ${dir}/ directory - check language.textDirs in the config (it must name existing directories)`)
  let out = []
  for (const name of readdir(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out = out.concat(walkText(p, exts, readdir))
    else if (exts.some((e) => name.toLowerCase().endsWith(e))) out.push(p)
  }
  return out.sort()
}

export function textKind(path) {
  const p = path.toLowerCase()
  if (p.endsWith('.md') || p.endsWith('.markdown')) return 'md'
  if (p.endsWith('.yml') || p.endsWith('.yaml')) return 'yaml'
  if (p.endsWith('.json')) return 'json'
  if (p.endsWith('.html')) return 'html'
  return 'txt'
}

// Split a leading '---' YAML frontmatter block from the body. Returns the raw
// frontmatter string (null when absent) and the remaining body, so frontmatter
// is a defined input part rather than an accident of the markdown text.
export function splitFrontmatter(raw) {
  // An EMPTY block (`---` directly followed by `---`) is valid, and Jekyll,
  // Eleventy, and Hugo all emit them. The old pattern required a newline
  // between the delimiters, so an empty block read as "no frontmatter at all"
  // and the delimiters were then graded as prose - two false FAILs on a legal
  // file. The content-and-newline pair is optional as a UNIT, which is what
  // lets the closing delimiter sit directly under the opening one.
  const m = raw.match(/^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/)
  return m ? { frontmatter: m[1] ?? '', body: raw.slice(m[0].length) } : { frontmatter: null, body: raw }
}

// The prose of one file, per kind. This is the "text profile" the language
// module consumes: markdown body (code stripped), YAML values, JSON string
// values, plain text, or HTML with tags and code elements removed. Code is
// literal data, not prose, the same posture the repo's own gates take.
// Elements that render a break. Everything else is inline and renders nothing.
const HTML_BLOCK = 'address|article|aside|blockquote|br|dd|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul'

export function proseOf(kind, raw) {
  if (kind === 'md') {
    const { body } = splitFrontmatter(raw)
    return body
      .replace(/```[\s\S]*?```/g, ' ')      // fenced code blocks
      .replace(/~~~[\s\S]*?~~~/g, ' ')
      .replace(/`[^`\n]*`/g, ' ')            // inline code spans
      .replace(/<[^>]+>/g, ' ')              // embedded HTML tags
  }
  if (kind === 'yaml') {
    // Values are prose; drop whole-line comments and the key half of mappings
    // so identifiers and anchors do not read as writing.
    return raw.split('\n').map((l) => l.replace(/^\s*#.*$/, '').replace(/^\s*[\w.-]+\s*:\s*/, '')).join('\n')
  }
  if (kind === 'json') {
    try { return jsonStrings(JSON.parse(raw)).join('\n') } catch { return '' }
  }
  if (kind === 'html') {
    return raw
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      // Code is visible text, so it keeps its place in the sentence: dropping it
      // whole would join the punctuation on either side ("emphasis, , K").
      .replace(/<(pre|code)\b[^>]*>[\s\S]*?<\/\1>/gi, 'x')
      // A comment renders as nothing, and React's `<!-- -->` text separator is a
      // comment: both must leave no gap, or `file<!-- -->.` reads as `file .`.
      .replace(/<!--[\s\S]*?-->/g, '')
      // Block boundaries render as a break; inline tags render as nothing. A
      // blanket space for every tag invents a gap at `</span>,` and every
      // prerendered page then looks like it has a typo.
      .replace(new RegExp(`<\\/?(?:${HTML_BLOCK})\\b[^>]*>`, 'gi'), '\n')
      .replace(/<[^>]+>/g, '')
      // Rendered HTML collapses whitespace, so the runs left by tag removal are
      // an extraction artifact, not a prose signal. Collapse them.
      .replace(/[ \t]{2,}/g, ' ')
  }
  return raw
}

function jsonStrings(node, out = []) {
  if (typeof node === 'string') out.push(node)
  else if (Array.isArray(node)) for (const v of node) jsonStrings(v, out)
  else if (node && typeof node === 'object') for (const v of Object.values(node)) jsonStrings(v, out)
  return out
}

export function loadPage(dir, path) {
  const html = readFileSync(path, 'utf8')
  // Forward slashes in `page`, always. `relative` yields backslashes on
  // Windows, and every other module already normalizes; without it here the
  // head and a11y findings would spell the same page differently from the rest.
  return { page: relative(dir, path).split(sep).join('/'), html, head: html.split('</head>')[0] }
}

// ---- attribute reading ----------------------------------------------------
//
// HTML attribute names are case-insensitive, values may be double-quoted,
// single-quoted, or unquoted, and a boolean attribute may carry no value at
// all. Every module used to hand-roll a regex assuming one spelling, so a page
// that wrote `rel='canonical'` or `<META NAME=...>` was reported as MISSING the
// thing it plainly had - a false FAIL on valid markup, which is worse than a
// miss because it teaches the reader to distrust the whole report.
//
// One reader, used everywhere: `attrs` splits a tag's attributes once and the
// helpers read through it, so a new spelling is handled in one place.
const TAG_ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g

export function attrs(tag) {
  const out = new Map()
  // Strip the tag name and the closing bracket, then the self-closing slash -
  // but ONLY when whitespace or a quote precedes it. `href=https://e.com/>`
  // ends in `/>` where the slash is part of an unquoted VALUE, not a
  // self-closing marker; HTML resolves that in the value's favour, and eating
  // it would silently truncate the URL.
  const body = tag
    .replace(/^<\s*\/?\s*[^\s/>]+/, '')
    .replace(/>$/, '')
    .replace(/(?<=[\s"'])\/$/, '')
  for (const m of body.matchAll(TAG_ATTR)) {
    const name = m[1].toLowerCase()
    // A bare boolean attribute reads as '' (present), never absent - that is
    // the distinction `hasAttr` exists for, and `alt` depends on it.
    if (!out.has(name)) out.set(name, m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

export function attr(tag, name) {
  const v = attrs(tag).get(String(name).toLowerCase())
  return v === undefined ? null : v
}

export function hasAttr(tag, name) {
  return attrs(tag).has(String(name).toLowerCase())
}

// `rel` is a space-separated token list, not an opaque string: rel="canonical
// alternate" carries both, and an equality test would see neither.
export function relTokens(tag) {
  return (attr(tag, 'rel') || '').toLowerCase().split(/\s+/).filter(Boolean)
}

// Every <name ...> tag in the document, in order.
export function findTags(html, name) {
  const re = new RegExp(`<${name}\\b[^>]*>`, 'gi')
  return [...html.matchAll(re)].map((m) => m[0])
}

export function grabMeta(head, attrName, name) {
  for (const tag of findTags(head, 'meta')) {
    if ((attr(tag, attrName) || '').toLowerCase() === String(name).toLowerCase()) {
      const content = attr(tag, 'content')
      if (content !== null) return content
    }
  }
  return null
}
