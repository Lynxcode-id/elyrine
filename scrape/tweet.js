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
import { writeFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * tweet(options) → screenshot tweet palsu (meme), mentahan 4:5
 * return sukses: { status: true, buffer (png 1080x1350) }
 * return gagal : { status: false, message }
 *
 * options (semua opsional kecuali text):
 *   name, username, verified, avatar (URL/path/Buffer), text, image (URL/path/Buffer),
 *   placeholder, time, date, source, stats ([{n,label}]), badgeColor, debug
 */

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'tweet')

export const DEFAULTS = {
  name: 'name',
  username: 'notfound',
  verified: false,
  avatar: '',
  text: 'i love you 🥺',
  image: '',
  placeholder: false,
  time: '10.20',
  date: '18/07/21',
  source: 'Twitter for iPhone',
  stats: [{ n: '0', label: 'Retweets' }, { n: '0', label: 'Likes' }],
  badgeColor: '#1d9bf0',
  debug: false
}

const MAX_NAME = 60
const MAX_USER = 40
const MAX_TEXT = 320

/* ============================== ASSETS ============================== */
const ASSETS = {
  dir: STORE_DIR,
  template: 'https://raw.githubusercontent.com/its-dinda/image/main/1795331607981.jpeg',
  fontBases: [
    'https://cdn.jsdelivr.net/gh/sahibjotsaggu/San-Francisco-Pro-Fonts@master/',
    'https://raw.githubusercontent.com/sahibjotsaggu/San-Francisco-Pro-Fonts/master/'
  ],
  sf: { regular: 'SF-Pro-Text-Regular.otf', bold: 'SF-Pro-Text-Bold.otf' },
  fontFallback: 'https://fonts.gstatic.com/s/inter/v18/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfAZ9hiJ-Ek-_EeA.woff2',
  emoji: 'https://media.githubusercontent.com/media/Ditzzx-vibecoder/entahlah/main/emoji-apple.json'
}

/* ============================== LAYOUT ============================== */
const W = 1080
const H = 1350
const L = {
  left: 120.6, right: 959.4,
  avatar: { cx: 180.5, cy: 200, r: 62.5 },
  nameX: 264, nameMaxRight: 915, nameBase: 190.5, userBase: 233,
  bodyBase: 349, lineH: 58, photoGap: 51, photoTopNoText: 305,
  photo: { x: 120.6, w: 838.8, bottom: 1016, r: 27, minH: 260 },
  clearMid: [100, 280, 880, 786],
  clearMeta: [100, 1068, 880, 58],
  clearStats: [100, 1152, 880, 86],
  box: { retweets: [165, 1160, 190, 75], likes: [445, 1160, 120, 75], source: [385, 1066, 350, 60], title: [470, 28, 145, 60] },
  ref: { name: 0.618, user: 1.203, body: 1.293 },
  gapNumLabel: 12.5, gapStat: 17.5
}

/* ============================== FONT ============================== */
const FAMILY = {}
const warn = (...a) => console.warn('[tweet]', ...a)
const font = (size, weight) => `${size}px ${FAMILY[weight || 'regular'] || FAMILY.regular || 'sans-serif'}, Helvetica, Arial, sans-serif`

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
  if (FAMILY.regular && FAMILY.bold) return
  const dir = join(ASSETS.dir, 'fonts')
  await mkdir(dir, { recursive: true })
  const local = (await readdir(dir)).filter(f => /\.(otf|ttf|woff2?)$/i.test(f))
  const re = { regular: /(chirp|tweet|twitter).*regular/i, bold: /(chirp|tweet|twitter).*(bold|heavy)/i }
  for (const w of ['regular', 'bold']) {
    const f = local.find(x => re[w].test(x))
    if (f && registerFont(join(dir, f), 'Tw' + w)) FAMILY[w] = 'Tw' + w
  }
  for (const w of ['regular', 'bold']) {
    if (FAMILY[w]) continue
    for (const base of ASSETS.fontBases) {
      try {
        if (registerFont(await cached(base + ASSETS.sf[w], 'fonts/' + ASSETS.sf[w]), 'SF' + w)) {
          FAMILY[w] = 'SF' + w
          break
        }
      } catch (e) {
        continue
      }
    }
  }
  if (!FAMILY.regular) {
    try {
      if (registerFont(await cached(ASSETS.fontFallback, 'fonts/Inter-Regular.ttf'), 'InterRegular')) FAMILY.regular = 'InterRegular'
    } catch (e) {
      warn('font gagal diambil, pakai font sistem: ' + e.message)
    }
  }
}

