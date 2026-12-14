---
permalink: discussions/announcing-v1.6.0/
layout: default
title: Announcing poststruct v1.6.0
description: poststruct v1.6.0 lets a tree declare its warning budget once, in poststruct.config.json, so the shell that drives the audit and the tree that owns the backlog read the same number.
version: 1.6.0
nav_order: 1
---

# Announcing poststruct v1.6.0

v1.5.0 gave the voice half a gate: `--max-warnings 0` says "hold it here". What it could not do was say it once. A tree that runs its own audit passed the flag in every lane, and a shell that drives the audit passed its own, so the same backlog had two numbers and two places to change them. When those two disagreed, the tree had to order its gates so the stricter one ran first. That is not a budget, it is a race.

v1.6.0 puts the number in the config.

```json
{
  "packs": ["node_modules/poststruct/packs/public/prose"],
  "maxWarnings": 0
}
```

The flag still wins when both are set, because a caller overriding one run is the narrower intent. A tree with neither keeps the old unlimited default, so nothing that works today starts failing. And a value that is not a non-negative integer is refused by name, `maxWarnings must be a non-negative integer (got "34")`, instead of reading as truthy and arming a budget nobody declared.

The reason this matters beyond tidiness is the two readers. coreforge's shipped leg reads `maxWarnings` from the same file before it runs this audit, so the shell and the tree agree by construction. A tree declares its ratchet once, and no gate has to be ordered around another.

Everything in the 1.5 arc still holds: a budget never rescues a FAIL, and a pack's taste rules still ship at `warn` so a first run reports a backlog instead of refusing a build.
