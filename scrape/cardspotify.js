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

import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * cardspotify(options) → kartu music player iOS (Control Center), template 941x1671
 * sukses: { status: true, buffer (jpeg) }
 * gagal : { status: false, message }
 *
 * options:
 *   title   judul lagu
 *   artist  nama artis (kepanjangan → kepotong + fade di kanan, kayak iOS asli)
 *   cover   URL / path / Buffer
 *   label   teks kecil abu-abu di atas judul (contoh: "harin")
 *   start   menit mulai   → "0:00" / "1:15" / "75" (detik)
 *   end     durasi total  → "3:20" / "200"
 *   remain  true  = kanan tampil sisa waktu "-2:05" (default, kayak iOS)
 *           false = kanan tampil durasi total "3:20"
 *   debug   garis bantu merah
 */

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'cardspotify')

export const DEFAULTS = {
  title: 'Chaleya (From "Jawan")',
  artist: 'Anirudh Ravichander, Arijit Singh, Shilpa Rao',
  cover: '',
  label: '',
  start: '0:00',
  end: '3:20',
  remain: true,
  debug: false
}

const MAX_TITLE = 120
const MAX_ARTIST = 160
const MAX_LABEL = 40

const ASSETS = {
  dir: STORE_DIR,
  template: 'https://raw.githubusercontent.com/its-dinda/image/main/1795953260413.jpeg',
  fontBases: [
    'https://cdn.jsdelivr.net/gh/sahibjotsaggu/San-Francisco-Pro-Fonts@master/',
    'https://raw.githubusercontent.com/sahibjotsaggu/San-Francisco-Pro-Fonts/master/'
  ],
  sf: {
    regular: 'SF-Pro-Text-Regular.otf',
    semibold: 'SF-Pro-Text-Semibold.otf',
    bold: 'SF-Pro-Text-Bold.otf'
  },
  fontFallback: 'https://fonts.gstatic.com/s/inter/v18/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfAZ9hiJ-Ek-_EeA.woff2',
  emoji: 'https://media.githubusercontent.com/media/Ditzzx-vibecoder/entahlah/main/emoji-apple.json'
}

/* ───────── LAYOUT (koordinat asli template 941 x 1671, hasil ukur piksel) ─────────
 * cover  : hijau x129..812, y241..906  (684 x 666, radius ±22)
 * bar    : track x209..731, tinggi 16, tengah y=1063.5
 * teks   : rata kiri sejajar tepi kiri cover (x=129)
 */
const BASE_W = 941
const BASE_H = 1671
const L = {
  cover: { x: 129, y: 241, w: 684, h: 666, r: 22 },
  text: { x: 129, clipR: 818, fade: 46 },
  label: { base: 955, size: 24 },
  title: { base: 994, size: 34 },
  artist: { base: 1032, size: 32 },
  bar: { x: 209, w: 522, cy: 1063.5, h: 16 },
  clean: { x0: 198, x1: 745, yTop: 1046, yBot: 1081 },
  time: { base: 1072, size: 23, left: 129, right: 812 }
}
const COLOR = {
  white: '#ffffff',
  label: 'rgba(255,255,255,0.58)',
  artist: 'rgba(255,255,255,0.66)',
  time: 'rgba(255,255,255,0.60)'
}
const ALPHA = { track: 0.23, fill: 0.78 }

const FAMILY = {}
const warn = (...a) => console.warn('[cardspotify]', ...a)
const font = (size, weight) => {
  const w = weight || 'regular'
  const fam = FAMILY[w] || (w !== 'regular' && FAMILY.bold) || FAMILY.regular || 'sans-serif'
  return `${size}px ${fam}, Helvetica, Arial, sans-serif`
}

function drawText(ctx, text, x, y, size, weight, color) {
  ctx.save()
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(size, weight)
  ctx.fillText(text, x, y)
  if (weight === 'bold' && !FAMILY.bold) {
    ctx.strokeStyle = color
    ctx.lineWidth = size * 0.035
    ctx.lineJoin = 'round'
    ctx.strokeText(text, x, y)
  }
  ctx.restore()
}