/* ============================== EMOJI ============================== */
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

async function drawAppleEmoji(ctx, emoji, cx, cy, size) {
  const img = await getEmojiImage(emoji)
  if (!img) {
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = (size * 0.85) + 'px sans-serif'
    ctx.fillText(emoji, cx, cy)
    ctx.restore()
    return
  }
  ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size)
}

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const EMOJI_TEST = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\u20E3/u
const emojiAdv = fs => fs * 1.05

function toRuns(text) {
  const runs = []
  for (const seg of SEGMENTER.segment(text)) {
    const segment = seg.segment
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
      await drawAppleEmoji(ctx, r.t, cx + emojiAdv(fs) / 2, base - fs * 0.32, emojiAdv(fs))
      cx += emojiAdv(fs)
    } else {
      drawText(ctx, r.t, cx, base, fs, weight, color)
      ctx.font = font(fs, weight)
      cx += ctx.measureText(r.t).width
    }
  }
}

function ellipsize(ctx, s, maxW, fs, weight) {
  if (measureRuns(ctx, s, fs, weight || 'regular') <= maxW) return s
  const g = [...SEGMENTER.segment(s)].map(x => x.segment)
  while (g.length && measureRuns(ctx, g.join('').trimEnd() + '…', fs, weight || 'regular') > maxW) g.pop()
  return g.join('').trimEnd() + '…'
}

function wrapText(ctx, text, maxW, fs, weight) {
  const lines = []
  for (const para of String(text).split('\n')) {
    let cur = ''
    for (const word of para.split(' ')) {
      const test = cur ? cur + ' ' + word : word
      if (!cur || measureRuns(ctx, test, fs, weight || 'regular') <= maxW) {
        cur = test
        continue
      }
      lines.push(cur)
      cur = word
    }
    lines.push(cur)
  }
  const out = []
  for (const l of lines) {
    if (measureRuns(ctx, l, fs, weight || 'regular') <= maxW) {
      out.push(l)
      continue
    }
    let chunk = ''
    for (const seg of SEGMENTER.segment(l)) {
      const segment = seg.segment
      if (chunk && measureRuns(ctx, chunk + segment, fs, weight || 'regular') > maxW) {
        out.push(chunk)
        chunk = ''
      }
      chunk += segment
    }
    out.push(chunk)
  }
  return out
}

/* ============================== HELPER GAMBAR ============================== */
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

function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height)
  const sw = w / s
  const sh = h / s
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

const px = (ctx, x, y) => {
  const d = ctx.getImageData(x, y, 1, 1).data
  return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'
}

function inkBox(ctx, box, thr) {
  const x = box[0], y = box[1], w = box[2], h = box[3]
  thr = thr || 190
  const d = ctx.getImageData(x, y, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (d[(j * w + i) * 4] < thr) {
        if (i < x0) x0 = i
        if (i > x1) x1 = i
        if (j < y0) y0 = j
        if (j > y1) y1 = j
      }
    }
  }
  return x1 < 0 ? null : { x: x + x0, y: y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1, bottom: y + y1 + 1 }
}

function darkest(ctx, box) {
  const d = ctx.getImageData(box[0], box[1], box[2], box[3]).data
  let best = 999
  let c = [15, 20, 25]
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] + d[i + 1] + d[i + 2]
    if (l < best) {
      best = l
      c = [d[i], d[i + 1], d[i + 2]]
    }
  }
  return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'
}

function fitSize(ctx, text, weight, targetW) {
  ctx.font = font(100, weight)
  const w = ctx.measureText(text).width
  return w ? 100 * targetW / w : 36
}

