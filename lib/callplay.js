/*
  ERINE-AI • ELYRINE
  WhatsApp Bot Multi-Device · Node.js ESM

  Developer   Arman Maulana (Lynx decode)
  Versi       2.0.7
  Lisensi     ELYRINE Source-Available Non-Commercial v1.0
  Copyright   © 2026 Arman Maulana

  Didirikan di atas Elyra Labs & ekosistemnya.
  Komunitas   General District (induk) · INF Project · Elyra Labs
  Engine      elyrine-baileys, fork Baileys yang dikustom
              sesuai kebutuhan bot ini.

  Dilarang menjual, menyewakan, atau merebrand tanpa
  izin tertulis dari developer. Jangan hapus kredit ini.
*/

import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { spawn } from 'child_process'

const ROOT = process.cwd()
const RES_DIR = path.join(ROOT, 'voip-resources')
const TMP_DIR = path.join(ROOT, 'tmp')

export const MAX_CONCURRENT = 1
export const MAX_DURATION_MS = 10 * 60 * 1000

export const active = (global.callPlayActive ||= new Map())

let client = null
let clientSock = null

export const tmpAudioPath = ext => {
  fs.mkdirSync(TMP_DIR, { recursive: true })
  return path.join(TMP_DIR, `callplay-${crypto.randomBytes(6).toString('hex')}.${ext || 'mp3'}`)
}

const safeUnlink = file => {
  if (file && file.startsWith(TMP_DIR)) fs.promises.unlink(file).catch(() => {})
}

const WASM_REL = path.join('assets', 'wasm', 'whatsapp.wasm')
const WASM_FILES = ['whatsapp.wasm', 'loader.js', 'worker-modules.js']

const hasWasm = dir => Boolean(dir) && fs.existsSync(path.join(dir, WASM_REL))

function packageRoot() {
  try {
    let dir = path.dirname(fileURLToPath(import.meta.resolve('elyrine-baileys')))
    for (let i = 0; i < 6; i++) {
      const pj = path.join(dir, 'package.json')
      if (fs.existsSync(pj) && /^(elyrine|elyra)-baileys$/.test(JSON.parse(fs.readFileSync(pj, 'utf8')).name)) return dir
      dir = path.dirname(dir)
    }
  } catch {}
  const guess = path.join(ROOT, 'node_modules', 'elyrine-baileys')
  return fs.existsSync(guess) ? guess : null
}

function findWasm(dir, depth = 0) {
  if (!dir || depth > 5) return null
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return null }
  if (entries.some(e => e.isFile() && e.name === 'whatsapp.wasm')) return dir
  for (const e of entries) {
    if (!e.isDirectory() || e.name === '.git') continue
    const hit = findWasm(path.join(dir, e.name), depth + 1)
    if (hit) return hit
  }
  return null
}

let resolvedResources = null

export function resolveResourcesPath() {
  if (resolvedResources && hasWasm(resolvedResources)) return resolvedResources

  const custom = process.env.CALLPLAY_RESOURCES
  if (hasWasm(custom)) return (resolvedResources = custom)
  if (hasWasm(RES_DIR)) return (resolvedResources = RES_DIR)

  const pkg = packageRoot()
  if (hasWasm(pkg)) return (resolvedResources = pkg)

  for (const base of [pkg, RES_DIR]) {
    const found = findWasm(base)
    if (!found) continue
    const target = path.join(RES_DIR, 'assets', 'wasm')
    fs.mkdirSync(target, { recursive: true })
    for (const name of WASM_FILES) {
      const from = path.join(found, name)
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(target, name))
    }
    if (hasWasm(RES_DIR)) return (resolvedResources = RES_DIR)
  }

  throw new Error([
    'File WASM untuk panggilan (whatsapp.wasm) tidak ditemukan.',
    `Taruh whatsapp.wasm, loader.js, dan worker-modules.js di: ${path.join(RES_DIR, 'assets', 'wasm')}`,
    'File itu ada di paket elyrine-baileys (folder assets/wasm). Kalau paketnya tidak membawanya, ambil dari repo resmi elyrine-baileys.'
  ].join('\n'))
}

const AUDIO_CHAIN = [
  'highpass=f=35',
  'lowpass=f=7200',
  'equalizer=f=120:t=q:w=1:g=3',
  'equalizer=f=3200:t=q:w=1.2:g=-2.5',
  'acompressor=threshold=-20dB:ratio=2.5:attack=15:release=200:makeup=2',
  'loudnorm=I=-16:TP=-2:LRA=9',
  'alimiter=limit=0.89'
].join(',')

