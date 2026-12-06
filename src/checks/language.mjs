// src/checks/language.mjs - the language module (PRD M2), and the text-shaped
// input profile issue#7 asks for.
//
// The other modules grade baked HTML. This one grades PROSE, wherever it lives:
// a baked page's rendered text, or the source documents a repo keeps its story
// in (markdown, YAML values, JSON string values, plain text). The input shape
// stays the same - a document is a path plus its raw text - only the extraction
// differs, and it is declared rather than implied. That is the profile vant#7
// needs so its pure-text gates can collapse in here.
//
// Checks (mechanical physics; taste ships as an org voice pack):
//
//   language/dash-class            an em/en/figure dash or horizontal bar in
//                                  prose. FAIL by default (the house voice law:
//                                  no dashes, anywhere, ever). Classes are
//                                  configurable - a project can allow a class.
//   language/cliche                a starter lexicon of AI tells ("delve",
//                                  "tapestry", "unlock the potential", the
//                                  "not just X, it is Y" construction). WARN by
//                                  default: a human reviews the snippet.
//   language/banned-term           a term the config or a voice pack names.
//                                  Silent until configured - core names no
//                                  client's words.
//   language/lorem                 lorem ipsum filler in shipped prose. FAIL.
//   language/whitespace            a non-breaking space, zero-width character,
//                                  or a run of 3+ spaces inside a line. WARN.
//   language/markup-leak           template or comment syntax that survived
//                                  into the rendered text (--> , <!-- , ${ , {{ ,
//                                  <% , ]]>). FAIL: no writer types those, so
//                                  they are a renderer leak, not writing. This
//                                  is the class that ships a head comment into
//                                  the body of every page.
//   language/code-residue          a source filename, an npm command, a
//                                  process.env reference, an arrow function, or
//                                  a TODO in prose. WARN: a page about code may
//                                  legitimately name these, a marketing page
//                                  may not.
//   language/repeated-word         the same word twice in a row ("the the").
//                                  WARN.
//   language/space-before-punct    a space before a comma, semicolon, colon, or
//                                  sentence end. WARN.
//   language/script-mismatch       a page declaring a Latin-script lang while
//                                  carrying a run of Cyrillic, Hebrew, Arabic,
//                                  CJK, or Hangul text. WARN: usually a paste.
//   language/straight-quote        an ASCII quote in prose. Silent until the
//                                  config opts in (language.curlyQuotes: true),
//                                  because which quote a house voice wants is
//                                  taste, not physics.
//   language/frontmatter-unparsed  a leading '---' with no closing '---', so
//                                  the frontmatter is malformed and the whole
//                                  file would be misread. FAIL.
//
// Every finding carries `count` (matches in the document) and `snippet` (the
// first context), per vant#7 req 3 - CI consumes counts first, snippets second.
//
// Determinism (vant#7 req 5, the family law): documents are visited in sorted
// path order, findings in document order, and nothing reads a clock. Two runs
// over one tree produce byte-identical output.
import { readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { proseOf, splitFrontmatter } from '../core.mjs'

const DASH_CLASSES = {
  'em-dash': /\u2014/,
  'en-dash': /\u2013/,
  'figure-dash': /\u2012/,
  'horizontal-bar': /\u2015/,
}
const DASH_NAMES = { '\u2014': 'em dash', '\u2013': 'en dash', '\u2012': 'figure dash', '\u2015': 'horizontal bar' }

// Deliberately small and generic. The full house lexicon is an org voice pack
// (PRD 4.5): core enforces physics, packs enforce vibes.
const CLICHES = [
  [/\bdelve\b/i, 'delve'],
  [/\btapestry\b/i, 'tapestry'],
  [/\bunlock(?:ing)? the (?:full )?potential\b/i, 'unlock the potential'],
  [/in today'?s fast[- ]paced\b/i, "in today's fast-paced world"],
  [/\bnavigate the (?:complex |ever[- ]changing )?landscape\b/i, 'navigate the landscape'],
  [/\btestament to\b/i, 'testament to'],
  [/\bever[- ]evolving\b/i, 'ever-evolving'],
  [/\bgame[- ]chang(?:er|ing)\b/i, 'game-changer'],
  [/\bit'?s not just\b[^.!?]*?\bit'?s\b/i, "it's not just X, it's Y"],
  [/\bwhen it comes to\b/i, 'when it comes to'],
]
const LOREM = /\blorem ipsum\b|\bdolor sit amet\b/i
// Invisible-character disasters: characters a reader cannot see but a machine
// can. A run of spaces is visible and is how markdown tables align, so it is
// not a language defect - these two are.
const WHITESPACE = [
  [/\u00a0/, 'non-breaking space'],
  [/[\u200b\u200c\u200d\ufeff]/, 'zero-width character'],
]

// Markup that survived into rendered prose. The strong markers FAIL: nobody
// writes a comment terminator or a template placeholder in a sentence, so a
// hit is a renderer leak (a head comment injected past </head>, an unrendered
// mustache, a template tag). This is the class a source-only gate cannot see.
const LEAK = [
  [/-->/, 'a comment terminator'],
  [/<!--/, 'a comment opener'],
  [/\$\{/, 'a template placeholder'],
  [/\{\{|\}\}/, 'a mustache placeholder'],
  [/<%|%>/, 'an ERB tag'],
  [/\]\]>/, 'a CDATA terminator'],
]
// Code residue: a renderer that failed to wrap a filename or a command. WARN,
// because a page ABOUT code may name these on purpose.
const RESIDUE = [
  [/\b[\w-]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|css|yml|yaml|html)\b/, 'source filename'],
  [/\bnpm (?:run|install|ci)\b/, 'npm command'],
  [/\bprocess\.env\b/, 'a process.env reference'],
  [/\b(?:TODO|FIXME)\b/, 'a TODO marker'],
  [/=>/, 'arrow function'],
]
// The same word twice in a row. Prose-level, not a token-level, rule: "the the"
// is a typo a reader stumbles on.
// Same line, same word: a break between two blocks is chrome, and a
// hyphenated compound (`ink ink-soft`) is one token, not a stutter.
const REPEATED = /\b([A-Za-z]{3,})[ \t]+\1(?![\w-])/gi
// A space where no space belongs.
const SPACE_BEFORE_PUNCT = /[ \t]+[,;:!?](?![.])|[ \t]+\.(?:\s|$)/
// Scripts outside Latin: a page that declares a Latin-script lang and carries a
// run of these is a copy-paste accident, not a quotation.
const NON_LATIN = /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/g
const LATIN_LANG = /^(?:en|fr|de|es|it|pt|nl|sv|da|nb|no|fi|is|pl|cs|sk|hu|ro|tr|vi|id|ms|tl|sw|af|hr|sl|et|lv|lt|ga|cy|eu|ca|gl)(?:-|$)/i

