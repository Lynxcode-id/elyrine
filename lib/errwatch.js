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

import fs from 'node:fs'
import path from 'node:path'
import util from 'node:util'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkSyntax } from './syntax.js'
import { listGroups } from './backupsc.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LOG_DIR = path.join(ROOT, '.tmp', 'errwatch')
const LOG_FILE = path.join(LOG_DIR, 'error.log')
const WATCH_DIRS = ['plugins', 'lib', 'scrape']
const RING_MAX = 2000
const LOG_MAX_BYTES = 2 * 1024 * 1024
const DEDUPE_MS = 5 * 60 * 1000
const FILE_GAP_MS = 8000
const SEND_GAP_MS = 15000
const QUEUE_MAX = 5
const OWNER_GROUP_TTL = 24 * 3600 * 1000

const ANSI = /\x1B\[[0-9;]*[A-Za-z]/g
const NET = /ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|timeout of \d+ms|Request failed with status code|rate-overlimit|Connection Closed|Stream Errored|Connection Failure/i

const S = global.__errwatch ??= {
  installed: false,
  ring: [],
  queue: [],
  sent: new Map(),
  fileSeen: new Map(),
  handlerSeen: [],
  lastOwnerGroup: null,
  lastCmd: null,
  guard: false,
  pumping: false,
  dropped: 0,
  orig: {}
}

export const getRing = () => S.ring
export const logFile = () => LOG_FILE
export const rootDir = () => ROOT

export function cfg() {
  const d = global.db?.data
  if (!d) return { enabled: true, groupId: null }
  const c = d.errorwatch ??= {}
  if (typeof c.enabled !== 'boolean') c.enabled = true
  if (typeof c.groupId !== 'string') c.groupId = null
  return c
}
export const saveCfg = () => global.db?.write?.().catch(() => { })

export function mask(text) {
  let t = String(text ?? '')
  for (const v of Object.values(global.APIKeys || {})) if (v && String(v).length > 6) t = t.split(String(v)).join('***')
  return t
    .replace(/Bearer\s+[\w.\-]+/gi, 'Bearer ***')
    .replace(/((?:api[_-]?key|apikey|token|secret|password)["']?\s*[=:]\s*["']?)[^\s&"',]+/gi, '$1***')
}

const wita = () => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' }).format(new Date()).replace(/\./g, ':') + ' WITA'
const rel = f => path.relative(ROOT, f).split(path.sep).join('/')

function rotate() {
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > LOG_MAX_BYTES) fs.renameSync(LOG_FILE, LOG_FILE + '.1')
  } catch { }
}

