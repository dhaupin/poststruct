---
permalink: discussions/announcing-v1.4.1/
layout: default
title: Announcing poststruct v1.4.1
description: poststruct v1.4.1 stops the prose extractor from inventing the defects it looks for. Markup is not a typo.
version: 1.4.1
nav_order: 1
---

# Announcing poststruct v1.4.1

One day of dogfooding found three false positives, and all three came from the extractor rather than the rules.

The first run against a prerendered React site reported six spaces before punctuation. Every one was markup. The extractor turned every tag into a space, so a closing `span` before a comma read as a gap, and React's `<!-- -->` text separator read as a gap in `file<!-- -->.`. A page could not fix those findings, because the typo existed only in the extraction.

The same blanket space made chrome look like prose. A nav link and the `h1` that names the same page sat on one line, so the page reported a repeated word, and a palette list of `ink` and `ink-soft` did the same.

## What changed

HTML extraction now tells the three cases apart. A block boundary becomes a break, an inline tag becomes nothing, and a comment becomes nothing, because that is what each renders. A `code` element becomes a single token, so the punctuation around it keeps its place in the sentence instead of collapsing into `, ,`.

`language/repeated-word` compares within a line, and it refuses a hyphenated compound. A break between two blocks is chrome, and `ink ink-soft` is one token.

## What did not change

The rules still fire on the defects they were written for. The new fixtures include a real space before a comma and a real stutter, and both still report. The dogfood that produced nine findings now produces none, after its own copy named its files in `code` where a reader expects them.

## Upgrading

Nothing is required. A site that saw the noise sees it stop.
