---
permalink: discussions/announcing-v1.3.2/
layout: default
title: Announcing poststruct v1.3.2
description: poststruct v1.3.2 - the coreforge 1.1.4 shell adoption. One identity file, the shell surfaces, baseurl-relative docs permalinks.
version: 1.3.2
nav_order: 1
---

# Announcing poststruct v1.3.2

poststruct now runs on the coreforge 1.1.4 shell.

```bash
npx poststruct@1.3.2
```

## What landed

- **One identity file.** `site.config.js` is the only place the poststruct name and domains live; `coreforge sync` derives the engine configs, webmanifest, and Jekyll config.
- **The shell surfaces.** SSR config is the import adapter; landing shell, nav/footer, paint-scheme presets, and docs layout are the shell's.
- **Baseurl-relative docs permalinks.** The shell's docs lane composes `/poststruct/<permalink>`; the docs follow that convention.
- **coreforge 1.1.4.** The residue gate scans only structural surfaces.

## Verification

- `npm test`, `npm run check`, `npm run build`, and `coreforge doctor` are green.
