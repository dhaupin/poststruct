// test/cli-run.mjs - the argv parser is a real contract (issue#7 B2: a valued
// flag's value was once silently fed into dirArg). This drives the real binary
// and pins: the dir is still found alongside valued flags on either side, a
// valued flag with no value refuses with exit 2, and --check-external rides
// without opening a socket when the fixture's only external link is reachable
// by the injected cache (here: a prewarmed cache file, so no network at all).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const fail = (m) => { console.error(`FAIL cli: ${m}`); process.exit(1) }
const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ps-cli-')); dirs.push(d); return d }

// Runs the binary, returns { code, out }. Never throws on a non-zero exit.
// `cwd` matters for the config legs: the CLI reads poststruct.config.json from
// the working directory, which is where a tree runs it from.
const CLI = resolve('bin/cli.mjs')
function run(args, opts = {}) {
  try {
    const out = execFileSync('node', [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: opts.cwd })
    return { code: 0, out }
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` }
  }
}

try {
  // The dir is found whether it sits before or after a valued flag, and the
  // flag's value is never mistaken for it.
  const a = run(['audit', 'test/fixtures/bad', '--module', 'links'])
  if (!/2 baked page\(s\)/.test(a.out)) fail(`dir after --module value: got "${a.out.trim()}"`)
  const b = run(['audit', '--module', 'links', 'test/fixtures/bad'])
  if (!/2 baked page\(s\)/.test(b.out)) fail(`dir before --module value: got "${b.out.trim()}"`)

  // A valued flag with no value refuses loudly with the usage exit code.
  const c = run(['audit', 'test/fixtures/good', '--external-timeout'])
  if (c.code !== 2) fail(`missing flag value must exit 2, got ${c.code}`)
  if (!/--external-timeout needs a value/.test(c.out)) fail(`refusal must name the flag, got "${c.out.trim()}"`)

  // --check-external reads the cache and opens no socket: the good fixture's
  // only external URL is prewarmed as reachable, so the run resolves offline.
  const cache = join(tmp(), 'cache.json')
  writeFileSync(cache, JSON.stringify({ schema: 1, entries: { 'https://example.com': { status: 200, ok: true, finalUrl: 'https://example.com', checkedAt: Date.now() } } }))
  const d = run(['audit', 'test/fixtures/good', '--check-external', '--external-cache', cache])
  if (d.code !== 0) fail(`cached external run must be clean, got ${d.code}: ${d.out.trim()}`)
  if (!/external 1 url\(s\) \(1 cached, 0 broken\)/.test(d.out)) fail(`expected a cached external summary, got "${d.out.trim()}"`)

  // The SSRF guard rides the CLI too, network-free: a page whose only external
  // link names a private host is refused before any socket, reported as a
  // WARN, and counted as blocked - not checked. (A private-only page never
  // opens a socket, so this stays hermetic.)
  const priv = tmp()
  writeFileSync(join(priv, 'index.html'), '<html><head><title>t</title></head><body><a href="http://169.254.169.254/latest/meta-data/">x</a></body></html>')
  const e = run(['audit', priv, '--check-external'])
  if (!/1 blocked/.test(e.out)) fail(`a private host must report as blocked, got "${e.out.trim()}"`)
  if (!/169\.254\.169\.254.*refused:.*SSRF guard/.test(e.out)) fail(`a blocked host must WARN by name, got "${e.out.trim()}"`)

  // --max-warnings is the CI budget. A pack ships its taste rules at warn so a
  // first run reports instead of refusing; a tree that has cleaned up says
  // "zero now" here and the lane goes red on the next regression. The fixture
  // is the clean one minus its JSON-LD: exactly one warn, no fails, so the
  // budget is the only thing that can decide the exit.
  const warns = tmp()
  for (const f of ['index.html', 'sitemap.xml', 'robots.txt', '404.html', '_redirects']) {
    copyFileSync(join('test', 'fixtures', 'good', f), join(warns, f))
  }
  mkdirSync(join(warns, 'about'), { recursive: true })
  copyFileSync(join('test', 'fixtures', 'good', 'about', 'index.html'), join(warns, 'about', 'index.html'))
  const page = readFileSync(join(warns, 'index.html'), 'utf8')
  writeFileSync(join(warns, 'index.html'), page.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''))
  const warnOnly = run(['audit', warns])
  if (warnOnly.code !== 0) fail(`a warns-only tree must exit 0 with no budget, got ${warnOnly.code}: ${warnOnly.out.trim()}`)
  if (!/WARN index.html: no JSON-LD structured data/.test(warnOnly.out)) fail(`the fixture must warn about the missing JSON-LD, got "${warnOnly.out.trim()}"`)
  const underBudget = run(['audit', warns, '--max-warnings', '0'])
  if (underBudget.code !== 1) fail(`--max-warnings 0 must refuse a tree with 1 warn, got ${underBudget.code}`)
  if (!/1 warning\(s\) over the --max-warnings budget of 0/.test(underBudget.out)) fail(`the refusal must name the count and budget, got "${underBudget.out.trim()}"`)
  const atBudget = run(['audit', warns, '--max-warnings', '1'])
  if (atBudget.code !== 0) fail(`--max-warnings 1 must accept exactly 1 warn, got ${atBudget.code}: ${atBudget.out.trim()}`)
  // A budget never rescues a fail: the physics rules still gate on their own.
  const generous = run(['audit', 'test/fixtures/bad', '--max-warnings', '999'])
  if (generous.code !== 1) fail(`a generous budget must not rescue a failing tree, got ${generous.code}`)
  // And it is a number, refused by name rather than coerced.
  const junk = run(['audit', warns, '--max-warnings', 'abc'])
  if (junk.code !== 2) fail(`a non-numeric budget must exit 2, got ${junk.code}`)
  if (!/--max-warnings needs a non-negative integer, got "abc"/.test(junk.out)) fail(`the refusal must name the flag and value, got "${junk.out.trim()}"`)
  // The JSON face carries the verdict, so a CI reads `ok` instead of recounting.
  const asJson = JSON.parse(run(['audit', warns, '--max-warnings', '0', '--json']).out)
  if (asJson.ok !== false || asJson.maxWarnings !== 0 || asJson.counts.warn !== 1) fail(`--json must carry ok/maxWarnings/counts, got ${JSON.stringify({ ok: asJson.ok, maxWarnings: asJson.maxWarnings, counts: asJson.counts })}`)

  // The budget is the tree's, declared once (coreforge #206). The shell's
  // shipped leg reads maxWarnings from the same config, so a tree with a
  // backlog has one number in one place instead of ordering its gates around
  // whichever one refuses first.
  writeFileSync(join(warns, 'poststruct.config.json'), JSON.stringify({ maxWarnings: 0 }, null, 2))
  const fromConfig = run(['audit', '.'], { cwd: warns })
  if (fromConfig.code !== 1) fail(`a config budget of 0 must refuse a tree with 1 warn, got ${fromConfig.code}: ${fromConfig.out.trim()}`)
  if (!/1 warning\(s\) over the --max-warnings budget of 0/.test(fromConfig.out)) fail(`the config budget must reach the refusal, got "${fromConfig.out.trim()}"`)
  const flagWins = run(['audit', '.', '--max-warnings', '1'], { cwd: warns })
  if (flagWins.code !== 0) fail(`the flag must override the config budget, got ${flagWins.code}: ${flagWins.out.trim()}`)
  const jsonConfig = JSON.parse(run(['audit', '.', '--json'], { cwd: warns }).out)
  if (jsonConfig.maxWarnings !== 0) fail(`--json must carry the config budget, got ${JSON.stringify(jsonConfig.maxWarnings)}`)
  // A string would read as truthy and quietly arm a budget nobody declared.
  writeFileSync(join(warns, 'poststruct.config.json'), JSON.stringify({ maxWarnings: '34' }, null, 2))
  const badShape = run(['audit', '.'], { cwd: warns })
  if (badShape.code !== 2) fail(`a non-integer config budget must exit 2, got ${badShape.code}: ${badShape.out.trim()}`)
  if (!/maxWarnings must be a non-negative integer \(got "34"\)/.test(badShape.out)) fail(`the refusal must name the field and value, got "${badShape.out.trim()}"`)
  rmSync(join(warns, 'poststruct.config.json'))

  console.log('cli self-test: dir-vs-value + missing-value refusal + cached external run + ssrf-block + max-warnings flag and config budget - PASS')
} finally {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
}