function runFfmpeg(args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(global.ffmpegPath || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    const timer = setTimeout(() => { proc.kill('SIGKILL'); reject(new Error('ffmpeg timeout')) }, timeoutMs)
    proc.stderr.on('data', d => { err = (err + d).slice(-400) })
    proc.on('error', e => { clearTimeout(timer); reject(e.code === 'ENOENT' ? new Error('ffmpeg tidak terpasang') : e) })
    proc.on('close', code => {
      clearTimeout(timer)
      code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}: ${err.trim().split('\n').pop() || ''}`))
    })
  })
}

export async function prepareAudio(source) {
  const out = tmpAudioPath('wav')
  try {
    await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-vn', '-map_metadata', '-1', '-ac', '1', '-af', AUDIO_CHAIN, '-ar', '16000', '-c:a', 'pcm_s16le', out])
    const st = await fs.promises.stat(out)
    if (!st.size) throw new Error('hasil kosong')
    return { source: out, file: out }
  } catch (e) {
    safeUnlink(out)
    console.error('[CALLPLAY] pemrosesan audio gagal, memakai audio asli:', e.message)
    return null
  }
}

const previousCalls = new Set()

function scrubLibraryState(voip) {
  if (!voip || !previousCalls.size) return 0
  let cleared = 0
  const visit = (owner, key, val) => {
    if (previousCalls.has(val)) { try { owner[key] = null; cleared++ } catch {} ; return }
    if (val instanceof Map) {
      for (const [k, v] of [...val]) if (previousCalls.has(v) || previousCalls.has(k)) { val.delete(k); cleared++ }
    } else if (val instanceof Set) {
      for (const v of [...val]) if (previousCalls.has(v)) { val.delete(v); cleared++ }
    }
  }
  for (const key of Object.keys(voip)) visit(voip, key, voip[key])
  return cleared
}

const isAlreadyActive = e => /already active|sudah aktif|call in progress/i.test(String(e?.message || e))

async function healLibrary(conn, voip) {
  scrubLibraryState(voip)
  for (const fn of ['endAllCalls', 'terminateAll', 'clearCalls']) {
    if (typeof voip?.[fn] === 'function') { try { await voip[fn]() } catch {} }
  }
}

async function dropClient() {
  const old = client
  client = null
  clientSock = null
  if (!old) return
  for (const fn of ['endAllCalls', 'detach']) {
    if (typeof old?.[fn] === 'function') { try { await old[fn]() } catch {} }
  }
}

function userResources() {
  const custom = process.env.CALLPLAY_RESOURCES
  if (hasWasm(custom)) return custom
  if (hasWasm(RES_DIR)) return RES_DIR
  return null
}

async function createClient(conn) {
  const mod = await import('elyrine-baileys')
  const make = mod.makeVoipClient || mod.default?.makeVoipClient
  const VoipClient = mod.VoipClient || mod.default?.VoipClient

  if (typeof make === 'function') {
    const res = userResources()
    try {
      return await make(conn, res ? { resourcesPath: res } : undefined)
    } catch (e) {
      throw new Error(`Gagal menyiapkan VoIP: ${e?.message || e}\nPastikan @roamhq/wrtc terpasang (npm i) dan aset WASM elyrine-baileys ada. Bisa juga taruh whatsapp.wasm, loader.js, worker-modules.js di ${path.join(RES_DIR, 'assets', 'wasm')}`)
    }
  }

  if (typeof VoipClient === 'function') {
    const c = new VoipClient({ resourcesPath: resolveResourcesPath() })
    await c.connectWithSocket(conn)
    return c
  }

  throw new Error('elyrine-baileys ini tidak menyediakan makeVoipClient maupun VoipClient. Jalankan npm i elyrine-baileys@latest.')
}

export async function getClient(conn) {
  if (client && clientSock === conn) return client
  await dropClient()
  const c = await createClient(conn)
  client = c
  clientSock = conn
  return c
}

export function forceEnd(entry, reason = 'stopped') {
  if (!entry || entry.closed) return false
  const call = entry.call
  for (const fn of ['end', 'hangup', 'terminate']) {
    if (typeof call?.[fn] === 'function') {
      try { call[fn](); break } catch {}
    }
  }
  entry.reason = entry.reason || reason
  setTimeout(() => finalize(entry, entry.reason), 3000).unref?.()
  return true
}

function finalize(entry, reason) {
  if (entry.closed) return
  entry.closed = true
  if (entry.call) previousCalls.add(entry.call)
  if (client) scrubLibraryState(client)
  clearTimeout(entry.guard)
  active.delete(entry.id)
  for (const f of entry.files || [entry.file]) safeUnlink(f)
  if (entry.onEnd) {
    Promise.resolve(entry.onEnd(reason)).catch(() => {})
  }
}

export function listActive() {
  return [...active.values()].filter(e => !e.closed)
}

export async function startCall({ conn, target, source, file, files, durationMs, owner, chat, title, onEnd }) {
  const running = listActive()
  if (running.length >= MAX_CONCURRENT) {
    throw new Error('Bot sedang dalam panggilan lain. Tunggu selesai, atau minta owner mematikannya dengan .callstop')
  }
  if (running.some(e => e.owner === owner)) {
    throw new Error('Kamu masih punya panggilan aktif. Matikan dulu dengan .callstop')
  }

  const limit = Math.min(Math.max(durationMs || MAX_DURATION_MS, 5000), MAX_DURATION_MS)
  const place = async voip => voip.call(target, { audioSource: source, repeatAudio: false, durationMs: limit })

  let call
  try {
    let voip = await getClient(conn)
    try {
      call = await place(voip)
    } catch (e) {
      if (!isAlreadyActive(e)) throw e
      await healLibrary(conn, voip)
      try {
        call = await place(voip)
      } catch (e2) {
        if (!isAlreadyActive(e2)) throw e2
        await dropClient()
        voip = await getClient(conn)
        call = await place(voip)
      }
    }
  } catch (e) {
    throw e
  }

  const entry = {
    id: call?.callId || crypto.randomBytes(4).toString('hex'),
    call, target, owner, chat, title, file,
    files: files || (file ? [file] : []),
    startedAt: Date.now(),
    limit,
    onEnd,
    closed: false,
    reason: null
  }
  active.set(entry.id, entry)

  entry.guard = setTimeout(() => forceEnd(entry, 'timeout'), limit + 15000)
  entry.guard.unref?.()

  call.on?.('ended', reason => finalize(entry, String(reason || entry.reason || 'ended')))
  call.on?.('error', err => {
    entry.reason = entry.reason || `error: ${err?.message || err}`
    forceEnd(entry, entry.reason)
  })

  return entry
}
