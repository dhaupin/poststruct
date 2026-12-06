// test/prose-pack-run.mjs - the default prose pack, run for real.
//
// The pack is armed through the config the way a consumer arms it, the audit
// walks a real temp tree, and every check is proven to fire and to stay quiet.
// No mocks: collectPacks loads packs/public/prose from disk.
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAudit } from '../src/index.mjs'

const fail = (m) => { console.error(`FAIL prose-pack: ${m}`); process.exit(1) }
const PACK = new URL('../packs/public/prose', import.meta.url).pathname
const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ps-prose-')); dirs.push(d); return d }
const write = (d, p, body) => { const full = join(d, p); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, body) }
const HTML = (prose) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fixture Page Title Here</title><meta name="description" content="A fixture description that sits inside the seventy to one hundred and sixty five character band so it does not warn."><link rel="canonical" href="https://example.com/"></head><body><a href="#main">Skip</a><main id="main"><h1>Fixture</h1><p>${prose}</p></main></body></html>`
const tree = (prose, checks) => {
  const d = tmp()
  write(d, 'dist/index.html', HTML(prose))
  write(d, 'poststruct.config.json', JSON.stringify({ packs: [PACK], ...(checks ? { checks } : {}) }))
  return d
}
const ids = (r, level) => r.findings.filter((x) => x.level === level).map((x) => x.id)

try {
  // Clean prose is silent: no pack finding at all.
  {
    const d = tree('Plain declarative sentences only here.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    const pack = r.findings.filter((x) => x.id.startsWith('prose/'))
    if (pack.length) fail(`clean prose must be silent, got ${JSON.stringify(pack)}`)
  }
  // An emoji FAILs.
  {
    const d = tree('Ship the thing \u{1F680} today.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    if (!ids(r, 'fail').includes('prose/no-emoji')) fail('an emoji must FAIL prose/no-emoji')
  }
  // A text-presentation symbol is not an emoji: (c) and (r) stay silent.
  {
    const d = tree('Copyright \u00a9 2026 Example. Registered \u00ae mark.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    if (ids(r, 'fail').includes('prose/no-emoji')) fail('(c) and (r) must not read as emoji')
  }
  // The extended cliche lexicon WARNs.
  {
    const d = tree('Our seamless platform will leverage your data.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    const hits = r.findings.filter((x) => x.id === 'prose/ai-cliche')
    if (hits.length !== 2) fail(`seamless + leverage must each WARN ai-cliche, got ${hits.length}`)
  }
  // Shouting: a caps run and an exclamation run both WARN; a lone acronym does not.
  {
    const d = tree('READ THIS NOW and act!!')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    if (!ids(r, 'warn').includes('prose/shout-caps')) fail('caps run + exclamation run must WARN shout-caps')
    const d2 = tree('The JSON API returns HTML.')
    const r2 = await runAudit(join(d2, 'dist'), { cwd: d2 })
    if (ids(r2, 'warn').includes('prose/shout-caps')) fail('adjacent acronyms (JSON API) must not read as shouts')
  }
  // Straight double quotes WARN; a straight apostrophe is left alone.
  {
    const d = tree('He said "hello" and it\'s fine.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    const q = r.findings.filter((x) => x.id === 'prose/straight-quotes')
    if (q.length !== 1) fail(`a straight double quote must WARN once, got ${q.length}`)
    const d2 = tree("It's a straight apostrophe only.")
    const r2 = await runAudit(join(d2, 'dist'), { cwd: d2 })
    if (ids(r2, 'warn').includes('prose/straight-quotes')) fail('a straight apostrophe must not fire straight-quotes')
  }
  // Filler words are counted per document.
  {
    const d = tree('This is very good and really quite fine.')
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    const f = r.findings.filter((x) => x.id === 'prose/filler-word')
    if (!f.length) fail('filler words must WARN')
    if (!f.every((x) => typeof x.count === 'number' && x.count >= 1)) fail('filler findings must carry a count')
  }
  // The namespaced id is tunable: a config can demote the FAIL to a WARN.
  {
    const d = tree('Ship it \u{1F680}', { 'prose/no-emoji': 'warn' })
    const r = await runAudit(join(d, 'dist'), { cwd: d })
    if (ids(r, 'fail').includes('prose/no-emoji')) fail('a config override must demote prose/no-emoji')
    if (!ids(r, 'warn').includes('prose/no-emoji')) fail('the demoted finding must still be reported as a warn')
  }
  // Determinism: two runs over one tree are byte-identical.
  {
    const d = tree('Our seamless platform will leverage your data \u{1F680}.')
    const a = await runAudit(join(d, 'dist'), { cwd: d })
    const b = await runAudit(join(d, 'dist'), { cwd: d })
    if (JSON.stringify(a.findings) !== JSON.stringify(b.findings)) fail('two runs must be byte-identical')
  }
  console.log('prose-pack self-test: no-emoji + ai-cliche + shout-caps + straight-quotes + filler-word + override + determinism - PASS')
} finally {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
}
