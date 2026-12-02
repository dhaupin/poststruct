// test/valid-markup-run.mjs - VALID INPUT MUST NOT FAIL.
//
// Every case here is legal HTML, or a legal frontmatter block, or a legal
// config. None of them is a violation, so every one must produce ZERO findings
// of the kind it probes. That is the whole assertion, and it is the point: a
// linter that fails correct input is worse than one that misses a bug, because
// it teaches the reader to skim past the FAIL column.
//
// The class, not the instances. The modules each hand-rolled an attribute
// regex that assumed one spelling - double quotes, lowercase names, `rel`
// written before `href` - so a page that wrote `rel='canonical'` or
// `<META NAME=...>` was reported as MISSING the thing it plainly had. These
// legs pin the tolerant reader, and each one names the spelling it breaks so a
// regression says which tolerance was lost.
//
// The negative legs matter just as much: tolerance must not swallow the real
// defects. `data-alt` is not `alt`, a whitespace-only alt is still a slip, an
// unterminated frontmatter block is still malformed. Those legs assert the
// finding STILL fires, so "make it tolerant" can never be satisfied by
// "make it blind".
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAudit } from '../src/index.mjs'
import { attrs, attr, hasAttr, relTokens, findTags, grabMeta, splitFrontmatter } from '../src/core.mjs'

const fails = []
const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ps-valid-')); dirs.push(d); return d }
const eq = (got, want, msg) => { if (got !== want) fails.push(`${msg} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`) }
const ok = (cond, msg) => { if (!cond) fails.push(msg) }

// ---- the reader, directly -------------------------------------------------
// Spelling matrix: the same tag written five legal ways must read identically.
const CANONICAL_SPELLINGS = [
  ['double quotes', `<link rel="canonical" href="https://e.com/">`],
  ['single quotes', `<link rel='canonical' href='https://e.com/'>`],
  ['uppercase tag', `<LINK REL="canonical" HREF="https://e.com/">`],
  ['swapped order', `<link href="https://e.com/" rel="canonical">`],
  ['unquoted', `<link rel=canonical href=https://e.com/>`],
  ['newline attrs', `<link\n  rel="canonical"\n  href="https://e.com/">`],
  ['rel as token list', `<link rel="canonical alternate" href="https://e.com/">`],
]
for (const [label, tag] of CANONICAL_SPELLINGS) {
  ok(relTokens(tag).includes('canonical'), `canonical not read as a rel token: ${label}`)
  eq(attr(tag, 'href'), 'https://e.com/', `href not read: ${label}`)
}

// A boolean attribute is PRESENT with an empty value - the distinction `alt`
// depends on, and the reason `hasAttr` exists separately from `attr`.
ok(hasAttr('<img alt>', 'alt'), 'bare boolean alt not seen as present')
eq(attr('<img alt>', 'alt'), '', 'bare boolean alt should read as the empty string')
eq(attr('<img alt="">', 'alt'), '', 'explicit empty alt should read as the empty string')
ok(!hasAttr('<img data-alt="x">', 'data-alt') === false, 'sanity: data-alt is a real attribute')
ok(!hasAttr('<img data-alt="x">', 'alt'), 'data-alt must NOT be read as alt')
eq(attr('<img data-alt="x">', 'alt'), null, 'data-alt must not leak into alt')

// meta in every spelling
for (const [label, tag] of [
  ['double', `<meta name="description" content="hi">`],
  ['single', `<meta name='description' content='hi'>`],
  ['uppercase', `<META NAME="description" CONTENT="hi">`],
  ['content first', `<meta content="hi" name="description">`],
  ['unquoted', `<meta name=description content=hi>`],
]) eq(grabMeta(tag, 'name', 'description'), 'hi', `meta not read: ${label}`)

// findTags is case-insensitive and does not confuse similar names
eq(findTags('<META a=1><meta b=2><metaphor c=3>', 'meta').length, 2, 'findTags miscounted meta tags')

// ---- empty frontmatter is a valid block -----------------------------------
// Jekyll, Eleventy, and Hugo all emit `---`/`---` with nothing between. The old
// pattern required a newline there, so an empty block read as "no frontmatter"
// and the delimiters were then graded as prose - two false FAILs.
for (const [label, raw] of [
  ['lf', '---\n---\nbody'],
  ['crlf', '---\r\n---\r\nbody'],
  ['no trailing newline', '---\n---'],
  ['bom', '\uFEFF---\n---\nbody'],
]) eq(splitFrontmatter(raw).frontmatter, '', `empty frontmatter not recognized: ${label}`)
eq(splitFrontmatter('---\ntitle: x\n---\nbody').frontmatter, 'title: x', 'non-empty frontmatter regressed')
// Negative: an UNTERMINATED block is still malformed, and must stay that way.
eq(splitFrontmatter('---\ntitle: x\nbody').frontmatter, null, 'unterminated frontmatter must stay null')
eq(splitFrontmatter('just text').frontmatter, null, 'absent frontmatter must stay null')

