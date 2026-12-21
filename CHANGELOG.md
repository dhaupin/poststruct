# Changelog

All notable changes to poststruct will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.7.0] - 2026-12-21

### Added: `audit` takes every dir a monorepo builds (poststruct#171)

- `poststruct audit [dir ...]` audits every dir it is given: one readout line per dir, then a total across them, and the exit code is the whole run's verdict. Before this the parser used `find` for the target, so `audit dist packages/*/dist` reported the first site's verdict as if it covered the tree. A named dir that is not there refuses with exit 2 (it was previously dropped just as quietly when it was not first).
- `--workspaces` audits the config's dir (default `dist`) plus every `package.json` workspace's `dist/` or `web/dist/` that exists. A workspace with no build is skipped rather than refused, because a package that ships no site is the normal case in a mixed tree; a tree with no built site at all refuses, and combining it with a named dir refuses rather than guessing.
- `--json` gains `roots: [{ dir, pagesChecked, sitemapLocs, counts, ok, findings, external? }]`. The top-level fields stay the whole-tree totals, so a single-dir caller reads exactly the 1.6 shape and `schema` stays 1.
- Tests: `test/monorepo-run.mjs` (wired into `npm test`) drives the real binary over the real fixtures and a temp monorepo - two dirs, a missing dir, the unchanged single-dir readout, the JSON roots array, `--workspaces` skipping a workspace with no build, and both refusals.

### Changed: the shell is coreforge 1.7.0, and its CLI reference moved to `shell-cli/`

- `coreforge update` took 1.6.0 -> 1.7.0. The shell's CLI reference no longer claims `cli/` - that path is this tree's own page - so it ships at `docs/shell-cli.md` (`shell-cli/`), and `docs/cli.md` links to it.
- `docs/shell-cli.md` carries `version: 1.6.0` because this tree's frontmatter gate requires it on every docs page; the shell's template does not ship that field yet (coreforge 1.7.1 item).
- `docs/theme.md` took the shell's new wording; the site-side difference was a stale `version:` line.
- Receipts: `npm run check` green - battery, docs frontmatter/links/style, prestruct pins, `sync:check`.

## [1.6.1] - 2026-12-20

### Fixed: the same pack dir named twice refused as a collision with itself

A host that arms a pack itself and a config that also names it handed the loader one pack and got

```
poststruct: pack name "prose" collides: path:node_modules/poststruct/packs/public/prose and path:node_modules/poststruct/packs/public/prose
```

- The refusal exists for a reason: SPEC 4 says two packs with one NAME from different dirs is a conflict the caller resolves, never a silent dedupe. But the same directory twice is one pack, and a refusal that compares a path to itself reads as a tree defect that is not there.
- `collectPacks` (the audit side) and `discoverPacks` (the campaign runner) dedupe by resolved path before loading, symlinks resolved, so an alias and a relative path to the same dir agree. A shared name at different dirs still refuses.
- Found by coreforge's `check-shipped`, which arms the prose pack the tree's own `poststruct.config.json` already lists: every adopter whose config named the pack had `SHIPPED: FAIL (poststruct refused the baked tree)` on a baked tree with nothing wrong with it.
- Receipts: `npm test` green; `test/packs-run.mjs` +2 (the same dir absolute and by relative spec loads once; the different-dir collision still refuses).

## [1.6.0] - 2026-12-14

### Added: `maxWarnings` in the config, so the budget has one home

`--max-warnings` was a command-line number, which meant a tree that wanted its voice rules to gate had to repeat it in every lane, and a shell driving this audit had to pass its own. Two readers, one backlog, and the number living wherever it was last typed.

The budget is now a config field (`maxWarnings: 0`), so the tree declares its ratchet once and every reader sees the same number: coreforge's shipped leg reads it from `poststruct.config.json` (coreforge #206) and this CLI reads it here. The flag still wins when both are set, a tree with neither keeps today's unlimited default, and a value that is not a non-negative integer refuses by name instead of reading as truthy.

### Changed: the shell is coreforge 1.5.1