const rawUrl = u => u.replace(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/')

async function fetchBuf(url) {
  const res = await fetch(rawUrl(url), { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow', signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(res.status + ' ' + url)
  return Buffer.from(await res.arrayBuffer())
}

async function cached(url, file) {
  const dest = join(ASSETS.dir, file)
  if (existsSync(dest)) return dest
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, await fetchBuf(url))
  return dest
}

function registerFont(path, fam) {
  try {
    GlobalFonts.registerFromPath(path, fam)
    return GlobalFonts.has ? GlobalFonts.has(fam) : true
  } catch (e) {
    return false
  }
}

async function ensureFonts() {
  for (const w of ['regular', 'semibold', 'bold']) {
    if (FAMILY[w]) continue
    for (const base of ASSETS.fontBases) {
      try {
        if (registerFont(await cached(base + ASSETS.sf[w], 'fonts/' + ASSETS.sf[w]), 'CM' + w)) {
          FAMILY[w] = 'CM' + w
          break
        }
      } catch (e) {
        continue
      }
    }
  }
  if (!FAMILY.regular) {
    try {
      if (registerFont(await cached(ASSETS.fontFallback, 'fonts/Inter-Regular.ttf'), 'CMInter')) FAMILY.regular = 'CMInter'
    } catch (e) {
      warn('font gagal diambil, pakai font sistem: ' + e.message)
    }
  }
}

/* ───────── emoji apple + teks campur emoji ───────── */
let emojiMap = null
const emojiCache = new Map()

async function loadEmojiMap() {
  if (emojiMap) return emojiMap
  try {
    emojiMap = JSON.parse(await readFile(await cached(ASSETS.emoji, 'emoji-apple.json'), 'utf-8'))
  } catch (e) {
    warn('emoji json gagal diambil, emoji pakai font sistem: ' + e.message)
    emojiMap = {}
  }
  return emojiMap
}

const emojiToUnicode = e => [...e].map(c => c.codePointAt(0).toString(16).padStart(4, '0')).join('-')

async function getEmojiImage(emoji) {
  if (emojiCache.has(emoji)) return emojiCache.get(emoji)
  const map = await loadEmojiMap()
  const base = emojiToUnicode(emoji)
  const noFe = base.replace(/-fe0f/gi, '')
  const key = [base, noFe, noFe + '-fe0f', base.toUpperCase(), noFe.toUpperCase(), noFe.toUpperCase() + '-FE0F'].find(v => map[v])
  let img = null
  if (key) {
    try {
      img = await loadImage(Buffer.from(map[key], 'base64'))
    } catch (e) {
      img = null
    }
  }
  emojiCache.set(emoji, img)
  return img
}

async function drawAppleEmoji(ctx, emoji, cx, cy, size, color) {
  const img = await getEmojiImage(emoji)
  if (!img) {
    ctx.save()
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = size * 0.85 + 'px sans-serif'
    ctx.fillText(emoji, cx, cy)
    ctx.restore()
    return
  }
  ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size)
}

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const EMOJI_TEST = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|⃣/u
const emojiAdv = fs => fs * 1.05

function toRuns(text) {
  const runs = []
  for (const { segment } of SEGMENTER.segment(text)) {
    const e = EMOJI_TEST.test(segment)
    const last = runs[runs.length - 1]
    if (!e && last && !last.e) last.t += segment
    else runs.push({ t: segment, e })
  }
  return runs
}

function measureRuns(ctx, text, fs, weight) {
  ctx.font = font(fs, weight || 'regular')
  let w = 0
  for (const r of toRuns(text)) w += r.e ? emojiAdv(fs) : ctx.measureText(r.t).width
  return w
}

async function drawRuns(ctx, text, x, base, fs, weight, color) {
  let cx = x
  for (const r of toRuns(text)) {
    if (r.e) {
      await drawAppleEmoji(ctx, r.t, cx + emojiAdv(fs) / 2, base - fs * 0.32, emojiAdv(fs), color)
      cx += emojiAdv(fs)
    } else {
      drawText(ctx, r.t, cx, base, fs, weight, color)
      ctx.font = font(fs, weight)
      cx += ctx.measureText(r.t).width
    }
  }
}

/**
 * teks rata kiri. Kalau lebih lebar dari area (clipR) → dipotong + fade halus di kanan,
 * persis kayak teks panjang di player iOS (bukan titik-titik "…").
 */
async function drawClipped(ctx, text, x, base, fs, weight, color, clipR, fade, s) {
  const maxW = clipR - x
  const w = measureRuns(ctx, text, fs, weight)
  if (w <= maxW) return drawRuns(ctx, text, x, base, fs, weight, color)

  const pad = Math.ceil(fs * 0.5)
  const top = Math.floor(base - fs * 1.1)
  const hh = Math.ceil(fs * 1.5)
  const off = createCanvas(Math.ceil(maxW) + 2, hh)
  const oc = off.getContext('2d')
  await drawRuns(oc, text, 0, base - top, fs, weight, color)
  const fw = Math.min(fade, maxW)
  const g = oc.createLinearGradient(maxW - fw, 0, maxW, 0)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  oc.globalCompositeOperation = 'destination-in'
  oc.fillStyle = g
  oc.fillRect(0, 0, maxW, hh)
  oc.fillStyle = 'rgba(0,0,0,0)'
  oc.fillRect(maxW, 0, 2, hh)
  ctx.drawImage(off, x, top)
  void pad
  void s
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height)
  const sw = w / s
  const sh = h / s
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

async function loadSrc(src, label) {
  if (!src) return null
  try {
    if (Buffer.isBuffer(src)) return await loadImage(src)
    if (/^https?:\/\//.test(src)) return await loadImage(await fetchBuf(src))
    return await loadImage(await readFile(resolve(process.cwd(), src)))
  } catch (e) {
    warn(label + ' gagal dibaca, dilewati: ' + e.message)
    return null
  }
}

/* ───────── waktu ───────── */
function parseTime(v) {
  if (v == null) return NaN
  if (typeof v === 'number') return Math.max(0, Math.round(v))
  const str = String(v).trim().replace(/[.,]/g, ':')
  if (!str) return NaN
  if (/^\d+$/.test(str)) return parseInt(str, 10)
  const parts = str.split(':').map(p => parseInt(p, 10))
  if (parts.some(isNaN) || parts.length > 3) return NaN
  return parts.reduce((a, p) => a * 60 + p, 0)
}

function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const ss = String(sec % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/* ───────── template ───────── */
let templateImg = null

async function loadTemplate() {
  if (templateImg) return templateImg
  const ext = (ASSETS.template.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [0, 'jpeg'])[1].toLowerCase()
  templateImg = await loadImage(await cached(ASSETS.template, 'template-ctrl.' + ext))
  return templateImg
}

/**
 * Bar progress di template sudah "kepanggang" (terisi ±35%).
 * Area bar dihapus dengan interpolasi vertikal dari piksel di atas & bawahnya
 * (background-nya blur halus, jadi hasilnya mulus), lalu bar digambar ulang.
 */
function cleanBar(ctx, s) {
  const c = L.clean
  const x0 = Math.round(c.x0 * s)
  const x1 = Math.round(c.x1 * s)
  const yt = Math.round(c.yTop * s)
  const yb = Math.round(c.yBot * s)
  const w = x1 - x0
  const h = yb - yt + 1
  const img = ctx.getImageData(x0, yt, w, h)
  const d = img.data
  for (let x = 0; x < w; x++) {
    const a = x * 4
    const b = ((h - 1) * w + x) * 4
    for (let y = 1; y < h - 1; y++) {
      const t = y / (h - 1)
      const o = (y * w + x) * 4
      d[o] = d[a] + (d[b] - d[a]) * t
      d[o + 1] = d[a + 1] + (d[b + 1] - d[a + 1]) * t
      d[o + 2] = d[a + 2] + (d[b + 2] - d[a + 2]) * t
      d[o + 3] = 255
    }
  }
  ctx.putImageData(img, x0, yt)
}

function drawBar(ctx, p, s) {
  const b = L.bar
  const x = b.x * s
  const w = b.w * s
  const h = b.h * s
  const y = (b.cy - b.h / 2) * s
  ctx.save()
  roundRect(ctx, x, y, w, h, h / 2)
  ctx.clip()
  ctx.fillStyle = `rgba(255,255,255,${ALPHA.track})`
  ctx.fillRect(x, y, w, h)
  if (p > 0) {
    ctx.fillStyle = `rgba(255,255,255,${ALPHA.fill})`
    ctx.fillRect(x, y, w * p, h)
  }
  ctx.restore()
}

async function renderCard(opts) {
  const I = Object.assign({}, DEFAULTS, opts || {})

  const startSec = parseTime(I.start)
  const endSec = parseTime(I.end)
  if (isNaN(startSec)) throw new Error('Format menit mulai salah, contoh: 1:15')
  if (isNaN(endSec) || endSec <= 0) throw new Error('Format menit akhir salah, contoh: 3:20')
  if (startSec > endSec) throw new Error('Menit mulai (' + fmtTime(startSec) + ') tidak boleh lebih besar dari menit akhir (' + fmtTime(endSec) + ')')
  const cur = startSec
  const p = cur / endSec
  const leftTxt = fmtTime(cur)
  const rightTxt = I.remain === false ? fmtTime(endSec) : '-' + fmtTime(endSec - cur)

  await ensureFonts()
  if (EMOJI_TEST.test(I.title + I.artist + I.label)) await loadEmojiMap()

  const tpl = await loadTemplate()
  const W = tpl.width
  const H = tpl.height
  const s = W / BASE_W
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(tpl, 0, 0, W, H)

  cleanBar(ctx, s)
  drawBar(ctx, p, s)

  const cover = await loadSrc(I.cover, 'cover')
  if (cover) {
    const c = L.cover
    ctx.save()
    roundRect(ctx, (c.x - 2) * s, (c.y - 2) * s, (c.w + 4) * s, (c.h + 4) * s, (c.r + 2) * s)
    ctx.clip()
    drawCover(ctx, cover, (c.x - 2) * s, (c.y - 2) * s, (c.w + 4) * s, (c.h + 4) * s)
    ctx.restore()
  }

  const T = L.text
  const label = String(I.label || '').trim()
  if (label) await drawClipped(ctx, label, T.x * s, L.label.base * s, L.label.size * s, 'regular', COLOR.label, T.clipR * s, T.fade * s, s)
  await drawClipped(ctx, String(I.title), T.x * s, L.title.base * s, L.title.size * s, 'semibold', COLOR.white, T.clipR * s, T.fade * s, s)
  await drawClipped(ctx, String(I.artist), T.x * s, L.artist.base * s, L.artist.size * s, 'regular', COLOR.artist, T.clipR * s, T.fade * s, s)

  const tm = L.time
  await drawRuns(ctx, leftTxt, tm.left * s, tm.base * s, tm.size * s, 'regular', COLOR.time)
  const rw = measureRuns(ctx, rightTxt, tm.size * s, 'regular')
  await drawRuns(ctx, rightTxt, tm.right * s - rw, tm.base * s, tm.size * s, 'regular', COLOR.time)

  if (I.debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,0,0,0.75)'
    ctx.lineWidth = 1
    for (const y of [L.label.base, L.title.base, L.artist.base, L.time.base, L.bar.cy]) {
      ctx.beginPath()
      ctx.moveTo(0, y * s)
      ctx.lineTo(W, y * s)
      ctx.stroke()
    }
    for (const x of [T.x, T.clipR, L.bar.x, L.bar.x + L.bar.w]) {
      ctx.beginPath()
      ctx.moveTo(x * s, 0)
      ctx.lineTo(x * s, H)
      ctx.stroke()
    }
    ctx.strokeRect(L.cover.x * s, L.cover.y * s, L.cover.w * s, L.cover.h * s)
    ctx.restore()
  }

  return canvas.encode('jpeg', 95)
}

export default async function cardspotify(options) {
  try {
    const opt = Object.assign({}, options || {})
    opt.title = String(opt.title == null ? '' : opt.title).trim().slice(0, MAX_TITLE)
    opt.artist = String(opt.artist == null ? '' : opt.artist).trim().slice(0, MAX_ARTIST)
    opt.label = String(opt.label == null ? '' : opt.label).trim().slice(0, MAX_LABEL)
    if (!opt.title) return { status: false, message: 'Judul lagu kosong' }
    if (!opt.artist) return { status: false, message: 'Nama artis kosong' }
    if (!opt.cover) return { status: false, message: 'Foto cover kosong' }

    const buffer = await renderCard(opt)
    return { status: true, buffer }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}

/** helper yang dipakai bareng scrape lain (cardspotifyvid) */
export const kit = {
  ensureFonts,
  loadEmojiMap,
  drawRuns,
  measureRuns,
  drawClipped,
  roundRect,
  drawCover,
  loadSrc,
  fetchBuf,
  font,
  EMOJI_TEST
}