// ---- end to end: a valid page in every spelling ---------------------------
const DESC = 'A fixture description that sits inside the seventy to one hundred and sixty five character band so it does not warn.'
const headFor = (canonical) => `<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fixture Page Title Here</title>
<meta name="description" content="${DESC}">
${canonical}
<meta property="og:title" content="Fixture Page Title Here">
<meta property="og:description" content="${DESC}">
<meta property="og:image" content="https://example.com/og.png">
<meta property="og:url" content="https://example.com/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Example">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Fixture Page Title Here">
<meta name="twitter:description" content="${DESC}">
<meta name="twitter:image" content="https://example.com/og.png">
<script type="application/ld+json">{"@type":"WebSite","name":"Example"}</script>`

const page = (canonical, body) =>
  `<!DOCTYPE html><html lang="en"><head>${headFor(canonical)}</head><body>${body}</body></html>`

// A page whose ONLY variable is the canonical spelling. Every spelling must
// audit clean of the head contract - the finding ids the old code emitted were
// head/canonical-missing on four of the five.
const BODY = `<a href="#main">Skip to content</a><main id="main"><h1>Heading</h1><img src="a.png" alt="ok"></main>`
const cleanTree = (files) => {
  const d = tmp()
  mkdirSync(join(d, 'dist'), { recursive: true })
  writeFileSync(join(d, 'dist', 'sitemap.xml'), '<urlset><url><loc>https://example.com/</loc><lastmod>2024-01-01</lastmod></url></urlset>')
  writeFileSync(join(d, 'dist', 'robots.txt'), 'Sitemap: https://example.com/sitemap.xml\n')
  for (const [name, content] of Object.entries(files)) writeFileSync(join(d, 'dist', name), content)
  return d
}
const idsFor = async (files, cfg = { dir: 'dist' }) => {
  const d = cleanTree(files)
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify(cfg))
  const r = await runAudit(join(d, 'dist'), { cwd: d })
  return r.findings.map((x) => `${x.level} ${x.id}`)
}

for (const [label, canonical] of CANONICAL_SPELLINGS) {
  const got = await idsFor({ 'index.html': page(canonical, BODY) })
  const bad = got.filter((s) => /canonical/.test(s))
  eq(bad.join(','), '', `valid canonical spelling raised a finding: ${label}`)
}

// The single-quote and uppercase spellings of the DESCRIPTION meta too.
for (const [label, tag] of [
  ['single quotes', `<meta name='description' content='${DESC}'>`],
  ['uppercase', `<META NAME="description" CONTENT="${DESC}">`],
]) {
  const canonical = `<link rel="canonical" href="https://example.com/">`
  const head = headFor(canonical).replace(`<meta name="description" content="${DESC}">`, tag)
  const d = cleanTree({ 'index.html': `<!DOCTYPE html><html lang="en"><head>${head}</head><body>${BODY}</body></html>` })
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify({ dir: 'dist' }))
  const r = await runAudit(join(d, 'dist'), { cwd: d })
  const bad = r.findings.filter((x) => /description/.test(x.id))
  eq(bad.map((x) => x.id).join(','), '', `valid description spelling raised a finding: ${label}`)
}

// A feed alternate declared with single quotes must not read as dangling.
{
  const canonical = `<link rel="canonical" href="https://example.com/">`
  const feedLink = `<link rel='alternate' type='application/rss+xml' href='/feed.xml'>`
  const head = headFor(canonical).replace('</head>', '') + feedLink
  const d = cleanTree({
    'index.html': `<!DOCTYPE html><html lang="en"><head>${head}</head><body>${BODY}</body></html>`,
    'feed.xml': '<?xml version="1.0"?><rss version="2.0"><channel><title>t</title><link rel="self" href="https://example.com/feed.xml"/><item><title>i</title><link>https://example.com/</link></item></channel></rss>',
  })
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify({ dir: 'dist' }))
  const r = await runAudit(join(d, 'dist'), { cwd: d })
  const bad = r.findings.filter((x) => /feeds\//.test(x.id))
  eq(bad.map((x) => `${x.id}: ${x.message}`).join(' | '), '', 'valid single-quoted feed alternate raised a finding')
}

// An empty frontmatter block on a real source doc must audit clean - before the
// fix it produced language/frontmatter-unparsed AND frontmatter/block-missing.
{
  const d = cleanTree({ 'index.html': page(`<link rel="canonical" href="https://example.com/">`, BODY) })
  mkdirSync(join(d, 'src'), { recursive: true })
  writeFileSync(join(d, 'src', 'page.md'), '---\n---\n\nReal prose here, nothing wrong with it.\n')
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify({
    dir: 'dist',
    language: { textDirs: ['src'] },
    frontmatter: { rules: [{ files: '**/*.md', required: { title: 'string' } }] },
  }))
  const r = await runAudit(join(d, 'dist'), { cwd: d })
  // block-missing would be a FALSE fail here (the block is present, just
  // empty); a required-key finding is the honest answer for an empty block.
  const falseFails = r.findings.filter((x) => x.id === 'language/frontmatter-unparsed' || x.id === 'frontmatter/block-missing')
  eq(falseFails.map((x) => x.id).join(','), '', 'empty frontmatter block produced a false FAIL')
}

