---
permalink: discussions/announcing-v1.5.0/
layout: default
title: Announcing poststruct v1.5.0
description: poststruct v1.5.0 adds --max-warnings, so a pack's voice rules can gate a build instead of only reporting, and turns the audit on its own site in CI.
version: 1.5.0
nav_order: 1
---

# Announcing poststruct v1.5.0

v1.4.0 shipped the prose pack, and the pack ships its taste rules at `warn`. That was the right default: pointing a new rule at a site that has never seen it should produce a backlog, not a red build. It also left the loop open. A tree could clean its filler words once and then never notice the next seven, because the exit code only ever answered to FAILs.

v1.5.0 closes it with one flag.

## `--max-warnings <n>`

`poststruct audit dist --max-warnings 0` exits `1` when the warn count exceeds the budget, and the refusal names both numbers. Leave the flag off and nothing changes: the budget is unlimited by default, which is the behavior every version before this one had.

The flag composes with the pack rather than replacing it. The rules stay where they were declared, the config `checks` map still promotes or demotes any single id, and the budget decides only whether the resulting warn count is acceptable. A budget never rescues a FAIL: a tree with one fail exits 1 whatever `n` says, which keeps the two halves honest about what they are.

`--json` gained the verdict with it. `ok` is the answer the exit code encodes, and `maxWarnings` is the budget or `null` when none was set, so a lane can read the result instead of recounting findings. Five fixtures in `test/cli-run.mjs` pin the contract: a warns-only tree passes unbudgeted, refuses at `0`, passes at `1`, a generous budget leaves a failing tree failing, and a non-numeric budget exits `2` naming the flag.

## The tool audits itself on every pull request

The second half of the release is the dogfood. `npm run dogfood` audits poststruct's own baked site with the prose pack armed and `--max-warnings 0`, and the `test` lane runs it on every pull request.

Pointing it at our own pages found sixteen warnings and no fails: seven `actually`, one `just`, a source filename and a bare `npm install` in prose, two descriptions under the 70-character floor, og:image without its dims, and no skip link. Every one is fixed in this release. The landing copy now passes the same bar it asks of every adopter, and a rule that regresses on the tool's own site fails before it can reach a consumer's build.

That is the whole argument for the flag: the audit is only worth trusting if the thing that runs it is held to it.
