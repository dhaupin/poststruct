---
permalink: discussions/announcing-v1.4.0/
layout: default
title: Announcing poststruct v1.4.0
description: poststruct v1.4.0 reads the rendered body, so a leak a metadata audit passes is now a failure. The prose pack ships with it.
version: 1.4.0
nav_order: 2
---

# Announcing poststruct v1.4.0

poststruct grades the body now, not only the source. A page can carry every tag it promised and still show a reader a comment tail, a template variable, or a filename. The metadata pass saw none of that, because the bytes were all present. This release looks at what a person sees.

The leak that started it is in the changelog: a head comment injected before the first literal closing head tag closed the original comment early, and the rest of it spilled into the body at the top of every page. Every tag was still there. The audit was clean.

## The prose pack

`packs/public/prose` is the pack a site arms on day one, and it carries the taste rather than the physics: `prose/no-emoji` (FAIL), `prose/ai-cliche` (a model-tell lexicon), `prose/shout-caps`, `prose/straight-quotes` (double quotes only; apostrophes are left alone), and `prose/filler-word` (a counted intensifier ledger). Core keeps the rules that catch defects; the pack keeps the rules that catch a voice. Every id is namespaced, so one config entry demotes or promotes a rule without forking the pack.

## Six rules for the rendered body

- `language/markup-leak` (FAIL) refuses `-->`, `<!--`, `${`, `{{`, `}}`, `<%`, `%>`, `]]>` in text a reader sees.
- `language/code-residue` (WARN) names a source filename, an npm command, `process.env`, a TODO, or an arrow function in a sentence.
- `language/repeated-word` (WARN) and `language/space-before-punct` (WARN) catch the typos a reader stumbles on.
- `language/script-mismatch` (WARN) catches a Latin-script page carrying a run of Cyrillic, Hebrew, Arabic, CJK, or Hangul text, which is a paste and not a quotation.
- `language/straight-quote` stays silent until `language.curlyQuotes: true`, because quote style is taste. A non-boolean value is refused rather than read as armed.

One limit is stated in the tests rather than hidden: ERB cannot reach the rule in HTML or markdown prose, because `proseOf` strips `<[^>]+>` as a tag. It is caught in the plain-text and YAML profiles.

## Upgrading

Nothing is required. A site that arms the pack gets the prose rules, and a site that does not keeps the core rules it already had. Every rule can be demoted or promoted by id in the `checks` map, and the config whitelist now accepts each new knob, so a key that does not exist fails loudly instead of reading as off.