// ---- negatives: tolerance must not make the checks blind -------------------
// The one true positive a11y owns must still fire in every spelling, and the
// near-miss (`data-alt`) must fire because it is not `alt`.
for (const [label, img] of [
  ['no alt', '<img src="a.png">'],
  ['uppercase no alt', '<IMG SRC="a.png">'],
  ['data-alt only', '<img src="a.png" data-alt="x">'],
  ['whitespace-only alt', '<img src="a.png" alt="   ">'],
]) {
  const got = await idsFor({ 'index.html': page(`<link rel="canonical" href="https://example.com/">`, BODY.replace('<img src="a.png" alt="ok">', img)) })
  ok(got.some((s) => s.includes('a11y/img-alt-missing')), `img-alt-missing stopped firing: ${label}`)
}
// And a properly-labelled control in every spelling stays clean.
for (const [label, body] of [
  ['label for double', `<label for="n">Name</label><input id="n">`],
  ['label for single', `<label for='n'>Name</label><input id='n'>`],
  ['wrapped label', `<label>Name <input></label>`],
  ['aria-label', `<input aria-label="Name">`],
]) {
  const got = await idsFor({ 'index.html': page(`<link rel="canonical" href="https://example.com/">`, BODY + body) })
  eq(got.filter((s) => /form-label-missing/.test(s)).join(','), '', `labelled control flagged: ${label}`)
}

// ---- config shapes refuse by name, never crash ----------------------------
// A user-written config with a wrong shape is a usage error. It must name the
// field; it must never surface a raw TypeError/ENOTDIR carrying a temp path.
const cfgCase = async (label, cfg, extra = () => {}) => {
  const d = cleanTree({ 'index.html': page(`<link rel="canonical" href="https://example.com/">`, BODY) })
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify(cfg))
  extra(d)
  try {
    await runAudit(join(d, 'dist'), { cwd: d })
    fails.push(`${label}: expected a named refusal, but the audit ran`)
  } catch (e) {
    const named = /poststruct\.config\.(json|js|mjs)/.test(e.message)
    ok(named, `${label}: refusal did not name the config (${e.message})`)
    ok(!/TypeError|ENOTDIR|is not a function/.test(e.message), `${label}: refusal is a raw engine error (${e.message})`)
  }
}
await cfgCase('scope.is404 string', { dir: 'dist', scope: { is404: '404.html' } })
await cfgCase('scope.skip string', { dir: 'dist', scope: { skip: 'index.html' } })
await cfgCase('scope.skip number', { dir: 'dist', scope: { skip: 5 } })
await cfgCase('bannedTerms string', { dir: 'dist', language: { bannedTerms: 'delve' } })
await cfgCase('checks string', { dir: 'dist', checks: 'off' })
await cfgCase('language array', { dir: 'dist', language: [] })
await cfgCase('textDirs file', { dir: 'dist', language: { textDirs: ['a.md'] } }, (d) => writeFileSync(join(d, 'a.md'), '# hi\n'))
await cfgCase('textDirs missing', { dir: 'dist', language: { textDirs: ['nope'] } })
await cfgCase('dashClasses string', { dir: 'dist', language: { dashClasses: 'em-dash' } })
await cfgCase('bannedTerms object', { dir: 'dist', language: { bannedTerms: { term: 'x' } } })
await cfgCase('bannedTerms bad level', { dir: 'dist', language: { bannedTerms: [{ term: 'x', level: 'nope' }] } })

// ...but the DOCUMENTED shapes must still be accepted. A guard that refuses a
// legal config is the same class of bug as a check that fails valid markup.
for (const [label, language] of [
  ['bannedTerms bare strings', { bannedTerms: ['delve'] }],
  ['bannedTerms { term, level }', { bannedTerms: [{ term: 'delve', level: 'fail' }] }],
  ['dashClasses object', { dashClasses: { 'em-dash': '\u2014' } }],
]) {
  const d = cleanTree({ 'index.html': page(`<link rel="canonical" href="https://example.com/">`, BODY) })
  writeFileSync(join(d, 'poststruct.config.json'), JSON.stringify({ dir: 'dist', language }))
  try {
    await runAudit(join(d, 'dist'), { cwd: d })
  } catch (e) {
    fails.push(`documented config shape refused: ${label} (${e.message})`)
  }
}

for (const d of dirs) rmSync(d, { recursive: true, force: true })
if (fails.length) {
  console.error('valid-markup: FAIL')
  for (const m of fails) console.error(`  - ${m}`)
  process.exit(1)
}
console.log('valid-markup: valid markup in every spelling audits clean; real defects still fire - PASS')