function drawBadge(ctx, cx, cy, s, color) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.fillStyle = color
  ctx.beginPath()
  const R = s / 2
  for (let i = 0; i <= 360; i += 2) {
    const t = i * Math.PI / 180
    const r = R * (0.94 + 0.06 * Math.cos(8 * t))
    if (i) ctx.lineTo(r * Math.cos(t), r * Math.sin(t))
    else ctx.moveTo(r, 0)
  }
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = s * 0.11
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-0.24 * s, 0.02 * s)
  ctx.lineTo(-0.07 * s, 0.19 * s)
  ctx.lineTo(0.26 * s, -0.17 * s)
  ctx.stroke()
  ctx.restore()
}

/* ============================== RENDER ============================== */
let templateImg = null

async function loadTemplate() {
  if (templateImg) return templateImg
  const src = ASSETS.template
  const ext = (src.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [0, 'png'])[1].toLowerCase()
  templateImg = await loadImage(await cached(src, 'template-4x5.' + ext))
  return templateImg
}

async function renderTweet(opts) {
  const I = Object.assign({}, DEFAULTS, opts || {})
  await ensureFonts()
  if (/\p{Extended_Pictographic}/u.test(String(I.text) + String(I.name))) await loadEmojiMap()

  const tpl = await loadTemplate()
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const s = Math.max(W / tpl.width, H / tpl.height)
  ctx.drawImage(tpl, (W - tpl.width * s) / 2, (H - tpl.height * s) / 2, tpl.width * s, tpl.height * s)

  const rt = inkBox(ctx, L.box.retweets)
  const lk = inkBox(ctx, L.box.likes)
  const sc = inkBox(ctx, L.box.source)
  const RW = rt ? rt.w : 153
  const C = {
    bg: px(ctx, 600, 340),
    grayBox: px(ctx, 540, 700),
    ink: darkest(ctx, L.box.title),
    gray: rt ? darkest(ctx, L.box.retweets) : '#6b6b6b',
    labelSize: rt && lk ? (fitSize(ctx, 'Retweets', 'regular', rt.w) + fitSize(ctx, 'Likes', 'regular', lk.w)) / 2 : 36.5,
    labelBase: rt ? rt.bottom : 1210,
    metaSize: sc ? fitSize(ctx, '· Twitter for iPhone', 'regular', sc.w) : 33,
    metaBase: sc ? sc.bottom : 1108,
    nameSize: fitSize(ctx, 'name', 'bold', RW * L.ref.name),
    userSize: fitSize(ctx, '@notfound', 'regular', RW * L.ref.user),
    bodySize: fitSize(ctx, 'i love you', 'regular', RW * L.ref.body)
  }

  ctx.fillStyle = C.bg
  for (const r of [L.clearMid, L.clearMeta, L.clearStats]) ctx.fillRect(r[0], r[1], r[2], r[3])

  const av = await loadSrc(I.avatar, 'avatar')
  if (av) {
    const a = L.avatar
    ctx.save()
    ctx.beginPath()
    ctx.arc(a.cx, a.cy, a.r, 0, Math.PI * 2)
    ctx.clip()
    drawCover(ctx, av, a.cx - a.r, a.cy - a.r, a.r * 2, a.r * 2)
    ctx.restore()
  }

  const badgeS = C.nameSize * 0.82
  const badgeGap = 9
  const nameMax = L.nameMaxRight - L.nameX - (I.verified ? badgeS + badgeGap : 0)
  const nameTxt = ellipsize(ctx, String(I.name), nameMax, C.nameSize, 'bold')
  await drawRuns(ctx, nameTxt, L.nameX, L.nameBase, C.nameSize, 'bold', C.ink)
  if (I.verified) {
    const nw = measureRuns(ctx, nameTxt, C.nameSize, 'bold')
    drawBadge(ctx, L.nameX + nw + badgeGap + badgeS / 2, L.nameBase - C.nameSize * 0.33, badgeS, I.badgeColor)
  }
  const user = ellipsize(ctx, '@' + String(I.username).replace(/^@+/, ''), L.nameMaxRight - L.nameX, C.userSize)
  await drawRuns(ctx, user, L.nameX, L.userBase, C.userSize, 'regular', C.gray)

  const img = await loadSrc(I.image, 'gambar')
  const hasPhoto = !!img || I.placeholder
  const P = L.photo
  const maxLines = hasPhoto
    ? Math.floor((P.bottom - P.minH - L.photoGap - L.bodyBase) / L.lineH) + 1
    : Math.floor((1030 - L.bodyBase) / L.lineH) + 1
  const bodyW = L.right - L.left
  const raw = String(I.text || '').trim()
  let lines = raw ? wrapText(ctx, raw, bodyW, C.bodySize) : []
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    lines[maxLines - 1] = ellipsize(ctx, lines[maxLines - 1] + '…', bodyW, C.bodySize)
  }
  for (let i = 0; i < lines.length; i++) await drawRuns(ctx, lines[i], L.left, L.bodyBase + i * L.lineH, C.bodySize, 'regular', C.ink)

  const photoTop = lines.length ? L.bodyBase + L.lineH * (lines.length - 1) + L.photoGap : L.photoTopNoText
  const photoH = P.bottom - photoTop
  if (hasPhoto) {
    ctx.save()
    roundRect(ctx, P.x, photoTop, P.w, photoH, P.r)
    ctx.clip()
    if (img) drawCover(ctx, img, P.x, photoTop, P.w, photoH)
    else {
      ctx.fillStyle = C.grayBox
      ctx.fillRect(P.x, photoTop, P.w, photoH)
    }
    ctx.restore()
  }

  const meta = [I.time, I.date, I.source].map(v => String(v || '').trim()).filter(Boolean).join(' · ')
  if (meta) {
    const mw = measureRuns(ctx, meta, C.metaSize)
    const ms = C.metaSize * Math.min(1, bodyW / mw)
    await drawRuns(ctx, meta, L.left, C.metaBase, ms, 'regular', C.gray)
  }

  const stats = (I.stats || []).filter(x => x && (String(x.n === undefined || x.n === null ? '' : x.n) !== '' || x.label))
  if (stats.length) {
    const numStr = v => String(v === undefined || v === null ? '' : v)
    const widthAt = fs => stats.reduce((w, st, i) =>
      w + measureRuns(ctx, numStr(st.n), fs, 'bold') + L.gapNumLabel + measureRuns(ctx, numStr(st.label), fs, 'regular') + (i < stats.length - 1 ? L.gapStat : 0), 0)
    const fs = C.labelSize * Math.min(1, bodyW / widthAt(C.labelSize))
    let x = L.left
    for (const st of stats) {
      const n = numStr(st.n)
      const lb = numStr(st.label)
      await drawRuns(ctx, n, x, C.labelBase, fs, 'bold', C.ink)
      x += measureRuns(ctx, n, fs, 'bold') + L.gapNumLabel
      await drawRuns(ctx, lb, x, C.labelBase, fs, 'regular', C.gray)
      x += measureRuns(ctx, lb, fs, 'regular') + L.gapStat
    }
  }

  if (I.debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,0,0,0.7)'
    ctx.lineWidth = 1
    for (const y of [L.nameBase, L.userBase, L.bodyBase, C.labelBase, C.metaBase]) {
      ctx.beginPath()
      ctx.moveTo(100, y)
      ctx.lineTo(980, y)
      ctx.stroke()
    }
    ctx.strokeRect(P.x, photoTop, P.w, photoH)
    ctx.strokeRect(L.left, 0, 0, H)
    ctx.strokeRect(L.right, 0, 0, H)
    ctx.restore()
  }

  return canvas.encode('png')
}

export default async function tweet(options) {
  try {
    const opt = Object.assign({}, options || {})
    opt.name = String(opt.name || DEFAULTS.name).slice(0, MAX_NAME)
    opt.username = String(opt.username || DEFAULTS.username).replace(/^@+/, '').slice(0, MAX_USER)
    opt.text = String(opt.text == null ? '' : opt.text).slice(0, MAX_TEXT)
    if (!opt.text.trim()) return { status: false, message: 'Teks tweet kosong' }

    const buffer = await renderTweet(opt)
    return { status: true, buffer }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}
