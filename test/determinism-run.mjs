// test/determinism-run.mjs - the family determinism law, made executable.
//
// The audit must be a pure function of tree CONTENT. Two trees with identical
// files must produce identical findings, regardless of the order the
// filesystem hands their entries back. ext4 returns hash order, not sorted
// order, so this is not hypothetical - and before this test the i18n module
// could return a DIFFERENT VERDICT for the same tree depending on walk order.
//
// Fixtures are written at run time (zero committed bytes, the family
// convention). Real code paths only: runAudit walks actual files.
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAudit } from '../src/index.mjs'
import { walkHtml, walkText, loadPage } from '../src/core.mjs'

const fails = []
const assert = (cond, msg) => { if (!cond) fails.push(msg) }
const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ps-det-')); dirs.push(d); return d }

// Write the SAME file set in a given creation order. Creation order is what
// nudges a filesystem's readdir order, so this is the lever that would expose
// an unsorted walk on a filesystem that does not sort.
const tree = (files, order) => {
  const d = tmp()
  for (const p of order) {
    const full = join(d, p)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, files[p])
  }
  return d
}

const HEAD = (extra = '') => `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fixture Page Title Here</title>
<meta name="description" content="A fixture description that sits inside the seventy to one hundred and sixty five character band so it does not warn.">
${extra}`
const PAGE = (lang, headExtra, body = '<p>Body text.</p>') =>
  `<!DOCTYPE html><html lang="${lang}"><head>${HEAD(headExtra)}</head><body><a href="#main">Skip</a><main id="main">${body}</main></body></html>`

// The finding sequence, fully spelled: what the tree is judged to be wrong
// about, and in what order. Comparing this string is the determinism claim.
const seq = (r) => r.findings.map((x) => `${x.level}|${x.page}|${x.id}`).join('\n')

// ---------------------------------------------------------------------------
// 1. walkHtml and walkText return a stable order for identical content.
// ---------------------------------------------------------------------------
{
  const files = {}
  const names = []
  for (let i = 0; i < 24; i += 1) {
    const n = `p${String(i).padStart(2, '0')}.html`
    names.push(n)
    files[n] = PAGE('en', '<link rel="canonical" href="https://example.com/">')
  }
  // Two creation orders: ascending and a fixed shuffle (no RNG, so the test
  // is itself deterministic).
  const shuffled = [...names].sort((a, b) => (a.charCodeAt(1) * 7) % 24 - (b.charCodeAt(1) * 7) % 24)
  const a = tree(files, names)
  const b = tree(files, shuffled)

  const wa = walkHtml(a).map((p) => p.slice(a.length))
  const wb = walkHtml(b).map((p) => p.slice(b.length))
  assert(wa.join(',') === wb.join(','), `walkHtml order must not depend on creation order: ${wa.join(',')} vs ${wb.join(',')}`)
  assert(wa.join(',') === [...wa].sort().join(','), 'walkHtml must return lexicographic order')

  // walkText obeys the same law.
  const txt = { 'a.md': '# A', 'b.md': '# B', 'c.md': '# C', 'd.md': '# D' }
  const ta = tree(txt, ['a.md', 'b.md', 'c.md', 'd.md'])
  const tb = tree(txt, ['d.md', 'c.md', 'b.md', 'a.md'])
  assert(
    walkText(ta).map((p) => p.slice(ta.length)).join(',') === walkText(tb).map((p) => p.slice(tb.length)).join(','),
    'walkText order must not depend on creation order',
  )
}

// ---------------------------------------------------------------------------
// 2. A full audit of identical content yields an identical finding sequence.
// ---------------------------------------------------------------------------
{
  // Deliberately imperfect pages: several modules fire, so the sequence spans
  // more than one check and any order wobble shows up.
  const files = {
    'index.html': PAGE('en', '<link rel="canonical" href="https://example.com/">', '<p>Home.</p>'),
    'about.html': PAGE('en', '<link rel="canonical" href="https://example.com/about">', '<img src="x.png">'),
    'docs/a.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/a">', '<p>Doc A.</p>'),
    'docs/b.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/b">', '<p>Doc B.</p>'),
    'docs/deep/c.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/deep/c">', '<p>Doc C.</p>'),
  }
  const names = Object.keys(files)
  const a = tree(files, names)
  const b = tree(files, [...names].reverse())

  const ra = await runAudit(a, { cwd: a })
  const rb = await runAudit(b, { cwd: b })

  assert(seq(ra) === seq(rb), `identical content must give an identical finding sequence.\n  A: ${JSON.stringify(seq(ra))}\n  B: ${JSON.stringify(seq(rb))}`)
  assert(JSON.stringify(ra.counts) === JSON.stringify(rb.counts), `counts must match: ${JSON.stringify(ra.counts)} vs ${JSON.stringify(rb.counts)}`)
  assert(ra.pagesChecked === rb.pagesChecked, 'pagesChecked must match')
}

