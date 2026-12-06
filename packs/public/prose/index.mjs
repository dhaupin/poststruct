// packs/public/prose/index.mjs - the default prose voice, as a check-profile
// pack (packstruct SPEC v1, section 3).
//
// Core keeps the physics: dashes, lorem, invisible characters, leaked markup.
// This pack keeps the default TASTE a site usually wants on day one, and every
// rule is mechanical enough to be portable - it reads prose only through
// ctx.prose(doc), imports nothing from the host, and returns plain findings.
//
//   prose/no-emoji        an emoji or pictograph in shipped prose. FAIL: a
//                         reader's OS decides what an emoji looks like, and a
//                         docs page that ships one ships a font dependency.
//   prose/ai-cliche       an extended lexicon of the tells a model writes when
//                         it is not being careful ("seamless", "leverage",
//                         "dive into", "move the needle"). WARN: a human reads
//                         the snippet and decides.
//   prose/shout-caps      three or more ALL-CAPS words in a row, or a run of
//                         exclamation marks. WARN. The threshold is three
//                         because two adjacent acronyms ("JSON API") are a
//                         normal sentence, not a shout.
//   prose/straight-quotes a straight DOUBLE quote in prose (apostrophes are
//                         left alone: most sites type them straight and the
//                         rule would never stop firing). WARN.
//   prose/filler-word     intensifiers and hedges ("very", "really", "just",
//                         "basically"). WARN, one finding per document with a
//                         count, so the ledger stays readable.
//
// Level is a default, not a verdict: poststruct namespaces every finding as
// `prose/<id>`, so a config `checks` entry can demote or promote any one.

export const slug = 'prose'
export const PKG = 'packs/public/prose'

// Emoji_Presentation, not Extended_Pictographic: the latter also carries the
// text-presentation symbols (©, ®, ™), and a copyright sign in a footer is not
// an emoji. A character that defaults to emoji rendering is the honest signal.
const EMOJI = /\p{Emoji_Presentation}/u

const CLICHES = [
  [/\bseamless(?:ly)?\b/i, 'seamless'],
  [/\bleverag(?:e|es|ing|ed)\b/i, 'leverage'],
  // The lexicon is the rule's data: every phrase in it is refused, never
  // endorsed, so the tree's own voice gate must not read this list as copy.
  [/\bcutting[- ]edge\b/i, 'cutting edge'],
  [/\bstate[- ]of[- ]the[- ]art\b/i, 'state of the art'],
  [/\bworld[- ]class\b/i, 'world class'],
  [/\bbest[- ]in[- ]class\b/i, 'best in class'],
  [/\bindustry[- ]leading\b/i, 'industry leading'],
  [/\baward[- ]winning\b/i, 'award winning'],
  [/\brevolutioni[sz](?:e|es|ing|ed)\b/i, 'revolutionize'],
  [/\bempower(?:s|ing|ed)?\b/i, 'empower'],
  [/\bunleash(?:es|ing|ed)?\b/i, 'unleash'],
  [/\belevat(?:e|es|ing|ed)\b/i, 'elevate'],
  [/\bharness(?:es|ing|ed)?\b/i, 'harness'],
  [/\bdive into\b/i, 'dive into'],
  [/\bunparalleled\b/i, 'unparalleled'],
  [/\bnext[- ]level\b/i, 'next level'],
  [/\bsupercharg(?:e|es|ing|ed)\b/i, 'supercharge'],
  [/\bholistic\b/i, 'holistic'],
  [/\bparadigm\b/i, 'paradigm'],
  [/\bdisrupt(?:s|ing|ed|ion|ive)?\b/i, 'disrupt'],
  [/\bat the end of the day\b/i, 'at the end of the day'],
  [/\bneedless to say\b/i, 'needless to say'],
  [/\bit goes without saying\b/i, 'it goes without saying'],
  [/\bthink outside the box\b/i, 'think outside the box'],
  [/\bmove the needle\b/i, 'move the needle'],
  [/\blow[- ]hanging fruit\b/i, 'low hanging fruit'],
  [/\bcircle back\b/i, 'circle back'],
]

