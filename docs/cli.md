---
title: "CLI reference"
description: "The poststruct command surface: the audit verb, the lint-packs verb, the verbless form, the exit contract, and the --json findings schema."
author: "Creadev.org"
lang: "en"
date: 2026-10-28
last_modified_at: 2026-12-08
nav_order: 4
layout: default
version: 0.9.0
permalink: cli
---

# CLI reference

poststruct ships one binary with two verbs. The documented verb-first forms are also mathematically safe to skip: only a known verb is ever stripped from argv, so a typo'd first word can never silently become a verb or a fantasy directory.

## `poststruct audit [dir ...] [--json] [--module x] [--workspaces] [--check-external ...]`

Walks `dir` (default: `dist`) and audits every baked HTML page it finds. Name more than one dir and each is audited, with one line per dir and a total (poststruct#171): before this, the parser kept the first positional and dropped the rest, so `audit dist packages/*/dist` reported one site's verdict as if it covered the tree. A named dir that is not there refuses with exit 2 instead of being skipped.

| Flag | Value |
|---|---|
| `--json` | prints `{schema: 1, counts: {fail, warn}, findings, external?}` instead of prose |
| `--module head\|site\|links\|i18n\|a11y\|language\|feeds\|frontmatter` | audits one module only, position-independent |
| `--check-external` | opts into the one network lane: probes every absolute `http(s)` link and WARNs on the broken ones (see below) |
| `--external-cache <file>` | the JSON cache the lane reads and writes, so CI can persist it and reuse answers |
| `--external-concurrency <n>` | probes in flight at once (default 8) |
| `--external-retries <n>` | retries for transient failures only: transport errors, 5xx, 429 (default 2) |
| `--external-timeout <ms>` | per-URL timeout (default 10000) |
| `--external-allow-private` | opt OUT of the SSRF guard: probe hosts that resolve to a private/loopback/link-local address (default: refused) |
| `--max-warnings <n>` | the CI budget: exit 1 when more than `n` findings are warns (default: the config's `maxWarnings`, else unlimited, so a first run reports instead of refusing) |
| `--workspaces` | audits the config's dir (default `dist`) plus every `package.json` workspace's `dist/` or `web/dist/` that exists. A workspace with no build is skipped, not refused; a tree with no built site at all refuses. Refuses to be combined with a named dir. `--json` gains a `roots` array carrying each dir's own counts and findings while the top-level fields stay the whole-tree totals |

### The external lane

The audit is a file reader by contract, so it never touches the network unless you ask. `--check-external` adds the one lane that does, and it is shaped by four facts a local check does not have to face:

- **A remote host can fail for reasons the tree does not control**, so a broken external link is a WARN by default. Promote `links/external-broken` to `fail` in config once a project's external set is stable.
- **Only transient failures are retried**: a transport error, a 5xx, or a
  429. A 4xx is the server's final answer. Each URL is tried with `HEAD` first, falling back to `GET` only when the host rejects `HEAD`.
- **Answers are cached** (`--external-cache`), because network results are not deterministic and a CI run should be repeatable. A fresh cache entry is reused instead of re-fetched, so only new or stale URLs hit the wire; entries expire after a week. Persist the cache file as a CI artifact and restore it next run to keep runs fast and stable.
- **A link the baked tree names can point anywhere**, including at the runner itself. The lane fetches what the tree says, so a link to `http://169.254.169.254/...` (cloud metadata), `http://127.0.0.1:<port>/` (a co-located service), or an internal `http://10.0.0.5/` would make the run probe a host the tree's author cannot reach directly - a server-side request forgery primitive. The lane refuses such a host **before any socket opens**: a host naming a private, loopback, link-local, or otherwise non-public address is reported as `links/external-blocked` (WARN) and never fetched. The guard reads the URL's host literal in every spelling a parser accepts (dotted quad, bare integer, octal, hex, short forms, IPv6, IPv4-mapped IPv6) plus the reserved names `localhost` and `*.local`. `--external-allow-private` opts a tree that deliberately links an internal host back into the old behavior.

### The audit is a pure function of tree content

Two trees with identical files produce an identical finding sequence, on any
filesystem. That is a law, not an accident, and it is what lets a `--json`
report be diffed across machines or committed as a baseline.

It was not always true. Directory order is not guaranteed - ext4 returns hash
order - so both page walks sort explicitly. The sort is plain lexicographic
rather than `localeCompare`, which varies with the host's ICU data.

The same law governs host inference. `i18n` judges each page's hreflang edges
against **that page's own** canonical host, falling back to a tree host derived
from the lexicographically first canonical only when a page declares none.
Judging a page against another page's host made the verdict depend on walk
order, and could silently discard a broken hreflang.

`page` is always forward-slashed, so every module spells a nested page the same
way on every platform.

A probe is bounded by a concurrency limit and a per-URL timeout, so one dead host cannot stall the run.

## Config (`poststruct.config.js`)

Optional, and small on purpose. Read from the working directory as `poststruct.config.js`, `.mjs`, or `.json`. With no config the audit behaves exactly as it did before there was one.

```js
export default {
  dir: 'dist',                      // default walk target
  checks: {
    'head/title-length': 'warn',    // per-check level: 'fail' | 'warn' | 'off'
    'a11y/*': 'fail',               // prefix glob; the longest match wins
  },
  language: {                       // the text-shaped input profile
    textDirs: ['docs', 'labs'],     // source dirs the language module also grades
    dashClasses: { 'em-dash': '\u2014' },   // override the banned dash classes
    bannedTerms: [{ term: 'acme', level: 'fail' }],  // silent until named here
  },
  frontmatter: {                    // the parsed key/type surface (per-file globs)
    rules: [{
      files: 'docs/**/*.md',        // '**' spans segments, '*' does not
      required: { title: 'string', nav_order: 'number' },
      types: { description: 'string' },
    }],
  },
  scope: {
    is404: (path) => path === '404.html',   // overrides the 404 heuristic
    skip: ['pdf-reports/**'],               // globs dropped from the walk
  },
  maxWarnings: 0,                   // the CI budget, for a caller that drives this
}
```

Overrides are a post-pass over findings, not a change to what checks report: a check always reports what it sees, and the config decides the level. `'off'` drops the finding, `'warn'` demotes a fail, `'fail'` promotes a warn. A level that is not one of the three refuses loudly and names the offending value rather than being ignored.

## `poststruct lint-packs [--deep] [--json] [--against <lib>] [dir]`

The pack lint lane as a discoverable verb: it runs packstruct over the repo's own install, passes its exit codes through unchanged, and refuses loudly with exit 2 when packstruct is not installed. `--deep` is the packstruct deep lint; `--json` forwards its shape. `dir` is the packs root (default: `packs/`).

## Exit contract

| Exit | Meaning |
|---|---|
| `0` | clean, or warnings only inside the `--max-warnings` budget |
| `1` | at least one FAIL finding, or more warns than `--max-warnings` allows (or the lint lane's own pass-through) |
| `2` | usage or environment error: no directory to walk, a bad flag value, or packstruct missing |

The budget is how a tree turns the voice half into a gate. A pack ships its taste rules at `warn` so the first run reports the backlog instead of refusing the build; once the backlog is zero, `--max-warnings 0` holds it there. The budget never rescues a FAIL: a tree with one fail exits 1 whatever the budget says.

The budget belongs to the tree, so it can be declared in the config (`maxWarnings: 0`) instead of repeated on every command line. That is what makes one number serve both readers: a shell that drives this audit passes the flag, and a tree that runs the audit itself reads the config, so neither has to be ordered around the other. The flag wins when both are set, and a value that is not a non-negative integer refuses by name.

## Findings schema

`--json` output is a stable schema (`schema: 1`). Fields are additive first: new finding ids may appear, existing ids never change meaning. `ok` is the verdict the exit code encodes (`counts.fail === 0` and the warn count inside `maxWarnings`), and `maxWarnings` is `null` when no budget was set, so a CI can read the answer instead of recounting.

```json
{
  "schema": 1,
  "counts": { "fail": 0, "warn": 2 },
  "ok": false,
  "maxWarnings": 0,
  "findings": [
    { "page": "index.html", "id": "title-absent", "level": "warn", "message": "no <title> in head" }
  ]
}
```

## Programmatic use

The same engine is exportable: `runAudit(dir, { module })` from `src/index.mjs` (`import { runAudit } from 'poststruct'` resolves it) returns the `{hasFails, counts, findings, pagesChecked, sitemapLocs}` the CLI prints.

<div class="crosslinks">
<p><strong>More in these docs:</strong>
<a href="{{ '/' | relative_url }}">home</a> ·
<a href="{{ '/getting-started' | relative_url }}">getting started</a> ·
<a href="{{ '/checks' | relative_url }}">check catalog</a> ·
<a href="{{ '/packs' | relative_url }}">packs</a></p>
</div>

## The shell's own verbs

poststruct is stamped from coreforge, and the shell's verbs - `create`, `sync`, `build`, `update`, `check`, `doctor` - are documented on [the shell's CLI page](/poststruct/shell-cli/). This page is poststruct's own command surface.
