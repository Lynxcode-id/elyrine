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

import { createCanvas, loadImage } from '@napi-rs/canvas'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * fakeplaylist(options) → screenshot playlist musik palsu (mockup miring),
 * foto ditempel menggantikan kotak putih "Photo" yang miring di template.
 *
 * FIX celah putih:
 *  1. Foto di-warp ke quad yang DIPERBESAR (bleed) supaya melewati tepi kotak putih.
 *  2. Hasil warp dipotong pakai MASK yang dideteksi otomatis dari piksel terang
 *     template (+ dilasi) digabung dengan poligon quad asli, jadi tidak ada sisa
 *     putih sekecil apa pun dan foto tidak bocor ke area gelap di luar kotak.
 *
 * return sukses: { status: true, buffer (jpeg) }
 * return gagal : { status: false, message }
 *
 * options: photo (URL/path/Buffer, wajib), debug
 */

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'fakeplaylist')

export const DEFAULTS = {
  photo: '',
  debug: false
}

const ASSETS = {
  dir: STORE_DIR,
  template: 'https://raw.githubusercontent.com/its-dinda/image/main/1795360346038.jpeg'
}

const REF_W = 676
const REF_H = 1200
const QUAD_REF = {
  tl: { x: -45, y: 148 },
  tr: { x: 419, y: 94 },
  br: { x: 473, y: 558 },
  bl: { x: 9, y: 612 }
}

const PHOTO_BLEED = 45     // foto digambar sebesar ini lebih besar dari quad (nanti dipotong mask)
const SEARCH_MARGIN = 40   // area pencarian piksel putih di sekitar quad
const BRIGHT_THRESHOLD = 90 // luminance di atas ini dianggap "putih placeholder"
const DILATE = 3           // pelebaran mask biar tepi anti-alias ikut tertutup

const warn = (...a) => console.warn('[fakeplaylist]', ...a)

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

function triangleAffine(s0, s1, s2, d0, d1, d2) {
  const x0 = s0.x, y0 = s0.y, x1 = s1.x, y1 = s1.y, x2 = s2.x, y2 = s2.y
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
  if (Math.abs(det) < 1e-9) return null

  const solve = (u0, u1, u2) => {
    const a = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / det
    const c = ((x1 - x0) * (u2 - u0) - (x2 - x0) * (u1 - u0)) / det
    const e = u0 - a * x0 - c * y0
    return [a, c, e]
  }
  const [a, c, e] = solve(d0.x, d1.x, d2.x)
  const [b, d, f] = solve(d0.y, d1.y, d2.y)
  return { a, b, c, d, e, f }
}

function nudgeOut(p0, p1, p2, amount) {
  const cx = (p0.x + p1.x + p2.x) / 3
  const cy = (p0.y + p1.y + p2.y) / 3
  const push = p => {
    const dx = p.x - cx, dy = p.y - cy
    const len = Math.hypot(dx, dy) || 1
    return { x: p.x + (dx / len) * amount, y: p.y + (dy / len) * amount }
  }
  return [push(p0), push(p1), push(p2)]
}

function drawTriangle(ctx, img, s0, s1, s2, d0, d1, d2) {
  const m = triangleAffine(s0, s1, s2, d0, d1, d2)
  if (!m) return
  const [n0, n1, n2] = nudgeOut(d0, d1, d2, 1.5)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(n0.x, n0.y)
  ctx.lineTo(n1.x, n1.y)
  ctx.lineTo(n2.x, n2.y)
  ctx.closePath()
  ctx.clip()
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f)
  ctx.drawImage(img, 0, 0)
  ctx.restore()
}

function warpSquareIntoQuad(ctx, img, quad) {
  const S = Math.max(img.width, img.height)
  const src = {
    tl: { x: 0, y: 0 },
    tr: { x: S, y: 0 },
    br: { x: S, y: S },
    bl: { x: 0, y: S }
  }
  drawTriangle(ctx, img, src.tl, src.tr, src.br, quad.tl, quad.tr, quad.br)
  drawTriangle(ctx, img, src.tl, src.br, src.bl, quad.tl, quad.br, quad.bl)
}