- `coreforge update` took 1.1.6 -> 1.5.1 in one pass: the current docs shell, the resolved theme pack, `docs/assets/site.css` as the site's own seam, `docs/theme.md`, and the shell's CLI reference (the site's own `docs/cli.md` keeps the `cli/` permalink).
- The 1.5 entry points import site-owned page registries that `update` cannot seed, so `web/src/pages/routes.jsx` (this site's eight routes), `pages/layout.jsx`, `pages/shell.jsx`, `pages/nav.js`, `pages/seo.js` and `web/src/pages.css` are authored here.
- `site.config.js` gains the keys 1.5 expects at their documented defaults.
- **`web/src/styles.css` is the shell's layout layer again.** The site's copy was a stamped 1.1 file that carried its own token block; in 1.5 the tokens live in `themes/active.css`, generated from `theme.pack`. A selector diff against the new file showed the only site-only selectors were `:root` and the golden/jade/bestiary presets - all of them now in the generated pack - so nothing was lost by taking the shell's file.
- **The sitemap declares all eight pages.** `site.config.routes` listed three, so five real pages never reached the sitemap; each is declared with the title and description its page already sets.\n- **`docs/packs.md` names the banned words as literals.** The cliche table listed them as plain prose, which the docs-style gate reads as usage; inline code is the form the gate treats as data.\n- Receipts: census `forked` -> `template`, `doctor` 23 gates 0 fails, build PASS, battery all pass.

### Fixed

#### The release lane survives a stale CDN edge

The v1.5.0 cut published cleanly and then failed twice downstream: `release` could not attach the served tarball, and `verify` judged the missing asset. The cause was not npm - the packument named 1.5.0 within a minute, and the tarball URL returned 200 the moment a cache-busting query was added. The CDN edge had cached the 404 it saw during propagation, and the lane's 60-attempt poll spent five minutes asking the same cached URL.

`attach the served tarball` now falls back to the packument's own `dist.tarball` with a cache-buster when `npm pack` fails, and attaches the result only if its sha512 matches `dist.integrity`. The asset stays byte-identical to what npm serves - the integrity check is the guarantee, not the transport - and a stale edge no longer costs a red release.

## [1.5.0] - 2026-12-08

### Added

#### `--max-warnings`, so the voice half can gate

A pack ships its taste rules at `warn` on purpose: the first run should report a site's backlog instead of refusing the build. That left no way to say "and hold it there" - the exit code only ever answered to FAILs, so `filler-word` and `code-residue` could accumulate forever behind a green check.

`poststruct audit <dir> --max-warnings <n>` closes that. The exit is `1` when the warn count exceeds `n`, the refusal names both numbers, and an unset budget keeps the old behavior exactly. `--json` carries the verdict (`ok`) and the budget (`maxWarnings`, `null` when unset), so a lane reads the answer instead of recounting findings. A budget never rescues a FAIL: a tree with one fail exits 1 whatever `n` says. The flag is pinned by five fixtures in `test/cli-run.mjs`, including the warns-only tree that passes unbudgeted and refuses at `0`.

#### The dogfood runs in CI

`npm run dogfood` audits poststruct's own baked site with the prose pack armed and `--max-warnings 0`, and the `test` lane runs it on every pull request. Poststruct's own pages had sixteen warnings when the pass was first pointed at them; they now audit clean, and a rule that regresses on the tool's own site fails before it can reach a consumer's build.

### Changed

#### The landing copy cleared its own ledger

The first dogfood run found the tool's own site failing its own voice rules: seven `actually`, one `just`, a source filename in prose, and a bare `npm install` command. All four classes are fixed in the copy, and the two page descriptions that sat under the 70-character floor were rewritten, the og:image now carries its dims, and the shell gained the skip link the a11y module asks of everyone else.

## [1.4.1] - 2026-12-06

### Fixed

#### The extractor no longer invents the defects it looks for

The flagship dogfood caught this within minutes of 1.4.0. A prerendered React page reported six spaces before punctuation, and all six were markup: every tag became a space, so `</span>,` read as a gap before the comma, and React's `<!-- -->` text separator read as one in `file<!-- -->.`. A nav link and the `h1` that names the same page read as a repeated word, and `ink ink-soft` read as one too.

HTML extraction now maps a block boundary to a break, an inline tag and a comment to nothing, and a `code` element to a single token so the punctuation around it keeps its place. `language/repeated-word` compares within a line and refuses a hyphenated compound. Four fixtures pin the quiet cases, and two pin the real ones: a genuine space before a comma and a genuine stutter still fire.

## [1.4.0] - 2026-12-06

### Added

#### The `prose` pack, the default voice

`packs/public/prose` is the pack a site arms on day one: `prose/no-emoji` (FAIL), `prose/ai-cliche` (an extended model-tell lexicon), `prose/shout-caps` (three caps words in a row, or `!!`), `prose/straight-quotes` (double quotes only; apostrophes are left alone), and `prose/filler-word` (a counted intensifier ledger). Core keeps the physics; the pack keeps the taste. Every id is namespaced, so a config `checks` entry demotes or promotes one rule without forking the pack. `test/prose-pack-run.mjs` arms it through a real config over a real temp tree and proves each rule fires, stays quiet, and is tunable.


#### The language module reads the rendered body, not only the source

- **Six new rules**, each with a fixture that breaks it:
  - `language/markup-leak` (FAIL) refuses template or comment syntax in rendered text: `-->`, `<!--`, `${`, `{{`/`}}`, `<%`/`%>`, `]]>`. This is the shape of the coreforge 1.2.0 leak, where a head comment injected before the first literal `</head>` closed the original early and spilled `by vite.config.js. Site-owned: ... -->` into the body. A metadata audit passes that page; a prose audit now fails it.
  - `language/code-residue` (WARN) names a source filename, an npm command, `process.env`, a TODO, or an arrow function in a sentence.
  - `language/repeated-word` (WARN) and `language/space-before-punct` (WARN) catch typos a reader stumbles on.
  - `language/script-mismatch` (WARN) catches a Latin-script `lang` page carrying a run of Cyrillic, Hebrew, Arabic, CJK, or Hangul text (a paste, not a quotation).
  - `language/straight-quote` is silent until `language.curlyQuotes: true`, because quote style is taste, and the config refuses a non-boolean value rather than reading `"true"` as armed.
- **ERB is unreachable in HTML and markdown prose by construction.** `proseOf` strips `<[^>]+>` as a tag, so `<% erb %>` never reaches the rule there; it is caught in the plain-text and YAML/JSON profiles, and the test says so rather than pretending otherwise.

## [1.3.2] - 2026-12-04

### Changed

- **Adopted the coreforge 1.1.4 shell.** `site.config.js` is the one identity source; `coreforge sync` derives the engine configs, webmanifest, and Jekyll config. The SSR config is the import adapter; the landing shell, nav/footer, paint-scheme presets, and docs layout are the shell's. Docs permalinks are baseurl-relative, matching the shell's docs lane.

### Changed (2026-12-02)

- **The docs lane and the README moved to the pins the tree actually carries.** `scripts/build-docs.sh`, `docs/ci.md`, `docs/playbooks.md`, and `docs/freestruct.config.yml` now name `freestruct@1.5.0` (the lane's `freestruct-version`), not the retired 1.2.0; `docs/ci.md` also spells the real Jekyll output (`docs/_site`) instead of `dist`. The README's packstruct claims follow the tree: `1.1.3` (was `1.0.0`), the committed pack ledger's 24 rows (was 22), and the conformance lane's 10/10 cases (was 8/8). The CI comment in `test.yml` names the exact pins it resolves.

- **The `eyestruct` devDependency moves to 1.4.0.** The eye packs and the shape runs now exercise the current cut (the session-canon release). 1.4.0 is additive, so the existing canon and the refusal surface are unchanged, and the lockfile resolves the exact pin.

- **Agent time is a house rule.** `AGENTS.md` carries the maintainer policy near the top: stop when done, stop when stuck, spend budget on understanding, leave the trail. It is prose policy, not a battery check (railyard#125).

## [1.3.1] - 2026-12-02

This cut folds the 1.3.0 arc: that version was never tagged or published, so its determinism fix ships in this tarball. The npm line moves 1.2.0 to 1.3.1.

### Fixed: valid markup no longer fails

Every module read HTML attributes with its own regex, and each regex assumed one
spelling: double quotes, lowercase attribute names, `rel` written before `href`.
A page that wrote `rel='canonical'`, or `<META NAME="description">`, was reported
as MISSING the thing it plainly had. These were false FAILs on legal input,
which is the worst failure mode a linter has - it does not just miss a bug, it
teaches the reader to skim past the FAIL column.

There is now one attribute reader in `src/core.mjs` (`attrs`, `attr`, `hasAttr`,
`relTokens`, `findTags`) and every module reads through it. Handled everywhere:

| Spelling | Was | Now |
| --- | --- | --- |
| `rel='canonical'` (single quotes) | `head/canonical-missing` FAIL | read |
| `<LINK REL=...>` (uppercase) | `head/canonical-missing` FAIL | read |
| `<link href=... rel=canonical>` (order) | `head/canonical-missing` FAIL | read |
| `href=https://e.com/` (unquoted) | not matched | read, trailing slash intact |
| `rel="canonical alternate"` (token list) | not matched | read |
| `<meta name='description'>` | `head/description-missing` FAIL | read |

Two false negatives fell out of the same seam and are fixed too: `data-alt` was
accepted as `alt` (any attribute merely *containing* the name counted), and an
unquoted `href` was never extracted at all.

**Empty frontmatter blocks are valid.** `---` immediately followed by `---` is
what Jekyll, Eleventy, and Hugo emit for a file with no keys. `splitFrontmatter`
required a newline between the delimiters, so the block read as "no frontmatter"
and the delimiters were then graded as prose - two false FAILs
(`language/frontmatter-unparsed` and `frontmatter/block-missing`) on a legal
file. An unterminated block still reports as malformed.

**A wrong-shaped config refuses by name instead of crashing.** `scope.is404`
must be a function, `scope.skip` an array of globs, `language.bannedTerms` an
array, `checks` an object, and `language.textDirs` directories that exist. Each
was a raw `TypeError` or `ENOTDIR` carrying an absolute temp path, which reads
as a tool bug rather than a config mistake. `checks: "off"` was iterated
character by character and reported `checks['0'] is 'o'`.

**Also fixed:** the feeds walk is sorted (the same determinism law as every
other walk, missed in one file), and `auditSite`'s unused `expectedLocs`
parameter is gone.

New battery leg `test/valid-markup-run.mjs` pins the spelling matrix and the
negative legs - `data-alt` still is not `alt`, a whitespace-only alt is still a
slip, an unterminated block is still malformed - so tolerance can never be
satisfied by going blind.

### Fixed: the audit is now a pure function of tree content

`walkHtml` and `walkText` inherited `readdirSync` order, which is not sorted.
ext4 returns hash order, so page order - and therefore finding order - depended
on the filesystem the build landed on. That much was cosmetic. Checking it
found a worse bug in the same seam.

**`i18n` could return a different verdict for the same tree.** It inferred the
tree's canonical host from the *first* canonical link in walk order, then judged
every page's hreflang edges against it. So on a tree where two pages disagree
about their host - a real misconfiguration - one walk order reported the broken
hreflang and the other silently discarded it:

```
aaa first -> []
zzz first -> ["zzz.html:i18n/hreflang-orphan"]
```

Each page is now judged against its **own** canonical host, falling back to a
tree host derived from the lexicographically first canonical host (content, not
walk order) only when a page declares none. Both orders now report the orphan.

Both walks sort explicitly. The sort is plain lexicographic rather than
`localeCompare`, which varies with the host's ICU data and would trade one
machine-dependence for another.

`loadPage` now forward-slashes `page`. `relative()` yields backslashes on
Windows, and every other module already normalized, so `head/*` and `a11y/*`
findings spelled a nested page differently from `i18n`, `links`, `feeds`, and
`external` on the same run. No-op on POSIX.

**This is a minor, not a patch**, because finding order moves in every
consumer's output. Counts, membership, and exit codes are unchanged; the
sequence is not.

`test/determinism-run.mjs` pins all of it. Two of its legs inject a reversed
`readdir` rather than relying on creation order, because every filesystem
reachable from CI happens to sort - a creation-order test alone would assert
the law without exercising it, and did: removing the sort left the suite green
until the injection legs were added. Both fixes are mutation-proven; the
`loadPage` leg is not, and says so in the file, because on Linux it is a no-op.


### Added: `vite-react-spa-shapes`, the SPA dist pack (poststruct#97)

A `vite build` dist inverts the usual audit question. Every other shape pack
judges pages that exist; an SPA serves one index.html for N URLs and boots by
fetching hashed assets that index.html names. So the faults live in the
reference between the shell and the files beside it, which is why the prerender
packs cannot see them.

Five checks, each a real failure mode rather than a style opinion:

- `vite/asset-unresolved` - the shell names `/assets/index-a1b2c3.js` and the
  tree does not carry it. This is the silent one: the HTML is valid, the server
  returns 200, and the visitor gets a white screen. Hash drift is the usual
  cause, a deploy that uploaded the new shell beside the old assets.
- `vite/dev-token` - a development literal survived the build: a localhost
  origin, a `/src/*.tsx` entry, a Vite dev-server client path, or an
  unsubstituted `import.meta.env` reference. The artifact is not what the build
  produced.
- `vite/mount-ambiguous` - a shell needs exactly one mount and exactly one
  module entry. Two roots fight over the DOM; two entries execute the bundle
  twice. Both appear when a template is concatenated instead of replaced.
- `vite/canonical-route-absent` - an SPA cannot honestly claim per-route
  canonicals from one file, so the pack dockets BOUNDED unless the repo
  publishes a route list. With one, every route must be a unique absolute path
  and the shell canonical must name a declared route.
- `vite/sourcemap-shipped` - a `*.map` in the shipped tree exposes the source.

Twenty-two test legs, the family shape: the good dist audits clean, every bad
dist hits exactly its own id with no cross-check bleed, and each honest absence
(no tree, empty dist, no shell) dockets BOUNDED rather than passing. Mutation-
checked both directions: silencing the asset comparison and silencing the
two-mount rule each fail the suite by name.

Unarmed, the pack contributes one BOUNDED row to `packs/eye-ledger.json`, so
the ledger stays honest until a consumer arms `VITE_SITE`.

### Fixed: the npm parity gate had no teeth (it passed with the link deleted)

The gate claimed to prove every surface advertises the package on npm, but it
asked only whether *any* of several surfaces carried a link
(`hits.length > 0`). A footer rewrite or a rebrand sweep that drops the link
from the docs layout left the test green, because a nav file still had one.
Measured, not assumed: deleting the npm link from `docs/_layouts/default.html`
and rerunning the old gate gave 3 pass, 0 fail.

The gate is now one predicate over an explicit `REQUIRED` list, so each named
surface is checked on its own, and it resolves all three lawful link shapes to
their real source of truth: the literal URL, `{ site.npm_url }` against
`docs/_config.yml`, and `{ site.title }` against the docs title. A templated
link is only accepted while the value it interpolates names the package.
Two mutation tests prove it bites: a stripped surface is refused, and a link
naming another package is refused.

Measured after the change: clean tree 6 pass / 0 fail, and the same deleted-link
fixture now gives 2 fail. poststruct has no docs/_data/nav.yml, so its required set is the footer and the web nav.

### 2026-11-14 - the npm package link joins every surface (parity pass)

The docs nav already linked npm; the docs footer and the landing nav did not. Both now carry it (the landing nav's "npm link rides after 0.9.0 publishes" placeholder is retired - the package is published). A new `test/npm-parity.test.cjs` proves the docs and landing surfaces link the published `package.json` name, so a rename or a dropped surface reds instead of shipping a package nobody can find. No version bump.

### 2026-11-13 - the release posts were invisible to the SEO pipeline (permalink shape)

Every `docs/discussions/announcing-vX.Y.Z.md` carried a dotted, slashless permalink (`permalink: /discussions/announcing-v1.0.0`). Jekyll reads the `.0` as a file extension, so it emitted the page EXTENSIONLESS on disk; freestruct's page scanner matches only `.html`/`.htm`, so the post was invisible to the entire post-build layer - no sitemap `<loc>`, no og/canonical/JSON-LD - even though it served 200. None of the four posts was in the live sitemap. The trailing-slash form (`permalink: /discussions/announcing-v1.0.0/`) emits `<slug>/index.html` and is seen. All four posts now carry the slash, and the index's stale "staged for the tag" markers on 1.1.0 and 1.2.0 (both on npm) are corrected to their publish dates. A new self-test (`test/post-permalinks-run.mjs`, wired into `npm test`) proves both: every post permalink ends with the slash, and the index lists exactly the post files. Ported from eyestruct (the same bug, fixed there first).

### 2026-11-13 - the /web family matrix (React 19 + Vite 8, prestruct ^1.5.0)

The landing site moves onto the matrix prestruct 1.5.0 published: `react`/`react-dom` `^18.3.1 -> ^19.3.1`, `vite` `^5.4.0 -> ^8.3.7`, `@vitejs/plugin-react` `^4.3.1 -> ^6.3.0`, `prestruct` `^1.3.0 -> ^1.5.0`. The site bakes 8/8 pages with a clean audit on the new matrix.

- **vite 8 is rolldown-based.** `web/vite.config.js` carries `manualChunks` as a FUNCTION (the object form vite <=7 accepted is rejected) and drops `minify: 'esbuild'` (esbuild is unbundled; oxc is the default).
- **The web lane declares a Node floor** (`web/package.json` `engines.node >=20.19`, vite 8's floor). The repo's own battery still runs on Node 18/20; only the site build needs the newer floor.

No version bump; the repo's own landing site, not the shipped surface.

## [1.2.0] - 2026-11-12

### 2026-11-12 - the Dependabot flow lands (railyard#31)

`.github/dependabot.yml` now carries the family flow: a weekly (Monday) pass, grouped minor/patch updates in one pull request, majors alone, and the `github-actions` ecosystem so the SHA-pinned refs move without a hand-edit. npm directories `/`, `/web`. The config header names the family caveat - a tool whose output is committed as canon can have a "minor" release that changes the canon (the eyestruct 1.1.0 overlay case), so a bump arrives as a pull request that runs CI. The shape is proved and guarded on the parent (`dhaupin/creadev` PR #38; `dhaupin/railyard#31`). No version bump.

### 2026-11-12 - the island sees the whole family (interop)

The `/status` family island hand-types its sibling set (`web/src/components/FamilyStatusIsland.jsx`), and the set had drifted: this site listed six members, missing `gamestruct` and `memstruct` - both of which already serve `/status.json` on the family-status@1 dialect. So this page could not render them at all. The island now lists every other family member, and `web/public/_headers` `connect-src` gains the two origins (the reader half: CSP governs `fetch()` before CORS, so an origin the island fetches but the CSP omits is a dark row). The reader-clause guard stays green - it pins the island's `origin:` rows to the served CSP so the two cannot drift silently again.

Found in the family release-readiness pass; the full session (the CSP sweep, the vuln/pack pass, and the railyard ledger drifts) is receipted in the parent (`dhaupin/railyard`, `CHANGELOG.md` + `labs/TASKS.md`). No version bump.


### 2026-11-12 - the staging fast-forward sync (family plumbing)

`staging` is a permanent mirror of `main`, so a merge-commit promotion drifts the two by one every time. This repo carried no sync job, so each promotion needed a manual fast-forward. `.github/workflows/staging-ff-sync.yml` now closes that gap: on every push to `main` it runs `git push origin origin/main:refs/heads/staging` - a fast-forward-only refspec, never a merge, never a force-push, and it fails loudly if `staging` ever moves ahead of `main`. The same canon ships in every family repo (and the coreforge site template). No version bump.

### 2026-11-11 - the mobile nav fits the viewport

Owner report (mobile-first): the header overflowed the phone screen and the burger - the only menu control below 640px - sat off-screen. Measured at 390px (headless probe): `document.scrollWidth` 431 vs `clientWidth` 375, the burger at x=397..431. The right cluster (GitHub icon + paint-scheme select + theme switch + burger) needs ~200px against ~144px free after the wordmark, so the row could not shrink.

- `web/src/styles.css` (the 640px block) - the badge (decorative) hides first, the gaps tighten (`.nav-inner` 22->8px, `.nav-right` 8->4px), and the wordmark may shrink (`.brand { min-width: 0; overflow: hidden; white-space: nowrap }`) so the row always fits; the burger can never land off-screen. Every control is kept.
- Receipts: rebuilt web dist probed at 320/360/375/390/414px - no horizontal overflow at any width, burger on-screen, all controls present; `npm run check` green.

### 2026-11-10 - light mode by default (web + docs)

Owner directive: the family defaults to light. The product sites and docs sites shipped dark-first (a persisted `light` was the opt-in); now light is the first paint and a persisted `dark` theme is the opt-in. Shape: `<html>` pins `data-theme="light"`, the pre-paint bootstrap applies only a persisted `dark`, and the `theme-color` meta flips to the light paper. The CSS token blocks are untouched (the light block is already the second half of one set), so no palette, toggle handler, or gate changed.

- `web/index.html` - `<html data-theme="light">`; bootstrap applies a persisted `dark`; `theme-color` light (`#f4f5ee`).
- `docs/assets/css/style.css` - the dark-only sheet becomes light (`--bg #f4f5ee`; olive accent deepened for contrast). No theme toggle on this layout, so no bootstrap change.
- `web/public/site.webmanifest` - PWA `theme_color`/`background_color` -> light (`#f4f5ee`).
- Receipts: `npm test` 11/11; `npm run check` green; docs-lint clean.


### 2026-11-03 - breadcrumbs on (engine + this site)

Google Search Console showed the family's properties under a breadcrumbs enhancement with 0 results. Recon split the fleet: the docs sites run freestruct (auto BreadcrumbList since 1.1.0); the product sites run prestruct, whose `buildJsonLd()` is site-wide by contract and could never emit a per-route trail. prestruct gained engine-level `breadcrumb: true` (injectMeta owns the route path), and this repo turned the discovery surface on in its configs.

- `docs/freestruct.config.yml` - `breadcrumb: true` (freestruct carries auto BreadcrumbList since 1.1.0).
- `web/ssr.config.js` - `breadcrumb: true` (active once the prestruct engine feature ships).
- Receipts: docs config validates against the pinned engine; docs sync:check PASS where generated.
- No version bump; a discovery-surface opt-in.


### Added

- **The check-profile pack lane is real: `runAudit` now executes a pack's `checks[]`.** The check profile (packstruct SPEC v1, section 3) was declared in the SPEC, `profiles/check.md`, the PRD, and `docs/packs.md`, but nothing ran it: `runAudit` ran only the built-in modules, and the campaign runner only ever called `run(ctx)` verdict packs. An armed check-profile pack was inert, a green light wired to nothing. `src/check-packs.mjs` now realizes the host side: it shape-validates each check (kebab-case id, unique within the pack, a `run(ctx)` returning findings), runs it over a ctx the host owns, and folds the findings into the audit under the pack-namespaced id (`<pack>/<check>`), so config `checks` overrides and `--module packs` both reach them for free. A check reads the tree only through ctx (`ctx.docs` plus `ctx.prose`, `ctx.text`, `ctx.readdir`, `ctx.exists`), never the filesystem directly, so the profile's no-transport boundary holds by construction. The config gains a `packs:` arm (the config-is-the-arm lifecycle the profile declares), and `--module packs` is a valid filter that runs only that lane.
- **First shipped check-profile pack: `voice-negative-echo` (`negative-echo`).** It flags a garden path in Q and A copy: a negative-polarity question answered by a BARE verdict sentence (a lone `Yes.` or `No.`) whose next sentence restates a content word from the question, so the answer reads as taking back what it just said (`Do you only work in Pennsylvania? No. We are based in NW Pennsylvania and work worldwide.`). The fix joins the verdict to its subject (`No, we work with clients worldwide.` form), which never fires. WARN by default, promotable to FAIL through config. Tested through the real `runAudit` path: the old copy flags exactly once under the namespaced id, the fix and the sibling shapes stay silent, and the source prose view is graded too.

### Changed

- **The campaign runner and the status emitter learn the check profile.** `scripts/run-packs.mjs` no longer refuses a committed pack for lacking `run(ctx)` when it declares `checks[]` (it is the audit lane's pack, not the campaign's), so a conforming check-profile pack can ship in `packs/public/` without tripping the campaign. `web/scripts/build-status.mjs` counts a check-profile pack by its declared checks (profile `check`) instead of refusing it for zero ledger rows, while still refusing a campaign pack that has none.
- **The family prestruct floor moves to `^1.3.0`.** `scripts/check-prestruct-pins.cjs` now refuses any declaration below 1.3.0 (the SSRF-guard security round), so every `prestruct` declaration and web lockfile moved with it; the guard's own battery gains the inverse case - the old `^1.2.0` floor now fails.
- **Family devDependency pins advance to the current cuts.** `eyestruct` `1.0.0 -> 1.1.0`, `packstruct` `1.0.0 -> 1.1.0`, and `crashtest` `1.1.0 -> 1.3.0` (all exact, no float). Lockfile re-resolved to match.

### Fixed

- **The `.gitignore` docs block carries the in-tree Jekyll + pagefind products (2026-11-10 sweep, coreforge#48).** Propagated from the coreforge adopter sweep (dhaupin/coreforge#52): a local `bundle exec jekyll build` + pagefind run drops its products beside the source, and the belt-and-suspenders block named only some of them. It now carries `docs/.jekyll-cache/`, `docs/.jekyll-metadata`, `docs/pagefind/`, and `docs/pagefind*`, so a local build leaves no untracked noise. No version bump.

## [1.1.0] - 2026-11-06

The security round since v1.0.0. The opt-in external link lane - the one pass that dials a network - learned to refuse a private host before any socket and to re-check the host on every redirect hop, closing the SSRF primitive in the auditor's only outbound path. The family's docs lane folded into a single reusable workflow and this repo became a thin caller of it. Every fix is battery-pinned.

### Security

- **The external lane refuses private hosts before any socket (SSRF guard).** `--check-external` fetches the URLs a baked tree names, and a baked tree can be attacker-influenced (a CMS field, a scraped page, a dependency's demo HTML). Left open, that made the lane a server-side request forgery primitive: a link to `http://169.254.169.254/...` (cloud metadata), `http://127.0.0.1:<port>/` (a co-located service), or an internal `http://10.0.0.5/` would make the run probe a host the tree's author cannot reach directly, and report the status back in the findings. `src/checks/external.mjs` now classifies each URL's host **literal** and refuses a private, loopback, link-local, unique-local, or otherwise non-public address **before the pool runs** - a network-free, deterministic call. The classifier covers every spelling a parser accepts (dotted quad, bare 32-bit integer, octal, hex, short dotted forms, IPv6, IPv4-mapped IPv6) plus the reserved names `localhost`/`*.local`, so the shorthand encodings a naive four-octet check misses (`2130706433`, `0177.0.0.1`, `0x7f.0.0.1`, `127.1`) are caught too. The v6 side classifies the host the URL parser actually yields, not the input string: `::ffff:127.0.0.1` arrives rewritten as `::ffff:7f00:1`, so a dotted-suffix-only check would miss loopback and RFC1918 carried through the IPv4-mapped (`::ffff:...`), IPv4-translated (`::ffff:0:...`), IPv4-compatible (`::...`), NAT64 (`64:ff9b::/96`), and 6to4 (`2002::/16`) forms - all are resolved to their embedded v4 and refused. A refused URL is a WARN finding (`links/external-blocked`), not a silent skip, and it does not count as `checked`; `--external-allow-private` opts a tree that deliberately links an internal host back into the old behavior. The `--json` `external` block and the CLI summary gain a `blocked` count. A public name that DNS-rebinds to a private address is a separate class (TOCTOU at resolution time) a literal check cannot see; noted, not claimed. Hermetic legs added to `test/external-run.mjs` (classifier table + no-socket refusal + allow-private opt-in) and `test/cli-run.mjs` (a private-only page reports `1 blocked` and WARNs by name, opening no socket).

- **The external lane re-checks the host on EVERY redirect hop (redirect SSRF guard).** The literal guard above checks the URL the lane is handed - not where the server points it. The probe used `redirect: 'follow'`, so a public URL (say `https://attacker.example/`) could answer `302 Location: http://169.254.169.254/latest/meta-data/` and the runtime would open the socket to the metadata IP before the guard ever saw the target, then report the status back in the findings - the same SSRF primitive, reached one hop later. `probe` now follows redirects MANUALLY, one hop at a time (`redirect: 'manual'`), resolving each `Location` against the current hop and re-running `isPrivateHostLiteral` on every hop's host; a hop that lands on a private host is a final refusal (reported by name, never retried, so a retry cannot re-open the socket), and a public->public redirect still resolves to its final answer. `MAX_REDIRECTS` (5) bounds the chain. `test/external-run.mjs` gains a redirect leg (a public->private 302 is refused with the private host named, the target never fetched; a public->public 302 resolves clean; a relative `Location` resolves against the hop).

### The docs-lane consolidation (2026-11-04)

The family built docs from four topologies; the two reusable lanes had drifted (ruby 3.2 vs 3.4, pagefind `latest` scrape vs npm pin). The docs lane is now ONE canonical reusable workflow in `dhaupin/freestruct`, and this repo is a thin caller of it.

- `.github/workflows/docs.yml` calls `dhaupin/freestruct/.github/workflows/docs-lane.yml@22bb7e9b2634d6cdd966963d9e25c7f892577276`, keeping only the trigger, permissions, concurrency, and this repo pins.
- ruby 3.3 (the Gemfile lock); no `crashtest.config.js`, so the dogfood leg stays off.
- No version bump; a workflow consolidation, not a released surface.

### Changed

- **The rename (govstruct PRD 16.5): `flowforge` -> `coreforge`.** Living references to the rig this repo carries now name `coreforge` (comments and docs); the rig itself is renamed, not forked, so nothing behavioral moves. Frozen receipts keep saying `flowforge` (citations like `flowforge#N`, `labs/`, and the rig extraction SHAs in `MANIFEST.md`), because that is what happened.

### Fixed

- **The external lane refuses a bad numeric bound instead of faking a pass.** `--external-concurrency 0` (or a non-numeric value that parsed to `NaN`) spawned zero pool workers, and a non-numeric `--external-retries`/`--external-timeout` skipped the probe loop - either way every external URL read unprobed yet the audit still reported `checked: N, broken: 0`, so a dead link passed. `auditExternal` now throws a usage error (`exit 2`) when `concurrency < 1`, `retries < 0`, or `timeoutMs < 1`; `test/external-run.mjs` pins the refusal.

### Security

- **Pins, never floats (packstruct#69).** Every GitHub Action `uses:` in `.github/workflows/` names a 40-hex commit SHA (tag kept in the trailing comment), never a floating `@v4`/`@v1`. A new guard, `scripts/check-action-pins.cjs`, refuses any floating ref, a branch, or a `docker://` image; it runs as `npm run lint:pins` inside `npm run check` (the `prepublishOnly` gate) and CI, and its own battery (`test/check-action-pins.test.cjs`) proves it bites both ways.

### Fixed

- **The release ladder's `verify` job no longer races `release`.** `verify` now declares `needs: [publish, release]`, so it waits for the GH release object and its attached tarball before judging them. A bare `needs: publish` ran `verify` CONCURRENTLY with `release`: on a fresh cut the registry read replicas had not settled and the asset was not yet attached, so a publish that in fact succeeded failed red and needed a manual re-run (the packstruct 1.1.0 first cut). `verify` still stands alone in verify-only mode (`publish` and `release` both skipped). The propagation poll budgets also widened: the release-attach poll 120s -> 300s, and the registry poll in `scripts/verify-release.cjs` 120s -> 360s. `test/release-verify.test.cjs` pins the dependency so a regression fails by name.

## [1.0.0] - 2026-11-03

### Fixed

- **The expected-set probe no longer parses `npm pack --dry-run --json`.** The phone's npm answers that probe with empty stdout even under `--loglevel=error`, so the ladder's `JSON.parse` failed and read as a capability failure on a clean tree (the `always-auth` warning was a red herring on stderr). The ladder now derives the expected set from a REAL `npm pack` of the checkout, listed by the same `tarList` the served tarball already goes through - the code path the forbidden scan proved works on the phone.

- **The staged publish `.npmrc` no longer writes the deprecated `always-auth` line.** npm >=9 warns `Unknown project config "always-auth"` on it, and that warning reaches the child processes the `prepublishOnly` gate spawns. The staged file is now exactly one line (the `${NPM_TOKEN}` expansion).

- **The release-verify ladder is now dry-run safe.** `npm publish --dry-run` (the phone lane's rehearsal) exports `npm_config_dry_run=true` into the lifecycle env, which suppressed the ladder's nested `npm pack` (no tarball) and `npm install` (nothing installed) - two false failures unrelated to the tree. `scripts/verify-release.cjs` and its leg now strip that variable, so a rehearsal verdict equals a real-publish verdict.

### Changed

- **Changelog + release-notes standardized to the family shape.** `CHANGELOG.md` is now Keep-a-Changelog end to end (a `## [Unreleased]` block over `## [version] - date` sections) and `scripts/release-notes.cjs` is the family's single superset extractor: it reads the KAC heading, still reads the older bare (`## 1.2.0`) and v-prefixed (`## v1.2.0`) forms, closes the version token so `## [1.2.0]` never matches a `## [1.2.0-rc.1]`, and refuses a version with no section by name. One extractor across the family means one release-body shape everywhere.

### Fixed

- **The release ladder no longer races registry propagation, nor false-flags a branch-name `target_commitish`** - both surfaced by the crashtest 1.2.0 live cut. `scripts/verify-release.cjs` polls `dist-tags.latest` **and** the version entry through npm's post-publish propagation window instead of reading once (the first read saw the old `latest`), and the `release` job retries `npm pack <pkg>@<ver>` the same way (it read `ETARGET: no matching version` seconds after publish). The release check now accepts GitHub's `target_commitish` default-branch name and treats only a 40-hex SHA as a commit claim (a branch name is not drift; the tag is the identity). Two pins in the release-verify leg hold both fixes.

### Added
- **The publish lane adopts the family release ladder (eyestruct@4e2b552).** One `publish.yml` with three jobs — `publish` (0.x refused, tag==version gate, `npm publish --provenance` over OIDC; the old `gate` job folds into this step) → `release` (the GH release body extracted from the changelog via `scripts/release-notes.cjs`, refused if empty, plus the served tarball attached as the release asset) → `verify` (`scripts/verify-release.cjs` re-asserts the served tarball's sha512 against the registry integrity, provenance presence, the full pack ladder, the release object's target commit, and the asset's sha512). The `NPM_TOKEN` secret is dropped — the family law is OIDC-only. The pack ladder also runs offline every push (`test/release-verify.test.cjs`). The bin answers `--version` (reads `package.json`), so the ladder's installed-bin probe passes.
- **The `vant-shapes` day-one scope lands in the PRD, with the newer static surfaces folded in (poststruct#8).** The row was drafted in the PRD and then dropped by the v0.2 family-parity rewrite, so the M3 pack had no scope of record. It is restored into the §6.1 catalog (M3, fleet dogfood) with the surfaces vant shipped since the source audit: `models/backup-receipts.json` hygiene (`{ schema: 1, byBrain }`, `at` unix numbers, `artifact` paths that resolve from the models root; a corrupt ledger FAILs, never a fake-empty census), receipt-freshness classes reusing vant's own `lib/backup-staleness.js` boundaries (RECENT / STALE / NEVER), the active-brain watchdog destination posture (a sensitive system prefix or an in-mount destination is a static FAIL), and the kernel-census cross-artifact leg. The same edit restores the `wp-static` row the catalog was also missing (it shipped on disk and in `docs/packs.md`), so the catalog count reads 13.

### Fixed
- **The packs now ride the published tarball (poststruct#79).** `package.json` `files` excluded `packs/`, so `npm pack` shipped zero pack bytes and `npm i poststruct` (and a `github:` dependency, which honours `files` too) installed `{LICENSE, README.md, bin, package.json, src}` with no `node_modules/poststruct/packs/`. The family arms every other verdict by an EXACT npm pin, so the shape packs were committed and green yet undeliverable
  - the decisive blocker on eyestruct#5. `packs/` joins the whitelist (18 -> 41 packed files, all 11 pack dirs present), so a consumer arms `node_modules/poststruct/packs/public/eyestruct-shapes` from the pin. `test/distribution-run.mjs` pins the contract: `files` carries `packs/` and every committed pack dir is delivered. Per-pack scoped packages (`@poststruct/<name>`) remain the M2 destination the PRD names.
- **Four docs prose links carried a trailing slash and 404'd live (poststruct#40).** `docs/what.md` and `docs/why.md` linked `{{ '/about/' | relative_url }}` / `{{ '/checks/' | relative_url }}` / `{{ '/what/' | relative_url }}`, which resolve to `/poststruct/about/` (and friends). Those pages carry `permalink: /about` etc., so Jekyll emits `about.html`, not `about/index.html` - the trailing-slash URL 404s while the bare `/poststruct/about` returns 200. The links were silently broken while `linkCheck: false` suspended the strict gate; re-enabling it (with the freestruct 1.2.0 pin) surfaced them. They now match the nav's proven shape (`{{ '/about' | relative_url }}`, no trailing slash).

### Added
- **The freestruct-shapes og:image base-path check (poststruct#40).** The pack gains `freestruct/og-image-basepath`: a site-local `og:image` / `twitter:image` must resolve under the same origin AND sub-path prefix as the page's `rel=canonical`, derived from the root index canonical. This is the freestruct#45 contract - the join used to ride `site.url` alone, so on a sub-path (`basePath`) install the share card pointed at the domain root, where the preview 404s while the canonical carried the prefix. Cross-origin images stay exempt (a CDN card is a deliberate external asset), and a bare-relative ref (no site path) is skipped. Self-test: good bake 6/6, 8/8 bad bakes exact, plus a sub-path good bake.

### Changed
- **The freestruct pin moves 1.1.0 -> 1.2.0 (poststruct#40).** freestruct 1.2.0 carries both upstream fixes this repo was gated on: #45 (og:image joins site-local srcs through `pageUrlFor`, so it honors `basePath`) and #32 (the strict link checker resolves root-absolute hrefs with basePath awareness). With #32 shipped, the `docs/freestruct.config.yml` `linkCheck: false` suspension is removed - the docs lane's `--strict` link check is back on, so the baseurl'd nav no longer false-fails. `docs.yml`, `scripts/build-docs.sh`, `docs/ci.md`, and `docs/playbooks.md` all move to the 1.2.0 pin.

### Added
- **`prestruct-shapes` gains `prestruct/home-canonical-drift`** (poststruct#40 item 2, the cross-surface home canonical): the home URL `index.html` declares canonical must be the same URL the sitemap's home `<loc>` and the 404 page's `rel=canonical` + `og:url` carry. prestruct#76 made the 404 emit the bare origin (`https://example.com`, no trailing slash) to match index, its `og:url` and the sitemap; before that fix the 404 wrote `siteUrl/` - one home, two URLs. The check reads index's canonical as the reference, then compares the sitemap home loc and the 404 head against it, docketing BOUNDED when neither surface is present (never a fake pass). The per-page `canonical-ogurl-drift` check above covers one page's parity; this covers the cross-surface home URL. Grounded against real prestruct output, not the prose: 1.2.0's `generate404`/`generateSitemap`/`injectMeta` were driven directly and the three surfaces inspected (all bare origin), while 1.1.0's 404 was shown to disagree. Negative test `test/prestruct-shapes-run.mjs` extended: good bake now 5/5, two new bad bakes (`bad-home-404-slash`, `bad-home-sitemap-slash`) hitting exactly the id with no cross-check bleed, and the no-cross-surface BOUNDED case.

- **The `wp-static` pack - the WordPress static-EXPORT consumer shape (poststruct#44, refiled from gistory#26).** Where `wp-seo-shapes` audits a live-install bake for the SEO-plugin/theme collision, `wp-static` audits what a static export (WP2Static / Simply Static class) must have done to the theme head before it is web-facing. Six pure file checks over the committed output, ids in the `wp-static` namespace: `wp-404-noindex-only` (a 404 that inherited the theme head - it must carry `noindex` and no og:/twitter:/canonical reads), `wp-feed-alternate-resolve` (a page-level rss/atom alternate that resolves to no file the export shipped), `wp-rest-discovery-stripped` (the wp-json / RSD / wlwmanifest discovery links surviving the bake although a static tree promises nothing about those endpoints), `wp-generator-tag-honest` (a second generator meta or a non-core value), `wp-pagination-self-canonical` (an exported `/page/N/` whose canonical the exporter rewrote to the site root, de-indexing page 2+), and `wp-emoji-hygiene` (a wp-emoji-release script or duplicated emoji JS src survives, or the `html lang` value was lost). The runner arms the `wpStaticTree` contract (`WP_STATIC_SITE`, defaulting to a nested `wp-static/_site` / `wp-static/dist`, never the repo root); a null or non-WordPress tree dockets one BOUNDED row, never a fabricated pass. Self-test: good export 6/6, 7/7 bad exports exact. Grounded against the WordPress 7.1.4 core head shape and the WP2Static/Simply Static export behavior.

- the Terms + Privacy pages carry a footer crosslink naming the sibling sites that ship the same plain-language legal form (crashtest, eyestruct, monoforge, packstruct), so the family parity is visible to a reader who arrives from any member (crashtest#45, the family tracking issue).

- **The why / what / about pages, both surfaces.** The landing gains three routes (`/why`, `/what`, `/about`) in the nav vocabulary and `web/ssr.config.js`, each a real page in the family voice: the green-build broken-page problem and the "findings that fail, not warn" thesis; the CLI verbs, the check catalog, and the findings contract; who builds it and the MIT provenance. The docs tree grows the matching `docs/why.md`, `docs/what.md`, `docs/about.md`, reachable from the docs nav, and the docs layout gains the shared `.crosslinks` block style. This closes the family-wide gap where no member carried a supporting trio.
- **The docs footer legal + web crosslinks.** The docs footer now links the landing (`https://poststruct.creadev.org/`) plus its terms + privacy surfaces, matching the packstruct/crashtest docs rigs. The landing side already reached the docs (nav `Docs`); the docs side had no pointer back to the site or its legal pages.

### Added
- **The `/packs` surface.** The landing gains a `/packs` route (nav + `web/ssr.config.js` route + sitemap) that reads the check-profile catalog the way eyestruct's does: a hero, the eleven shipped packs in a live table, the four-bucket verdict taxonomy, and the run-the-lane block, crosslinking the family SPEC ([packstruct](https://github.com/dhaupin/packstruct)). The docs `packs.md` page already carried the grammar; this is the product-site face.

### Changed
- **The web tree rides prestruct `^1.2.0`** (was `^1.0.0`), taking the react-router 7 prerender seam fix (prestruct#68) and the `generate404()` head-tag fix (prestruct#33/#34/#42). `web/package-lock.json` re-derived from the registry; the web build re-ran end to end (`Done. 8/8 pages rendered`, audit 0 failures), and the 404 canonical is now the bare origin (`https://poststruct.creadev.org`) instead of the old trailing-slash form.
- **The family table now reads the full family.** `govstruct` joined `FamilyStatusIsland`'s sibling table and the served CSP `connect-src` (both halves of the reader clause in the same round), and the `crashtest` row's page pointer moved `/dashboard` -> `/status` (the family status left crashtest's dashboard for its own route). `test/status.test.cjs` still pins the CSP-superset invariant, so the two halves cannot drift apart.
- **Cloudflare Pages setup is now the family shape: rooted at `web/`.** The CF config lives entirely inside `web/` (`web/public/_headers`, `web/public/_redirects`, and `web/functions/api/health.js`), matching eyestruct / packstruct / govstruct. The root `wrangler.toml` is removed, the root `dist/` copy machinery is gone, and `functions/` moved to `web/functions/`. Pages project settings: **root directory `web`**, build command `npm run build` (the Vite preset default), build output directory `dist`. `functions/` resolves relative to the root directory, so `web/functions/api/health.js` serves `GET /api/health`; the prior root-level `functions/` fell outside the project. Root scripts: `site:build` / `build` / `site:dev` retire in favor of `build:web` (`npm run build --prefix web`), the family name. `DEPLOY.md` and `README.md` name the new contract; the root `.gitignore` drops the dead root `dist/` line (`web/.gitignore` covers `web/dist/`).

### Added
- **npm-source pack loading** (`src/packs.mjs`, PRD M2): the shared loader both the campaign runner and any audit-side consumer use. Manifest validation against packstruct SPEC v1 (kebab-case name matching the dir, `schemaVersion` 1, dotted-semver version, non-empty description, a relative in-pack `entry`), and pack sources from a local path OR an installed npm package (`@poststruct/wp-seo-shapes`). An npm source resolves from the nearest `node_modules` carrying a `pack.json`; if it is not installed the load REFUSES with the fix named (`npm i -D <name>`) and never fetches. A pack name that resolves from two sources refuses to start (SPEC section 4, never silent dedupe). Armed via `--pack` flags, the config `packs:` array, or the `POSTSTRUCT_PACKS` env knob. Test `test/packs-run.mjs` (wired into `npm test`) pins npm-vs-path discrimination, local and npm resolution, the uninstalled refusal, every manifest violation, a missing entry, the root-scan-plus-spec union, and the collision refusal. The runner now loads through this shared validator and names any ledger problem before a non-zero exit.
- **Five M2 ecosystem shape packs**, each with a permanent negative test (good bake clean, every bad bake hits exactly its expected id, an absent tree dockets BOUNDED, never a fabricated pass):
  - `astro-shapes` - `astro/island-in-head` (a hydration island or module script stranded in `<head>`), `astro/trailing-slash-drift` (a canonical written for the other `build.format` shape), `astro/static-path-missing` (a same-origin link to a dynamic route `getStaticPaths` never emitted).
  - `shopify-liquid-shapes` - `shopify/liquid-leak` (an unrendered `{% comment %}` / `{% raw %}` / `{{ output }}` surviving the bake), `shopify/app-meta-duplicated` (a platform meta shipped twice by an installed app), `shopify/pagination-canonical` (a paginated collection canonicalising away from its own page).
  - `gatsby-shapes` - `gatsby/data-uri-og` (a base64 data-URI placeholder wired into `og:image`), `gatsby/noindex-leftover` (a sitemap-listed page left with `noindex`), `gatsby/sitemap-dupe` (a duplicate `<loc>`).
  - `hugo-shapes` - `hugo/summary-leak` (a list page shipping its `.Summary` as the meta description), `hugo/taxonomy-pagination` (a paginated taxonomy page canonicalising to page 1), `hugo/double-og` (an og partial wired twice).
  - `eleventy-shapes` - `eleventy/pagination-href-missing` (a canonical to a page `pagination.href` never built), `eleventy/relative-to-drift` (a `relativeTo`-built canonical off the deployed origin), `eleventy/collection-index-dupe` (two files claiming one URL). The five legs arm through `moduleCtx` (`astroTree`, `shopifyTree`, `gatsbyTree`, `hugoTree`, `eleventyTree`), each from a nested conventional build dir or an env override (`ASTRO_SITE`, `SHOPIFY_SITE`, `GATSBY_SITE`, `HUGO_SITE`, `ELEVENTY_SITE`).
- The `frontmatter` module (PRD M2) - the parsed key/type surface, the last piece of vant#7's requirements. The `language` module already treats a leading `---` block as a defined input part (splitting it so delimiters are never read as writing, and FAILing a malformed one); this module goes one step further and PARSES the block into a key/value surface, then grades it against a rule the config declares. That is the shape vant's `check-docs-frontmatter` gate needs to collapse in here. Ids: `frontmatter/key-missing` (FAIL - a required key is absent), `frontmatter/type-mismatch` (FAIL - a key is present but its value is not the declared type), `frontmatter/block-missing` (FAIL - a file a rule matches carries no block at all). Rules are per-file globs (`frontmatter.rules`: `files` glob, `required` key/type map, `types` key/type map); the type vocabulary is string/number/boolean/date/array/object/null and is validated at load, so an unknown declared type refuses loudly rather than silently passing every file it was meant to guard. The parser is a deliberately small YAML subset (top-level scalar keys, inline arrays, block sequences/maps) because that is what site frontmatter actually holds - it is not a general YAML engine and does not pretend to be; a construct it cannot read becomes a `type-mismatch` against the declared type, never a silent pass. The module is inert until a rule is configured, so the default audit is unchanged. Source-tree lane (`--module frontmatter`), deterministic (sorted walk). New test `test/frontmatter-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes) pins the parser's type surface, each check's fire and pass direction, glob scoping, the inert-without-rules contract, the loud refusal on an unknown type, and two-run byte-identity. Dogfooded against the repo's own `docs/` frontmatter gate contract: clean, matching the existing `check-docs-frontmatter` PASS.
- The `language` module (PRD M2) and the **text-shaped input profile** (answers vant#7). Every other module grades baked HTML; this one grades PROSE, wherever it lives. The input profile is the part vant#7 asked for: the module reads baked pages' rendered text AND the source documents the config names (`language.textDirs`) - markdown bodies (code fenced/inline excluded as literal data, frontmatter split out), YAML values, JSON string values, and plain text - all through one `proseOf(kind, raw)` extractor, so a text lane and a bake lane share one contract. Ids: `language/dash-class` (FAIL by default; em/en/figure dash and horizontal bar, classes configurable so a project can allow one), `language/cliche` (WARN; a small generic lexicon - "delve", "tapestry", "unlock the potential", the "not just X, it is Y" construction, "when it comes to" - the flavorful house lexicon ships as an org voice pack, not core), `language/banned-term` (config or voice pack only; silent until a term is named, so core never invents a client's words), `language/lorem` (FAIL), `language/whitespace` (WARN; a non-breaking space or a zero-width character - invisible to a reader, visible to a machine), `language/frontmatter-unparsed` (FAIL; a leading `---` with no closing one). Findings carry `count` + `snippet` (vant#7 req 3) - CI consumes counts first, snippets second. Output is deterministic (vant#7 req 5): documents visited in sorted path order, findings in document order, no wall clock read. New test `test/language-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes) pins every check's fire and pass direction plus the text profile per kind, the code-exclusion, the config knobs, and two-run byte-identity.
- The `feeds` module (PRD M3): the RSS/Atom contract over the baked tree. `feeds/alternate-dangling` (FAIL) - a page's `<link rel="alternate" type="application/rss+xml|atom+xml">` pointing at a feed that was never built (same-origin only; a cross-origin feed is another site's promise). `feeds/malformed` (FAIL) - a feed file that is not well-formed XML, or whose root element is not `<rss>`/`<feed>`, checked with a small tag-stack walker (zero deps, enough for the structural questions here). `feeds/item-link-dangling` (FAIL) - an item/entry link to a same-origin page that was not built. `feeds/empty` (WARN) - a well-formed feed with no items/entries. `feeds/no-self-link` (WARN) - no `rel="self"`, so aggregators cannot discover the feed URL. `.xml` files are only graded when a page declares them as a feed alternate, so `sitemap.xml` is never mistaken for a feed. New test `test/feeds-run.mjs` (wired into `npm test`) covers all five ids plus the Atom twin and the sitemap-scope guard.
- The `i18n` module (PRD M2): the language/locale contract over the baked tree, no network and no source archaeology. `i18n/lang-missing` (FAIL) - an `<html>` with no `lang` attribute, or an empty one. `i18n/lang-conflict` (FAIL) - the `<html lang>` disagreeing with a `content-language` meta or an `og:locale` on the same page, compared by PRIMARY subtag so `en-US` vs `en-GB` is not a conflict but `en` vs `fr` is. `i18n/hreflang-orphan` (FAIL) - a same-origin hreflang pointing at a page that was never built, so the language alternate 404s. `i18n/hreflang-no-return` (WARN) - a one-way pair inside the i18n graph (A names B, B declares alternates but names no alternate back); a WARN rather than a FAIL because a one-way hreflang is legal for a hub or an x-default. Only same-origin targets are checked; a cross-origin hreflang is another site's promise, out of scope the same way an external `<a href>` is out of the links module. Hreflang resolution reuses the links module's tree resolver, so both modules agree on what a baked host would serve. New test `test/i18n-a11y-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes) pins each check's fire and pass directions.
- The `a11y-lite` module (PRD M2): the small set of mechanical accessibility failures every baked page should clear, with the honest boundary stated in the module and carried in the findings - a file reader cannot know whether an image is informative or decorative, so it only enforces the decisions the author actually made. `a11y/img-alt-missing` (FAIL) - an `<img>` with no `alt` at all, or a whitespace-only one; `alt=""` and `role="presentation"`/`role="none"` are RESPECTED as the explicit decorative choice. `a11y/form-label-missing` (FAIL) - an `<input>`/`<select>`/`<textarea>` with no `<label for>`, no wrapping `<label>`, and no `aria-label`/`aria-labelledby`/`title` (submit/button/reset/hidden/image inputs are exempt). `a11y/viewport-missing` (FAIL) - no viewport meta. `a11y/skip-link-absent` (WARN) - no in-page skip link to main content. The 404 shell is exempt, the same way it is exempt from the head contract. The module never claims WCAG conformance; it catches specific named failures.
- The external link lane (`--check-external`, PRD M1 close-out): the one network-bound check, opt-in so the default audit stays a pure file reader. `src/checks/external.mjs` collects every absolute `http(s)` `<a href>` in the baked tree and probes each one, reporting `links/external-broken` (WARN by default; promote via config once the external set is stable, since a remote host can fail for reasons the tree does not control). Shaped by the three facts a local check does not face: **transient failures are retried** (transport error, 5xx, 429 - a 4xx is the server's final answer), each URL is tried `HEAD`-first with a `GET` fallback only when the host rejects `HEAD` (405/501), and **answers are cached** to a JSON file (`--external-cache`) so a CI run is repeatable - a fresh entry is reused instead of re-fetched and expires after a week, so only new or stale URLs hit the wire. Probes are bounded by a concurrency limit (`--external-concurrency`, default 8) and a per-URL timeout (`--external-timeout`, default 10s), so one dead host cannot stall the run. `--json` gains an `external: {checked, cached, broken}` block. Hermetic test `test/external-run.mjs` pins every branch against a canned fetch (no socket opened): what counts as external, broken-to-WARN, retry-on-transient, no-retry-on-4xx, HEAD/GET fallback, transport failure caught, cache reuse, TTL expiry, and the concurrency cap. New `test/cli-run.mjs` drives the real binary and pins the argv contract (a valued flag's value is never mistaken for the dir; a valued flag with no value refuses with exit 2; a cached external run resolves offline).
- The canonical staging-flow page (`docs/staging.md`, poststruct#32): the four-rule integration-branch pattern the struct family shares - `staging` is permanent, CI covers it as well as `main`, any deploy job is gated to `main` by an explicit `if` (the load-bearing rule), and `staging` is fast-forwarded to `main` after every promotion. This repo is the reference implementation, and the page carries the proof from real runners (a `staging` push builds and skips the deploy; a `main` push builds and publishes). Linked from the docs nav and from `docs/ci.md`.
- The `family-status@1` dialect (#22): the web build now emits `web/public/status.json` from poststruct's own committed ledgers - `packs/eye-ledger.json` (the `packs` leg) and `labs/battery.json` (the `battery` leg) - plus the pack manifests under `packs/public/`. The emitter (`web/scripts/build-status.mjs`, zero-dep) is wired FIRST in the web build and the output is gitignored, so regeneration is the freshness and the served dialect can never lag the ledgers. The `/status` page and its `family-status` island read each sibling origin's `/status.json` back honestly: a member not serving the contract renders as "not serving the dialect yet", never a guessed row. `labs/battery.json` is now the single source of truth for the fixture corpus's expected FAIL/WARN ids - `test/run.mjs` reads it and the emitter counts it, so the served count can never drift from the test. `test/status.test.cjs` (wired into `npm test`) pins the emitter with temp-dir fixtures: the dialect fields, the RED-on-unknown-verdict rule, the manifest/rows intersection refusals, the empty-contract refusal, and the real tree's counts re-derived against the live ledgers.
- The `jekyll-shapes` pack (PRD M1, the Jekyll ecosystem shape): three file checks over a site baked by Jekyll. `jekyll/excerpt-as-description` (FAIL) - a post with no front-matter `description` ships its rendered first paragraph as the meta description. This is `jekyll-seo-tag`'s own fallback (`drop.rb`: `page["description"] || page["excerpt"] || site.description`, capped at 100 words), so body prose leaks into the head and the tag can contradict the page. The check compares the description against the page's first `<p>` and fires on an exact match or a truncation of it; a tree with no `Begin Jekyll SEO tag` marker dockets BOUNDED, since the fallback is a seo-tag behavior. `jekyll/meta-double-shipped` (FAIL) - a layout carrying hand-written head meta AND `{% seo %}` emits `description` / `og:title` / `canonical` twice. `jekyll/hreflang-orphan` (FAIL) - a same-origin `hreflang` pointing at a language sibling that was never built (jekyll-seo-tag ships no hreflang support, so these are hand-authored); a page with no hreflang dockets BOUNDED. Grounded against real Jekyll 4.4.1 + jekyll-seo-tag 2.9.1 output, not the prose: a site was baked and its head inspected, which is how the excerpt fallback, the 100-word cap with an ellipsis, and the doubled-tag counts were learned rather than guessed. Negative test `test/jekyll-shapes-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes): good bake clean 3/3, 5/5 bad bakes hitting exactly their id with no cross-check bleed, plus the null/empty/un-armed docket contracts and the external-hreflang scope guard. The runner arms a `jekyllTree` leg (`JEKYLL_SITE`, defaulting to `docs/_site`). Dogfooded on the repo's own docs bake: the double-ship check passes and the two seo-tag-specific checks docket BOUNDED honestly (the docs layout deliberately skips `jekyll-seo-tag`; freestruct owns the meta).
- The `wp-seo-shapes` pack (PRD M1, the WordPress ecosystem shape): three file checks over a baked WordPress site running a Yoast-shaped SEO plugin. `wp/head-seo-duplicated` (FAIL) - an SEO plugin and a theme/plugin both emit head SEO, so `description` / `og:title` / `og:description` / `twitter:title` ship twice (and where the values differ the page contradicts itself, since a crawler takes the first) and the JSON-LD schema graph ships twice. `wp/attachment-canonical` (FAIL) - a rendered WordPress attachment page inherits the front page canonical and/or is left indexable, so every uploaded image becomes an indexable near-duplicate of the home page; Yoast's `disable-attachment` default 301s attachment pages to the file, so a tree with no rendered attachment dockets BOUNDED. `wp/archive-canonical-drift` (FAIL) - a paginated archive whose canonical names a different page (usually page 1), which de-indexes its page 2+; a tree with no `/page/N/` archive dockets BOUNDED. Grounded against real WordPress 7.1.4 + Yoast SEO 28.8 output on SQLite, not the prose: the site was installed, baked, and inspected, which is how the missing-plain-`description`-unless-set behavior, the conflicting `og:title` pair (`Home` vs `Home - Acme WP`), the second `Organization` graph beside Yoast's `yoast-schema-graph`, the self-referential pagination canonicals, and the attachment canonicalising to the site root were all observed rather than assumed. Negative test `test/wp-seo-shapes-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes): good bake clean 3/3, 5/5 bad bakes hitting exactly their id with no cross-check bleed, plus the null/empty/non-WordPress/no-plugin docket contracts and the clean-attachment scope guard. The runner arms a `wpTree` leg (`WP_SITE`).
- The `freestruct-shapes` pack (PRD M1, the second engine customer): five file checks over a docs site baked by the freestruct post-render SEO layer. `freestruct/build-drift` (FAIL) - pages carrying different `freestruct-build` ids mean a partial bake left stale pages; a tree with no stamp dockets BOUNDED. `freestruct/cache-bust-drift` (FAIL) - every `?v=` cache-bust param must equal the build hash, so an asset reference left from another build is caught. `freestruct/injection-duplicated` (FAIL) - the missing-only gate must not double-inject on a cache-hit rebuild, so a page carrying two `description`/`og:*`/`twitter:card` tags fails. `freestruct/canonical-absolute` (FAIL) - canonicals must be absolute and on one origin, which is the sub-path (`basePath`) contract that a root-relative canonical silently breaks. `freestruct/404-contract` (FAIL) - the generated 404 must carry `noindex` AND the full post-render pass (#11). Grounded against real freestruct 1.1.0 output, not the README: the docs tree was baked with freestruct and inspected, which is how the `?v=` to build-hash coupling and the missing-only idempotency were learned rather than guessed. Negative test `test/freestruct-shapes-run.mjs` (wired into `npm test`, scaffolded fixtures, zero committed bytes): good bake clean 5/5, 7/7 bad bakes hitting exactly their id with no cross-check bleed. The runner now arms a `freestructTree` leg (`FREESTRUCT_SITE`, defaulting to `docs/_site`).
- The `prestruct-shapes` pack (PRD M1, the engine's own contract): four file checks over a site baked by the prestruct engine. `prestruct/ssr-marker-missing` (FAIL) - an app mount (`<div id="root">`) without `data-server-rendered="true"` is a client-rendered page in a baked tree. The scoping is the point: a hand-authored shell page like `404.html` carries no mount and is correctly exempt, so a bare "does the marker appear anywhere" check would false-positive on it. `prestruct/deploy-id-drift` (FAIL) - pages carrying different `deploy-id`s, or a page missing the stamp, mean a partial bake left stale pages in `dist`; a tree with no `deploy-id` at all dockets BOUNDED, never a fake pass. `prestruct/canonical-ogurl-drift` (FAIL) - `og:url` disagreeing with `rel=canonical`. `prestruct/placeholder-leaked` (FAIL) - a shell template token (`your-site.example.com`, `Your Site`) surviving the inject-brand pass. Pure attribute reads, zero network. Negative test `test/prestruct-shapes-run.mjs` is permanent and wired into `npm test`: good bake clean, the 404 shell-exempt guard asserted explicitly, 5/5 bad bakes hitting exactly their id, and the no-deploy-id BOUNDED case. Dogfooded clean on the repo's own `dist/` (3 mounted pages stamped, 1 shell exempt).
- Config support (`poststruct.config.js`, `.mjs`, or `.json`), the PRD 4.4 contract that shipped docs had been promising with nothing behind it. Per-check level overrides (`fail`/`warn`/`off`, exact ids and `module/*` prefix globs, longest match wins so key order never decides), `scope.is404` to override the 404 heuristic, `scope.skip` globs to drop pages from the walk, and `dir` as the default target. Overrides are applied as a post-pass over findings rather than threaded into each check, so checks stay pure file readers. No config at all behaves exactly as before. A level that is not one of the three refuses loudly and names the value. Covered by `test/config-run.mjs` (wired into `npm test`).
- The `links` module (PRD M1): the internal link graph. `<a href>` targets are checked against the files that actually exist, with the same resolution order a static host uses (exact file, `<path>.html`, `<path>/index.html`, then a matching `_redirects` rule). A directory that exists without an `index.html` is a 404 on the host, so it is reported as broken rather than passed by a bare `existsSync`. Ids: `links/broken-internal` (FAIL), `links/redirect-target-missing` (FAIL, `_redirects` rules whose target is absent), `links/anchor-missing` (WARN by default, promotable via `anchorLevel: 'fail'`). `mailto:`/`tel:`, any scheme, and protocol-relative URLs are out of scope; the module never touches the network. Wired as `--module links` and into the default audit.
- `test/fixtures/good/_redirects` and `test/fixtures/bad/_redirects` carry the link fixtures; the good tree stays clean and the bad tree hits `links/broken-internal` + `links/redirect-target-missing` (FAIL) and `links/anchor-missing` (WARN), asserted in `test/run.mjs`.
- `README.md` declares the boundary against packstruct: what poststruct owns (the baked-artifact audit, its finding ids and levels, the pack loader), what it defers (manifest validation, pack naming, the `pack.json` schema, semver policy), and the shared vocabulary it consumes by version pin rather than copying. The three family house rules are named alongside it.
- `labs/TASKS.md` records the local docs-preview recipe: the Jekyll stack builds from a scratch copy of `docs/` with `BUNDLE_PATH` outside the repo, so docs tokens are verifiable pre-push and the tree is never the build root.

### Fixed
- **`prestruct-shapes`: two checks did not test what they claimed (#69).** (1) `prestruct/placeholder-leaked` scanned for `your-site.example.com` and `<title>Your Site</title>` - neither token exists anywhere in prestruct, so the check PASSED on every tree unconditionally: a green light wired to nothing. It now scans the engine init shell's REAL placeholder strings (`init/index.html`: `yoursite.com` and `<title>Site</title>`), so a build that serves the un-injected template is caught. (2) `prestruct/deploy-id-drift` counted every `.html`, including the hand-authored `404.html` that is not part of the prerender stamp - a valid single-build tree whose 404 carries no deploy-id would FAIL. The comparison now scopes to mounted pages (the same `MOUNT_RE` filter the SSR-marker check uses), so "one build across the tree" means across the pages the engine rendered. (3) `pack.json`'s `env.fs.targets` dropped the `web/index.html` entry - prestruct ships no `web/`, so it never resolved. The negative test gained a second real placeholder token case and a shell-page no-deploy-id false-positive guard; the good bake stays clean 4/4.
- The served `/status.json` advertised a **404** docs URL: the emitter's `docs` field pointed at `https://docs.creadev.org/poststruct/status/`, but the docs page ships under the extensionless permalink `/status` (the form the docs sitemap advertises) - the trailing slash 404s on this host. `DOCS` now matches the permalink, and a new battery leg in `test/status.test.cjs` re-derives the URL from `docs/status.md`'s own frontmatter so the two cannot drift again (verified failing on the old value). The same dangling class exists on crashtest (`docs.creadev.org/crashtest/reference/status/` 404s; the no-slash form serves) - filed as a follow-up there.
- The shipped web copy still said "four repos" after monoforge joined the roster: the island subtitle, the `/status` page's family section, and the island's own header comment now name the family without a count, so adding the next member cannot leave the prose stale.
- The family grid is symmetric again: the `/status` island's sibling table now tracks **monoforge** (`https://monoforge.creadev.org`) alongside eyestruct, crashtest, poststruct, and packstruct, and the served `connect-src` grew the same origin in the same commit (#50). The two ship together by design - a member in the table without the CSP entry renders `Failed to fetch` forever, the exact trap #45 fixed. monoforge has no emitter yet, so its row reads as the honest "not serving the dialect yet" until it lands; the contract page's roster names it as tracked-before-shipping.
- The `/status` page's family-status island could not actually read the family in a browser: the served CSP was `connect-src 'self' https://cloudflareinsights.com`, so every sibling `fetch()` was refused before CORS ran and each row degraded to `Failed to fetch` instead of the contract's honest per-row absence. `web/public/_headers` now allows the member origins in `connect-src` and serves `/status.json` with its own `Access-Control-Allow-Origin: *` block (the canonical shape the other members carry, miss path included). A new battery leg in `test/status.test.cjs` reads the island's declared member origins and asserts each is in the shipped `connect-src` (verified failing on the old header), so the two cannot drift again. Found live after promotion (#45) - the same class crashtest fixed in `dhaupin/crashtest@977507e`.
- `scripts/check-jekyll-filters.cjs` also refuses an unknown Liquid tag now, the same build-time class it already guarded: `{% seo %}` written in `docs/packs.md` prose killed the docs deploy with `Unknown tag 'seo'` (backticks are markdown, not Liquid escaping, and the docs deliberately ship no theme gem or `jekyll-seo-tag` plugin). Literal tags are exempted when wrapped in `{% raw %}`, and the tag set is the Jekyll 4.x core, so the failure is named in `lint:docs` with a file:line instead of surfacing in Jekyll's stack trace.
- `publish.yml`'s ladder gate read the ref NAME, not the version: `!startsWith(github.ref_name, 'v0.')` was true for a `workflow_dispatch` run on `main` or `staging` (where `ref_name` is the branch), so a 0.x tree could publish from CI - the exact thing `DEPLOY.md` says CI blocks. The gate is now a job that reads the version out of `package.json` and feeds the `publish` job's `if:`, so nothing at 0.x can publish regardless of how the run was triggered.
- `npm run site:build` installs `web/` before building, so the verb is self-contained for the Pages build command (the prior form assumed a separate `web/` install).
- Root `dist/` and `web/.prestruct/` are gitignored: the landing build product and the prestruct build cache no longer show up as untracked files.
- The eyestruct pin drift is gone: the `run-packs.mjs` refusal text and `AGENTS.md` name the `1.0.0` pin (the stale `0.9.0` mentions are corrected), and the pack-lane row no longer claims packs are absent from the core.
- The docs lane builds again: freestruct 1.1.0's strict link checker resolves root-absolute hrefs against the artifact root with no `basePath` awareness, so the `/poststruct/...` nav failed every page (100 findings, dhaupin/freestruct#32, fixed upstream but unpublished). `linkCheck: false` suspends that one class until a pinned release carries the fix; the rest of the strict gate stays on. `scripts/check-docs-links.cjs` now reads the repo's own `SITE_PREFIX` (`/poststruct`, not the ported `/prestruct`) and catches the doubled-prefix class.
- The Cloudflare Pages build runs again: the dashboard ships the Vite preset default build command (`npm run build`), which the root had no script for, so every deploy died at `Missing script: "build"`. The root now aliases `build` to `site:build`, so the preset default and the documented contract resolve to the same verb.
- CI now verifies `staging`, not just `main`: the `test` and `docs` workflows trigger on push and pull_request for both branches, so work is checked where it lands instead of at promotion time. The `docs` deploy job is gated to `main`, so a `staging` build proves the lane without publishing to Pages.
- The promotion loop closes: a merge-commit promotion leaves `main` one commit ahead of `staging` every time, so `AGENTS.md` now names the fast-forward step that settles it.

### Changed
- `eyestruct-shapes` encodes the slot jail, the freeze-era manifest delta from issue #42. A route row's optional `slot:` becomes part of a candidates-dir file name and a canon slot key, so it is a page name only (`[\w-]+`); a path shape (`/`, `..`, separators, dots, spaces) now refuses `MANIFEST_CORRUPT`, mirroring eyestruct 1.0.0's `lib/manifest.js`. Before this the pack returned clean on `slot: ../escape` while the engine refused it, a false negative in a surface the freeze already shipped. The negative test grew `bad-slot-escape` and the good canon now carries a legal `slot: home`, so the jail's both directions are pinned (parity verified against eyestruct 1.0.0 across nine slot values).
- The Cloudflare Pages contract is named in one place: `DEPLOY.md`, `README.md`, and `wrangler.toml` now state the project settings (root directory empty, build command `npm run site:build`, build output directory `dist`) and record why a `web` root breaks the build (Pages resolves `pages_build_output_dir` against the root, so `dist` lands outside the repository, and the root `functions/` directory drops out of the project).

### Removed
- **`web/scripts/repair-404.cjs` is retired** (poststruct#25). The script existed only to work around prestruct's `generate404()` leaking `$1`/`$2` into the 404 head tags (the function-replacer bug fixed in 1.2.0). With the pin moved to `^1.2.0` the engine emits the four tags correctly, so the workaround is dead weight - and its own assertions (trailing-slash canonical, off-spec titles) had become wrong, failing the build it was wired into. The `build` script is now `node scripts/build-status.mjs && prestruct build`.
- The scheduled `linkcheck.yml` workflow: it invoked a `linkcheck` CLI mode that does not exist in 0.9.0, so the weekly lane would have gone red on the first push. The weekly external-link gate returns with the links module + `--check-external` (M1, tracked in labs/TASKS.md).

## [0.9.0] - 2026-10-23

### Added
- Audit engine over baked HTML (`src/core.mjs` walk + page model): the **head** module (title present + length band, description present + band, canonical present + absolute, OG(7) + Twitter(4) sets, og:image raster-format FAIL on SVG + dims warn, JSON-LD parse + LocalBusiness recommended fields, h1 sanity, the 404 noindex contract) and the **site** module (sitemap.xml existence + loc entries + lastmod, robots.txt `Sitemap:` pointer).
- Findings schema `{page, id, level, message}` with `{counts, findings}` under `--json`; exit contract: 0 clean/warns, 1 any FAIL, 2 usage error.
- CLI: `poststruct audit [dir] [--json]` (`bin/cli.mjs`).
- Self-audit fixture engine: `test/fixtures/good` must audit clean, `test/fixtures/bad` must hit exactly the expected FAIL ids (+ warn list); `test/run.mjs` asserts the exact sets (`npm test`).
- `package.json` ships `bin/`, `src/`, `LICENSE` in the tarball.

### Notes
- 0.9.x is the manual npm release ladder; `publish.yml` refuses 0.x versions at the gate. 1.0.0 flips OIDC trusted publishing (`id-token: write` provenance).
- Docs run on Jekyll + Pagefind + Freestruct at `docs.creadev.org/poststruct` via `.github/workflows/docs.yml`. Landing host is `poststruct.creadev.org` (Cloudflare Pages): the landing is shipped and live (web/ prerendered, `npm run site:build` bakes it), and its output is the first dogfood target (`npx poststruct audit dist/` gates clean on it).
