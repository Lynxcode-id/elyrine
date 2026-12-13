/*
  ERINE-AI • ELYRINE
  WhatsApp Bot Multi-Device · Node.js ESM

  Developer   Arman Maulana (Lynx decode)
  Versi       2.3.7
  Lisensi     ELYRINE Source-Available Non-Commercial v1.0
  Copyright   © 2026 Arman Maulana

  Didirikan di atas Elyra Labs & ekosistemnya.
  Komunitas   General District (induk) · INF Project · Elyra Labs
  Engine      elyrine-baileys, fork Baileys yang dikustom
              sesuai kebutuhan bot ini.

  Dilarang menjual, menyewakan, atau merebrand tanpa
  izin tertulis dari developer. Jangan hapus kredit ini.
*/

import { existsSync, readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { spawnSync } from 'child_process'

const ROOT = dirname(fileURLToPath(import.meta.url))
const MAX_TRIES = 3
let tries = 0

export function missingDeps() {
  let pkg
  try { pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) } catch { return [] }
  const names = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })
  return names.filter(n => !existsSync(join(ROOT, 'node_modules', n, 'package.json')))
}

const npm = (args) => spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
  cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32'
})

export function ensureDeps() {
  let miss = missingDeps()
  if (!miss.length) return true
  if (tries >= MAX_TRIES) {
    console.error(`[bootstrap] sudah ${MAX_TRIES}x gagal install, lanjut start tanpa: ${miss.join(', ')}`)
    return false
  }
  tries++
  console.log(`[bootstrap] ${miss.length} modul hilang (${miss.slice(0, 6).join(', ')}${miss.length > 6 ? ', ...' : ''}). Menjalankan npm install...`)
  let r = npm(['install', '--no-audit', '--no-fund'])
  if (r.error || r.status !== 0) {
    if (r.error) { console.error('[bootstrap] npm tidak bisa dijalankan:', r.error.message); return false }
    console.warn('[bootstrap] npm install gagal, coba ulang dengan --legacy-peer-deps...')
    r = npm(['install', '--no-audit', '--no-fund', '--legacy-peer-deps'])
  }
  miss = missingDeps()
  if (miss.length) { console.error(`[bootstrap] masih hilang: ${miss.join(', ')}`); return false }
  console.log('[bootstrap] semua modul lengkap.')
  return true
}