function expandQuad(quad, amount) {
  const keys = ['tl', 'tr', 'br', 'bl']
  const cx = keys.reduce((s, k) => s + quad[k].x, 0) / 4
  const cy = keys.reduce((s, k) => s + quad[k].y, 0) / 4
  const out = {}
  for (const k of keys) {
    const dx = quad[k].x - cx, dy = quad[k].y - cy
    const len = Math.hypot(dx, dy) || 1
    out[k] = { x: quad[k].x + (dx / len) * amount, y: quad[k].y + (dy / len) * amount }
  }
  return out
}

function quadAlpha(W, H, quad) {
  const c = createCanvas(W, H)
  const x = c.getContext('2d')
  x.fillStyle = '#fff'
  x.beginPath()
  x.moveTo(quad.tl.x, quad.tl.y)
  x.lineTo(quad.tr.x, quad.tr.y)
  x.lineTo(quad.br.x, quad.br.y)
  x.lineTo(quad.bl.x, quad.bl.y)
  x.closePath()
  x.fill()
  const d = x.getImageData(0, 0, W, H).data
  const a = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + 3] > 0 ? 1 : 0
  return a
}

function dilate(src, W, H, r) {
  const tmp = new Uint8Array(W * H)
  const out = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0
      const a = Math.max(0, x - r), b = Math.min(W - 1, x + r)
      for (let k = a; k <= b; k++) if (src[y * W + k]) { v = 1; break }
      tmp[y * W + x] = v
    }
  }
  for (let y = 0; y < H; y++) {
    const a = Math.max(0, y - r), b = Math.min(H - 1, y + r)
    for (let x = 0; x < W; x++) {
      let v = 0
      for (let k = a; k <= b; k++) if (tmp[k * W + x]) { v = 1; break }
      out[y * W + x] = v
    }
  }
  return out
}

function largestComponent(bright, W, H) {
  const label = new Int32Array(W * H)
  const queue = new Int32Array(W * H)
  let bestId = 0, bestSize = 0, id = 0
  for (let s = 0; s < W * H; s++) {
    if (!bright[s] || label[s]) continue
    id++
    let head = 0, tail = 0
    queue[tail++] = s
    label[s] = id
    while (head < tail) {
      const i = queue[head++]
      const x = i % W
      if (x > 0 && bright[i - 1] && !label[i - 1]) { label[i - 1] = id; queue[tail++] = i - 1 }
      if (x < W - 1 && bright[i + 1] && !label[i + 1]) { label[i + 1] = id; queue[tail++] = i + 1 }
      if (i >= W && bright[i - W] && !label[i - W]) { label[i - W] = id; queue[tail++] = i - W }
      if (i < W * (H - 1) && bright[i + W] && !label[i + W]) { label[i + W] = id; queue[tail++] = i + W }
    }
    if (tail > bestSize) { bestSize = tail; bestId = id }
  }
  const out = new Uint8Array(W * H)
  if (bestId) for (let i = 0; i < W * H; i++) if (label[i] === bestId) out[i] = 1
  return out
}

function fillHoles(src, W, H) {
  const PW = W + 2, PH = H + 2
  const solid = new Uint8Array(PW * PH)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (src[y * W + x]) solid[(y + 1) * PW + x + 1] = 1
  const outside = new Uint8Array(PW * PH)
  const queue = new Int32Array(PW * PH)
  let head = 0, tail = 0
  queue[tail++] = 0
  outside[0] = 1
  while (head < tail) {
    const i = queue[head++]
    const x = i % PW
    if (x > 0 && !outside[i - 1] && !solid[i - 1]) { outside[i - 1] = 1; queue[tail++] = i - 1 }
    if (x < PW - 1 && !outside[i + 1] && !solid[i + 1]) { outside[i + 1] = 1; queue[tail++] = i + 1 }
    if (i >= PW && !outside[i - PW] && !solid[i - PW]) { outside[i - PW] = 1; queue[tail++] = i - PW }
    if (i < PW * (PH - 1) && !outside[i + PW] && !solid[i + PW]) { outside[i + PW] = 1; queue[tail++] = i + PW }
  }
  const out = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = outside[(y + 1) * PW + x + 1] ? 0 : 1
  return out
}