// ---------------------------------------------------------------------------
// 3. The i18n verdict is a function of content, not of walk order.
//    This is the case that used to be a coin flip: two pages disagree about
//    their canonical host, and one of them carries a broken hreflang under its
//    own host. Judged against its OWN host it is an orphan; judged against the
//    other page's host the edge is discarded and the fault vanishes.
// ---------------------------------------------------------------------------
{
  const files = {
    'aaa.html': PAGE('en', '<link rel="canonical" href="https://one.example.com/aaa">'),
    'zzz.html': PAGE('fr',
      '<link rel="canonical" href="https://two.example.com/zzz"><link rel="alternate" hreflang="de" href="https://two.example.com/never-built">'),
  }
  const a = tree(files, ['aaa.html', 'zzz.html'])
  const b = tree(files, ['zzz.html', 'aaa.html'])

  const ra = await runAudit(a, { cwd: a })
  const rb = await runAudit(b, { cwd: b })

  assert(seq(ra) === seq(rb), `i18n findings must not depend on walk order.\n  A: ${JSON.stringify(seq(ra))}\n  B: ${JSON.stringify(seq(rb))}`)

  // And the fault must be REPORTED, not merely reported consistently. The old
  // first-match host could silently pass this tree.
  const orphan = (r) => r.findings.some((x) => x.id === 'i18n/hreflang-orphan' && x.page === 'zzz.html')
  assert(orphan(ra), `the broken hreflang under zzz's own host must be reported (A): ${JSON.stringify(seq(ra))}`)
  assert(orphan(rb), `the broken hreflang under zzz's own host must be reported (B): ${JSON.stringify(seq(rb))}`)
}

// ---------------------------------------------------------------------------
// 4. A page with no canonical falls back to the tree host - and the fallback
//    is derived from content, so a different walk order cannot change it.
// ---------------------------------------------------------------------------
{
  const files = {
    'aaa.html': PAGE('en', '<link rel="canonical" href="https://one.example.com/aaa">'),
    // No canonical at all, so `head/canonical-missing` fires and the hreflang
    // must be judged against the tree host (one.example.com).
    'bbb.html': PAGE('en', '<link rel="alternate" hreflang="en" href="https://one.example.com/aaa">'),
  }
  const a = tree(files, ['aaa.html', 'bbb.html'])
  const b = tree(files, ['bbb.html', 'aaa.html'])

  const ra = await runAudit(a, { cwd: a })
  const rb = await runAudit(b, { cwd: b })
  assert(seq(ra) === seq(rb), 'the tree-host fallback must not depend on walk order')
  // The edge resolves to a real page, so no orphan either way.
  assert(!ra.findings.some((x) => x.id === 'i18n/hreflang-orphan'), `a resolvable fallback edge is not an orphan: ${JSON.stringify(seq(ra))}`)
}

// ---------------------------------------------------------------------------
// 5. `page` is forward-slashed at the source, so every module spells a nested
//    page the same way. On POSIX this is a no-op; on Windows it is the
//    difference between `docs\\a.html` and `docs/a.html` in the same report.
//    Honest limit: this leg cannot be mutation-proven on Linux, because
//    `relative()` already returns forward slashes here, so removing the
//    normalization changes nothing. It bites on Windows, where CI does not run.
// ---------------------------------------------------------------------------
{
  const d = tree({ 'docs/a.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/a">') }, ['docs/a.html'])
  const pm = loadPage(d, join(d, 'docs', 'a.html'))
  assert(pm.page === 'docs/a.html', `loadPage must normalize separators, got ${JSON.stringify(pm.page)}`)
  assert(!pm.page.includes('\\'), 'loadPage page must never contain a backslash')

  // The same page, seen through the audit, must carry that spelling in its
  // findings too (head and a11y are the modules that read loadPage).
  const r = await runAudit(d, { cwd: d })
  const headPages = r.findings.filter((x) => x.id.startsWith('head/') || x.id.startsWith('a11y/')).map((x) => x.page)
  assert(headPages.length > 0, 'the fixture must produce a head or a11y finding to check the spelling')
  assert(headPages.every((p) => !p.includes('\\')), `head/a11y pages must be forward-slashed, got ${JSON.stringify(headPages)}`)
  assert(headPages.every((p) => p === 'docs/a.html'), `head/a11y pages must match the other modules' spelling, got ${JSON.stringify(headPages)}`)
}

