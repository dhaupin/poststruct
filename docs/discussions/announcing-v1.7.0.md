---
permalink: discussions/announcing-v1.7.0/
layout: default
title: Announcing poststruct v1.7.0
description: poststruct v1.7.0 audits every dir it is given, and --workspaces walks a monorepo's built sites. The silent drop is gone.
version: 1.7.0
nav_order: 1
---

# Announcing poststruct v1.7.0

poststruct audits a monorepo in one run.

```bash
npx poststruct@1.7.0 audit dist packages/*/dist
npx poststruct@1.7.0 audit --workspaces
```

## What landed

- **Every named dir is audited.** `audit [dir ...]` walks each one, prints a readout line per dir, then a total across them, and the exit code is the whole run's verdict. The parser used `find` for the target, so every dir after the first was dropped without a word: `audit dist packages/*/dist` printed the first site's verdict as if it covered the tree. A named dir that is not there now refuses with exit 2 instead of being skipped.
- **`--workspaces`.** Audits the config's dir (default `dist`) plus every `package.json` workspace's `dist/` or `web/dist/` that exists. A workspace with no build is skipped, because a package that ships no site is the normal case in a mixed tree; a tree with no built site at all refuses, and naming a dir alongside the flag refuses too.
- **The JSON carries the per-dir verdict.** `roots: [{ dir, pagesChecked, sitemapLocs, counts, ok, findings, external? }]`, with the top-level fields still the whole-tree totals. A single-dir caller reads the shape it always did, and `schema` stays 1.

## Verification

- `npm run check` green: the full suite including `test/monorepo-run.mjs`, the pack campaign, the docs gates, and the action pins.
- Single-dir human output is byte-identical to 1.6.1.

## Who this is for

`appstruct` (`workspaces: ["lib/*"]` with a root site) and the family repos that each build their own `dist/` are the trees that asked for it: one command covers the tree instead of a shell loop that could silently half-check it.