function buildMask(tpl, W, H, quad, scale) {
  const c = createCanvas(W, H)
  const x = c.getContext('2d')
  x.drawImage(tpl, 0, 0, W, H)
  const px = x.getImageData(0, 0, W, H).data

  const inner = quadAlpha(W, H, quad)
  const search = quadAlpha(W, H, expandQuad(quad, SEARCH_MARGIN * scale))

  const bright = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) {
    if (!search[i]) continue
    const lum = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
    if (lum > BRIGHT_THRESHOLD) bright[i] = 1
  }

  let box = fillHoles(largestComponent(bright, W, H), W, H)
  let count = 0
  for (let i = 0; i < W * H; i++) count += box[i]
  if (count < 1000) box = inner // template tak terdeteksi, pakai poligon quad saja
  const grown = dilate(box, W, H, Math.max(1, Math.round(DILATE * scale)))

  const maskCanvas = createCanvas(W, H)
  const mx = maskCanvas.getContext('2d')
  const imgData = mx.createImageData(W, H)
  for (let i = 0; i < W * H; i++) {
    imgData.data[i * 4 + 3] = grown[i] ? 255 : 0
  }
  mx.putImageData(imgData, 0, 0)
  return maskCanvas
}

const G = globalThis.__fakeplaylistCache || (globalThis.__fakeplaylistCache = {})

async function getMask(tpl, W, H, quad, scale) {
  const key = 'mask-' + W + 'x' + H + '-' + BRIGHT_THRESHOLD + '-' + DILATE + '-' + SEARCH_MARGIN
  if (G[key]) return G[key]
  const file = join(ASSETS.dir, key + '.png')
  if (existsSync(file)) {
    try {
      G[key] = await loadImage(await readFile(file))
      return G[key]
    } catch (e) {
      warn('cache mask rusak, dihitung ulang: ' + e.message)
    }
  }
  const mask = buildMask(tpl, W, H, quad, scale)
  try {
    await mkdir(ASSETS.dir, { recursive: true })
    await writeFile(file, await mask.encode('png'))
  } catch (e) {
    warn('gagal simpan cache mask: ' + e.message)
  }
  G[key] = mask
  return mask
}


async function loadTemplate() {
  if (G.template) return G.template
  const src = ASSETS.template
  const ext = (src.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [0, 'jpeg'])[1].toLowerCase()
  G.template = await loadImage(await cached(src, 'template.' + ext))
  return G.template
}

async function renderFakeplaylist(opts) {
  const I = Object.assign({}, DEFAULTS, opts || {})

  const tpl = await loadTemplate()
  const W = tpl.width
  const H = tpl.height
  const scale = W / REF_W

  const quad = {}
  for (const k of ['tl', 'tr', 'br', 'bl']) {
    quad[k] = { x: QUAD_REF[k].x * scale, y: QUAD_REF[k].y * scale }
  }

  const img = await loadSrc(I.photo, 'foto')
  if (!img) throw new Error('Foto gagal dimuat')

  const bleedQuad = expandQuad(quad, PHOTO_BLEED * scale)
  const side = Math.round(Math.max(
    Math.hypot(bleedQuad.tr.x - bleedQuad.tl.x, bleedQuad.tr.y - bleedQuad.tl.y),
    Math.hypot(bleedQuad.bl.x - bleedQuad.tl.x, bleedQuad.bl.y - bleedQuad.tl.y)
  ))
  const squareCanvas = createCanvas(side, side)
  drawCover(squareCanvas.getContext('2d'), img, 0, 0, side, side)

  const layer = createCanvas(W, H)
  const lctx = layer.getContext('2d')
  warpSquareIntoQuad(lctx, squareCanvas, bleedQuad)
  lctx.globalCompositeOperation = 'destination-in'
  lctx.drawImage(await getMask(tpl, W, H, quad, scale), 0, 0)

  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(tpl, 0, 0, W, H)
  ctx.drawImage(layer, 0, 0)

  if (I.debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,0,0,0.9)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(quad.tl.x, quad.tl.y)
    ctx.lineTo(quad.tr.x, quad.tr.y)
    ctx.lineTo(quad.br.x, quad.br.y)
    ctx.lineTo(quad.bl.x, quad.bl.y)
    ctx.closePath()
    ctx.stroke()
    ctx.restore()
  }

  return canvas.encode('jpeg', 95)
}

export default async function fakeplaylist(options) {
  try {
    const opt = Object.assign({}, options || {})
    if (!opt.photo) return { status: false, message: 'Foto kosong' }

    const buffer = await renderFakeplaylist(opt)
    return { status: true, buffer }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}
