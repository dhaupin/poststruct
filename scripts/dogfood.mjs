#!/usr/bin/env node
// scripts/dogfood.mjs - the tool grades its own baked site at zero warnings.
// The pack is armed from a throwaway config, so the repo root is never written
// and the audit reads exactly what the deploy lane serves.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DIST = join(ROOT, 'web', 'dist')
if (!existsSync(DIST)) {
  console.error('dogfood: no web/dist - run `npm run build:web` first')
  process.exit(2)
}

const packDir = join(ROOT, 'packs', 'public', 'prose')
const cwd = mkdtempSync(join(tmpdir(), 'poststruct-dogfood-'))
writeFileSync(join(cwd, 'poststruct.config.json'), JSON.stringify({ packs: [packDir] }, null, 2) + '\n')
const res = spawnSync(process.execPath, [join(ROOT, 'bin', 'cli.mjs'), 'audit', DIST, '--max-warnings', '0'], { cwd, encoding: 'utf8' })
rmSync(cwd, { recursive: true, force: true })
process.stdout.write(res.stdout || '')
process.stderr.write(res.stderr || '')
process.exit(res.status ?? 1)