const FILLER = [
  [/\bvery\b/gi, 'very'],
  [/\breally\b/gi, 'really'],
  [/\bquite\b/gi, 'quite'],
  [/\bjust\b/gi, 'just'],
  [/\bactually\b/gi, 'actually'],
  [/\bbasically\b/gi, 'basically'],
  [/\bliterally\b/gi, 'literally'],
  [/\bsimply\b/gi, 'simply'],
  [/\bdefinitely\b/gi, 'definitely'],
  [/\btruly\b/gi, 'truly'],
  [/\bincredibly\b/gi, 'incredibly'],
  [/\bextremely\b/gi, 'extremely'],
]

// Three or more caps words in a row, or a run of exclamation marks. A lone
// acronym is a name, and two adjacent ones ("JSON API") are a normal sentence.
const SHOUT = [/\b[A-Z]{2,}\b(?:\s+[A-Z]{2,}\b){2,}/, /!{2,}/]

const snippet = (s, i, len) => s.slice(Math.max(0, i - 20), i + len + 20).replace(/\s+/g, ' ').trim().slice(0, 120)

function count(text, re) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
  let n = 0
  let first = null
  for (const m of text.matchAll(g)) {
    if (!first) first = { index: m.index, len: m[0].length }
    n += 1
  }
  return { n, first }
}

function eachDoc(ctx, fn) {
  const docs = [...(ctx.docs || [])].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const out = []
  for (const doc of docs) {
    const prose = ctx.prose(doc)
    if (!prose) continue
    out.push(...fn(prose, doc))
  }
  return out
}

export function runEmoji(ctx) {
  return eachDoc(ctx, (prose, doc) =>
    EMOJI.test(prose)
      ? [{ page: doc.path, message: 'emoji in shipped prose (ship words, not glyphs)', count: count(prose, new RegExp(EMOJI.source, 'gu')).n, snippet: snippet(prose, prose.search(EMOJI), 2) }]
      : []
  )
}

export function runCliché(ctx) {
  return eachDoc(ctx, (prose, doc) => {
    const out = []
    for (const [re, label] of CLICHES) {
      const { n, first } = count(prose, re)
      if (n) out.push({ page: doc.path, message: `${n} AI-cliche tell${n > 1 ? 's' : ''}: "${label}"`, count: n, snippet: snippet(prose, first.index, first.len) })
    }
    return out
  })
}

export function runShout(ctx) {
  return eachDoc(ctx, (prose, doc) => {
    const out = []
    for (const re of SHOUT) {
      const { n, first } = count(prose, re)
      if (n) out.push({ page: doc.path, message: `${n} shout${n > 1 ? 's' : ''} in prose (caps run or exclamation marks)`, count: n, snippet: snippet(prose, first.index, first.len) })
    }
    return out
  })
}

export function runStraightQuotes(ctx) {
  return eachDoc(ctx, (prose, doc) => {
    const { n, first } = count(prose, /"/)
    return n ? [{ page: doc.path, message: `${n} straight double quote${n > 1 ? 's' : ''} in prose (use typographic quotes)`, count: n, snippet: snippet(prose, first.index, 1) }] : []
  })
}

export function runFiller(ctx) {
  return eachDoc(ctx, (prose, doc) => {
    const out = []
    for (const [re, label] of FILLER) {
      const { n, first } = count(prose, re)
      if (n) out.push({ page: doc.path, message: `${n} filler word${n > 1 ? 's' : ''}: "${label}"`, count: n, snippet: snippet(prose, first.index, label.length) })
    }
    return out
  })
}

export default {
  slug,
  checks: [
    { id: 'no-emoji', level: 'fail', run: runEmoji },
    { id: 'ai-cliche', level: 'warn', run: runCliché },
    { id: 'shout-caps', level: 'warn', run: runShout },
    { id: 'straight-quotes', level: 'warn', run: runStraightQuotes },
    { id: 'filler-word', level: 'warn', run: runFiller },
  ],
}
