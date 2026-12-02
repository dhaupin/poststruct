---
version: 1.3.1
permalink: /discussions/announcing-v1.3.1/
layout: default
title: Announcing v1.3.1
nav_order: 25
description: v1.3.1 makes findings a pure function of tree content and stops valid markup from failing - plus the vite-react-spa-shapes pack and an npm parity gate with teeth.
---

# Announcing v1.3.1

poststruct is the audit half of the struct family: it reads a tree and reports what is wrong, so a site or a pack can be graded before it ships. v1.3.1 is the first release after v1.2.0, and it folds the 1.3.0 arc: 1.3.0 was never tagged or published, so its determinism fix rides this tarball. This post ships with the v1.3.1 tag: npm has the tarball by the time you read it.

```bash
npm i -g poststruct
```

## What landed

**Findings are a pure function of tree content.** The audit inherited `readdirSync` order, which is not sorted, so the sequence of findings depended on the filesystem the build landed on. Probing that seam found a worse bug: the `i18n` module inferred the tree's canonical host from the first canonical link in walk order, then judged every page's hreflang edges against it. On a tree where two pages disagree about their host - a real misconfiguration - one walk order reported the broken hreflang and another silently discarded it. Each page is now judged against its own canonical host, with a tree host derived from the lexicographically first canonical (content, not walk order) only when a page declares none. Both walks sort explicitly, and `loadPage` forward-slashes the page path so nested pages are spelled the same way by every module.

**Valid markup no longer fails.** Every module read HTML attributes with its own regex, and each assumed one spelling: double quotes, lowercase names, `rel` before `href`. A page that wrote `rel='canonical'`, or `<META NAME="description">`, was reported as missing the thing it plainly had. There is now one attribute reader in `src/core.mjs` and every module reads through it, so single quotes, uppercase names, attribute order, unquoted values, and token lists are all read. Two false negatives fell out of the same seam and are fixed: `data-alt` was accepted as `alt`, and an unquoted `href` was never extracted. Empty frontmatter blocks are valid, and a wrong-shaped config now refuses by name instead of crashing.

**The SPA dist pack: `vite-react-spa-shapes`.** A `vite build` dist inverts the usual audit question: one index.html serves N URLs and boots by fetching hashed assets. The pack checks the reference between the shell and the files beside it - an unresolved asset, a development literal, an ambiguous mount, a canonical route claim, and a shipped sourcemap. It dockets BOUNDED for the one question one file cannot answer honestly: per-route canonicals without a published route list.

**The npm parity gate has teeth.** The gate claimed to prove every surface advertises the package on npm, but it passed if any one surface carried a link. It now checks each named surface on its own and resolves the literal, `site.npm_url`, and `site.title` forms to their source of truth, so a dropped link or a link naming another package is refused.

## Upgrading

Nothing in the CLI or the finding schema changed. Counts, membership, and exit codes are unchanged. Finding order can move on a tree that was previously walked in hash order, so a consumer that snapshots the order should re-baseline once.

## Links

- Repo and docs: https://github.com/dhaupin/poststruct / https://docs.creadev.org/poststruct
- Release posts: https://docs.creadev.org/poststruct/discussions
- Changelog: https://github.com/dhaupin/poststruct/blob/main/CHANGELOG.md
- Issues: https://github.com/dhaupin/poststruct/issues