const snippet = (s, index, len) => {
  const from = Math.max(0, index - 20)
  return s.slice(from, index + len + 20).replace(/\s+/g, ' ').trim().slice(0, 80)
}

// Count non-overlapping matches of a global regex over a string, and capture the
// first match's offset and length for the snippet. Rebuilt per call so no global
// lastIndex leaks between documents.
function countMatches(text, re) {
  const src = re instanceof RegExp ? re.source : String(re)
  const flags = re instanceof RegExp ? re.flags : ''
  const g = new RegExp(src, flags.includes('g') ? flags : flags + 'g')
  let n = 0
  let first = null
  for (const m of text.matchAll(g)) {
    if (first === null) first = { index: m.index, len: m[0].length }
    n += 1
  }
  return { n, first }
}

export function auditLanguage(docs, f, opts = {}) {
  const cfg = opts.language || {}
  const dashClasses = cfg.dashClasses || DASH_CLASSES
  const banned = (cfg.bannedTerms || []).map((t) => (typeof t === 'string' ? { term: t, level: 'warn' } : t))

  // Sorted by path so the visit order is stable across runs and platforms.
  const ordered = [...docs].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  for (const doc of ordered) {
    const raw = readFileSync(doc.abs, 'utf8')
    const page = doc.path.split(sep).join('/')

    // Frontmatter, when the kind can carry it, is a defined input part: a
    // malformed block is its own finding, and a well-formed one is stripped
    // before prose grading so the delimiters are never read as writing.
    if (doc.kind === 'md') {
      const { frontmatter } = splitFrontmatter(raw)
      if (raw.startsWith('---') && frontmatter === null) {
        f.fail(page, 'language/frontmatter-unparsed', 'leading --- with no closing --- - frontmatter is malformed', { count: 1, snippet: raw.slice(0, 40).replace(/\n/g, ' ') })
      }
    }

    const prose = proseOf(doc.kind, raw)
    if (!prose) continue

    // Dashes: report per class, first occurrence's snippet, with the total.
    for (const [name, re] of Object.entries(dashClasses)) {
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      const ch = prose[first.index]
      f.fail(page, 'language/dash-class', `${n} ${DASH_NAMES[ch] || name}${n > 1 ? 's' : ''} in prose (use a hyphen)`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // AI-cliche lexicon.
    for (const [re, label] of CLICHES) {
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      f.warn(page, 'language/cliche', `${n} AI-cliche tell${n > 1 ? 's' : ''}: "${label}"`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // Banned terms (config or voice pack).
    for (const b of banned) {
      if (!b.term) continue
      const re = new RegExp(b.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      const emit = b.level === 'fail' ? f.fail.bind(f) : f.warn.bind(f)
      emit(page, 'language/banned-term', `${n} banned term${n > 1 ? 's' : ''}: "${b.term}"`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // Lorem ipsum.
    const lorem = countMatches(prose, LOREM)
    if (lorem.n) f.fail(page, 'language/lorem', 'lorem ipsum filler in shipped prose', { count: lorem.n, snippet: snippet(prose, lorem.first.index, lorem.first.len) })

    // Whitespace disasters.
    for (const [re, label] of WHITESPACE) {
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      f.warn(page, 'language/whitespace', `${n} ${label}${n > 1 ? 's' : ''}`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // Markup that leaked into the text. The highest-value rule in this module
    // for a prerendered tree: the prose view has already stripped real tags and
    // comments, so anything left is a renderer that lost track of where the
    // markup ended.
    for (const [re, label] of LEAK) {
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      f.fail(page, 'language/markup-leak', `${n} leaked ${label}${n > 1 ? 's' : ''} in rendered text`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // Code residue: a filename or a command in a sentence.
    for (const [re, label] of RESIDUE) {
      const { n, first } = countMatches(prose, re)
      if (!n) continue
      f.warn(page, 'language/code-residue', `${n} ${label}${n > 1 ? 's' : ''} in prose (wrap it in <code> or drop it)`, { count: n, snippet: snippet(prose, first.index, first.len) })
    }

    // Punctuation and rhythm.
    const rep = countMatches(prose, REPEATED)
    if (rep.n) f.warn(page, 'language/repeated-word', `${rep.n} repeated word${rep.n > 1 ? 's' : ''} in prose`, { count: rep.n, snippet: snippet(prose, rep.first.index, rep.first.len) })
    const sp = countMatches(prose, SPACE_BEFORE_PUNCT)
    if (sp.n) f.warn(page, 'language/space-before-punct', `${sp.n} space${sp.n > 1 ? 's' : ''} before punctuation`, { count: sp.n, snippet: snippet(prose, sp.first.index, sp.first.len) })
    if (cfg.curlyQuotes === true) {
      const q = countMatches(prose, /['"]/)
      if (q.n) f.warn(page, 'language/straight-quote', `${q.n} straight quote${q.n > 1 ? 's' : ''} in prose (the house voice wants curly)`, { count: q.n, snippet: snippet(prose, q.first.index, q.first.len) })
    }

    // Script against the declared language: a Latin-script lang carrying a run
    // of another script is a paste, not a quotation.
    if (doc.kind === 'html') {
      const lang = (raw.match(/<html[^>]*\blang=["']([^"']+)["']/i) || [])[1] || ''
      if (lang && LATIN_LANG.test(lang)) {
        const nl = countMatches(prose, NON_LATIN)
        if (nl.n >= 12) f.warn(page, 'language/script-mismatch', `${nl.n} characters in a non-Latin script on a lang="${lang}" page`, { count: nl.n, snippet: snippet(prose, nl.first.index, nl.first.len) })
      }
    }
  }
}