// ---------------------------------------------------------------------------
// 6. Sorting must not change WHICH pages are audited, only their order.
// ---------------------------------------------------------------------------
{
  const files = {}
  const names = []
  for (let i = 0; i < 12; i += 1) {
    const n = `n${String(i).padStart(2, '0')}.html`
    names.push(n)
    files[n] = PAGE('en', '<link rel="canonical" href="https://example.com/">')
  }
  const a = tree(files, names)
  const b = tree(files, [...names].reverse())
  const ra = await runAudit(a, { cwd: a })
  const rb = await runAudit(b, { cwd: b })
  assert(ra.pagesChecked === 12 && rb.pagesChecked === 12, `both walks must audit all 12 pages, got ${ra.pagesChecked} and ${rb.pagesChecked}`)
  assert(seq(ra) === seq(rb), 'membership and order must both be stable')
}

// ---------------------------------------------------------------------------
// 7. The walk normalizes a HOSTILE directory order. This is the leg that
//    actually exercises the sort: every filesystem in CI may happen to return
//    sorted entries, so a creation-order test alone would assert the law
//    without ever testing it. Injecting a reversed readdir proves the walk
//    sorts rather than inherits.
// ---------------------------------------------------------------------------
{
  const files = {}
  const names = []
  for (let i = 0; i < 8; i += 1) {
    const n = `p${String(i).padStart(2, '0')}.html`
    names.push(n)
    files[n] = PAGE('en', '<link rel="canonical" href="https://example.com/">')
  }
  const d = tree(files, names)
  // Reversed, and nested, so the recursion is covered too.
  const reversed = (dir) => readdirSync(dir).slice().reverse()
  const got = walkHtml(d, reversed).map((p) => p.slice(d.length).replace(/^[\\/]/, ''))
  assert(got.join(',') === [...got].sort().join(','), `walkHtml must sort a reversed readdir, got ${got.join(',')}`)
  assert(got.length === 8, `walkHtml must still return every page under a reversed readdir, got ${got.length}`)

  const txt = { 'a.md': '# A', 'b.md': '# B', 'c.md': '# C' }
  const td = tree(txt, ['a.md', 'b.md', 'c.md'])
  const gotText = walkText(td, undefined, reversed).map((p) => p.slice(td.length).replace(/^[\\/]/, ''))
  assert(gotText.join(',') === 'a.md,b.md,c.md', `walkText must sort a reversed readdir, got ${gotText.join(',')}`)
}

// ---------------------------------------------------------------------------
// 8. Nested directories sort as whole paths, not per-directory. `docs/z.html`
//    must follow `docs/a.html` and both must follow `about.html` regardless of
//    how the recursion interleaved.
// ---------------------------------------------------------------------------
{
  const files = {
    'about.html': PAGE('en', '<link rel="canonical" href="https://example.com/about">'),
    'docs/z.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/z">'),
    'docs/a.html': PAGE('en', '<link rel="canonical" href="https://example.com/docs/a">'),
    'zebra.html': PAGE('en', '<link rel="canonical" href="https://example.com/zebra">'),
  }
  const d = tree(files, ['zebra.html', 'docs/z.html', 'docs/a.html', 'about.html'])
  const reversed = (dir) => readdirSync(dir).slice().reverse()
  const got = walkHtml(d, reversed).map((p) => p.slice(d.length))
  const expected = [...got].sort()
  assert(got.join(',') === expected.join(','), `nested paths must sort as whole paths, got ${got.join(',')}`)
  assert(got[0].endsWith('about.html'), `about.html must sort first, got ${got[0]}`)
  assert(got[got.length - 1].endsWith('zebra.html'), `zebra.html must sort last, got ${got[got.length - 1]}`)
}

for (const d of dirs) rmSync(d, { recursive: true, force: true })

if (fails.length) {
  console.error('determinism: FAIL')
  for (const f of fails) console.error(`  - ${f}`)
  process.exit(1)
}
console.log('determinism: PASS (sorted walks, identical finding sequence across creation orders, per-page i18n host, normalized page separators)')