function record(level, text) {
  S.ring.push({ t: Date.now(), level, text })
  if (S.ring.length > RING_MAX) S.ring.splice(0, S.ring.length - RING_MAX)
  if (level === 'error' || level === 'warn') {
    try {
      fs.mkdirSync(LOG_DIR, { recursive: true })
      rotate()
      fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] [${level.toUpperCase()}] ${mask(text)}\n`)
    } catch { }
  }
}

export function clearLogs() {
  S.ring.length = 0
  try { fs.rmSync(LOG_FILE, { force: true }); fs.rmSync(LOG_FILE + '.1', { force: true }) } catch { }
}

export function formatEntry(e) {
  const d = new Date(e.t).toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hourCycle: 'h23' }).replace(/\./g, ':')
  return `[${d}] ${e.level.toUpperCase().padEnd(5)} ${mask(e.text)}`
}

function projectFrame(text) {
  for (const line of text.split('\n')) {
    if (!/^\s+at /.test(line) || /node_modules|node:internal/.test(line)) continue
    const m = line.match(/\(?((?:file:\/\/)?\/[^\s()]+?):(\d+):(\d+)\)?\s*$/)
    if (!m) continue
    const file = decodeURIComponent(m[1].replace(/^file:\/\//, '')).replace(/\?.*$/, '')
    if (file.startsWith(ROOT)) return { file, line: +m[2], col: +m[3] }
  }
  const m = text.match(/((?:file:\/\/)?\/[^\s:()]+\.(?:js|mjs|cjs)):(\d+)/)
  if (m) {
    const file = decodeURIComponent(m[1].replace(/^file:\/\//, '')).replace(/\?.*$/, '')
    if (file.startsWith(ROOT) && !/node_modules/.test(file)) return { file, line: +m[2], col: 0 }
  }
  return null
}

function snippet(f) {
  try {
    const lines = fs.readFileSync(f.file, 'utf8').split('\n')
    const from = Math.max(1, f.line - 2)
    const to = Math.min(lines.length, f.line + 2)
    const out = []
    for (let i = from; i <= to; i++) out.push(`${i === f.line ? '>' : ' '} ${String(i).padStart(4)} | ${lines[i - 1].slice(0, 110)}`)
    return out.join('\n')
  } catch { return '' }
}

const clip = (s, n) => s.length > n ? s.slice(0, n - 3) + '...' : s

function buildAlert({ title, text, extra, frame }) {
  const clean = mask(String(text).replace(ANSI, '')).trim()
  const head = clean.split('\n').find(l => l.trim() && !/^\s+at /.test(l)) || clean.split('\n')[0] || '-'
  const stack = clean.split('\n').filter(l => /^\s+at /.test(l)).slice(0, 5).map(l => l.trim().replace(/file:\/\//g, '').replace(ROOT + '/', '')).join('\n')
  const lc = S.lastCmd && Date.now() - S.lastCmd.at < 90000 ? S.lastCmd : null
  const parts = [
    `🚨 *${title}*`,
    `🕒 ${wita()}`,
    frame ? `📂 ${rel(frame.file)}:${frame.line}${frame.col ? ':' + frame.col : ''}` : null,
    `❗ ${clip(head, 400)}`,
    extra ? clip(mask(extra), 600) : null,
    lc ? `💬 Perintah terakhir: ${clip(lc.text, 80)}` : null,
    frame && snippet(frame) ? '```' + snippet(frame) + '```' : null,
    stack ? '📚 Stack:\n```' + clip(stack, 700) + '```' : null,
    '',
    'Detail lengkap: .getlog error'
  ]
  return clip(parts.filter(x => x !== null).join('\n'), 3500)
}

export function targets() {
  const c = cfg()
  if (c.groupId) return [c.groupId]
  const g = S.lastOwnerGroup
  if (g && Date.now() - g.at < OWNER_GROUP_TTL) return [g.id]
  try { return listGroups().map(x => x.id).slice(0, 2) } catch { return [] }
}

export function markOwnerGroup(jid) { S.lastOwnerGroup = { id: jid, at: Date.now() } }
export function markCommand(chat, text, sender) { S.lastCmd = { chat, text: String(text || ''), sender, at: Date.now() } }

async function pump() {
  if (S.pumping) return
  S.pumping = true
  try {
    let waited = 0
    while (S.queue.length) {
      const conn = global.conn
      if (!conn?.user) {
        if (++waited > 40) { S.queue.length = 0; break }
        await new Promise(r => setTimeout(r, 15000))
        continue
      }
      const text = S.queue.shift()
      const to = targets()
      for (const jid of to) {
        try { await conn.sendMessage(jid, { text }) } catch (e) { S.orig.error?.('[ERRWATCH] gagal kirim alert:', e?.message || e) }
        await new Promise(r => setTimeout(r, 2500))
      }
      await new Promise(r => setTimeout(r, SEND_GAP_MS))
    }
  } finally { S.pumping = false }
}

function enqueue(text) {
  if (!cfg().enabled) return
  if (S.queue.length >= QUEUE_MAX) { S.dropped++; return }
  if (S.dropped) { text += `\n\n(+${S.dropped} error lain ditahan, lihat .getlog error)`; S.dropped = 0 }
  S.queue.push(text)
  pump()
}

function emit({ sig, file, title, text, extra, frame }) {
  const now = Date.now()
  if (now - (S.sent.get(sig) || 0) < DEDUPE_MS) return
  if (file && now - (S.fileSeen.get(file) || 0) < FILE_GAP_MS) return
  S.sent.set(sig, now)
  if (file) S.fileSeen.set(file, now)
  if (S.sent.size > 300) for (const [k, t] of S.sent) if (now - t > DEDUPE_MS) S.sent.delete(k)
  enqueue(buildAlert({ title, text, extra, frame }))
}

function analyzeConsole(text) {
  if (text.startsWith('[ERRWATCH]')) return
  const clean = text.replace(ANSI, '')
  const load = clean.match(/Failed to load plugin (\S+?):/)
  const frame = projectFrame(clean)
  if (load) {
    return emit({ sig: `load:${load[1]}:${clean.slice(0, 120)}`, file: frame?.file || load[1], title: 'PLUGIN GAGAL DIMUAT', text: clean.replace(/^.*?Failed to load plugin\s+\S+?:\s*/s, ''), extra: `🧩 Plugin: ${load[1]}`, frame })
  }
  if (!frame || NET.test(clean)) return
  const head = clean.split('\n').find(l => l.trim() && !/^\s+at /.test(l)) || ''
  const key = head.slice(0, 80)
  setTimeout(() => {
    const t = Date.now()
    if (S.handlerSeen.some(h => t - h.at < 3000 && key.length > 8 && h.text.includes(key))) return
    emit({ sig: `rt:${frame.file}:${frame.line}:${key}`, file: null, title: 'ERROR RUNTIME', text: clean, frame })
  }, 500)
}

export function fromHandler(text, key) {
  const clean = String(text ?? '').replace(ANSI, '')
  S.handlerSeen.push({ at: Date.now(), text: clean })
  if (S.handlerSeen.length > 20) S.handlerSeen.shift()
  const frame = projectFrame(clean)
  emit({ sig: `h:${key || clean.slice(0, 120)}`, file: null, title: 'PLUGIN ERROR', text: clean.replace(/^[\s\S]*?Error Logs:\s*/i, '').replace(/```/g, ''), extra: clean.split(/Error Logs:/i)[0].replace(/[*`]/g, '').trim(), frame })
}

function installConsole() {
  for (const lvl of ['log', 'info', 'warn', 'error', 'debug']) {
    S.orig[lvl] = console[lvl].bind(console)
    console[lvl] = (...args) => {
      S.orig[lvl](...args)
      if (S.guard) return
      S.guard = true
      try {
        const text = util.format(...args).replace(ANSI, '')
        record(lvl === 'info' || lvl === 'debug' ? 'log' : lvl, text)
        if (lvl === 'error') analyzeConsole(text)
      } catch { } finally { S.guard = false }
    }
  }
}

const timers = new Map()
function startWatch() {
  for (const d of WATCH_DIRS) {
    const dir = path.join(ROOT, d)
    if (!fs.existsSync(dir)) continue
    try {
      fs.watch(dir, { recursive: true }, (_ev, name) => {
        if (!name || !/\.(js|mjs|cjs)$/.test(name)) return
        const file = path.join(dir, name)
        clearTimeout(timers.get(file))
        timers.set(file, setTimeout(() => {
          timers.delete(file)
          let code
          try { code = fs.readFileSync(file) } catch { return }
          const err = checkSyntax(code, rel(file))
          if (!err) return
          const m = err.match(/:(\d+)\b/)
          const frame = { file, line: m ? +m[1] : 1, col: 0 }
          emit({ sig: `syn:${file}:${err.slice(0, 100)}`, file, title: 'SYNTAX ERROR', text: err, extra: `📝 Terdeteksi saat file diubah`, frame })
        }, 1200))
      })
    } catch { S.orig.warn?.('[ERRWATCH] fs.watch recursive tidak didukung untuk', d) }
  }
}

function walk(dir) {
  let out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out = out.concat(walk(p))
    else if (/\.(js|mjs|cjs)$/.test(e.name)) out.push(p)
  }
  return out
}

function checkFile(file) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    const t = setTimeout(() => p.kill('SIGKILL'), 20000)
    p.stderr.on('data', c => { err += c })
    p.on('close', code => { clearTimeout(t); resolve(code === 0 ? null : err) })
    p.on('error', () => { clearTimeout(t); resolve(null) })
  })
}

export async function scanAll() {
  const files = WATCH_DIRS.flatMap(d => fs.existsSync(path.join(ROOT, d)) ? walk(path.join(ROOT, d)) : [])
  const syntax = []
  let i = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < files.length) {
      const f = files[i++]
      const err = await checkFile(f)
      if (err) {
        const lines = err.replace(ANSI, '').split('\n').filter(Boolean)
        const m = err.match(/:(\d+)\n/)
        syntax.push({ file: rel(f), line: m ? +m[1] : null, msg: lines.find(l => /Error/.test(l)) || lines[0] })
      }
    }
  }))
  const pluginDir = path.join(ROOT, 'plugins')
  const loaded = new Set(Object.keys(global.plugins || {}))
  const notLoaded = files.filter(f => f.startsWith(pluginDir + path.sep)).map(f => path.relative(pluginDir, f).split(path.sep).join('/')).filter(k => !loaded.has(k))
  return { total: files.length, syntax, notLoaded }
}

export function install() {
  if (S.installed) return S
  S.installed = true
  installConsole()
  startWatch()
  global.errwatchNotify = fromHandler
  return S
}

install()