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

import { createCanvas, loadImage } from '@napi-rs/canvas'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'pelet2')
const TEMPLATE = 'https://raw.githubusercontent.com/its-dinda/image/main/1796571474320.jpeg'

const BASE_W = 675
const QUAD = [
  [256.0, 709.5],
  [516.76, 718.17],
  [426.5, 1081.81],
  [132.89, 1048.88]
]
const ASPECT = 0.74 // lebar : tinggi foto
const SRC_H = 1200 // tinggi sampel foto
const SS = 2 // supersampling 2x2 biar tepi halus
const MARGIN = 6 // px toleransi di luar garis; di luar ini template tidak disentuh sama sekali
const DARK_FULL = 30 // max(r,g,b) <= ini → hitam penuh (diganti foto)
const DARK_NONE = 70 // max(r,g,b) >= ini → bukan hitam (jempol, garis, border putih tetap)

const rawUrl = u => u.replace(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/')

async function fetchBuf(url) {
  const res = await fetch(rawUrl(url), { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow', signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(res.status + ' ' + url)
  return Buffer.from(await res.arrayBuffer())
}

async function cached(url, file) {
  const dest = join(STORE_DIR, file)
  if (existsSync(dest)) return dest
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, await fetchBuf(url))
  return dest
}

async function loadSrc(src) {
  if (Buffer.isBuffer(src)) return loadImage(src)
  if (/^https?:\/\//.test(src)) return loadImage(await fetchBuf(src))
  return loadImage(await readFile(resolve(process.cwd(), src)))
}

function homography(quad, sw, sh) {
  const dst = [[0, 0], [sw, 0], [sw, sh], [0, sh]]
  const A = []
  const b = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = quad[i]
    const [u, v] = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  const n = 8
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]
    ;[b[i], b[p]] = [b[p], b[i]]
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i]
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]
      b[r] -= f * b[i]
    }
  }
  const h = new Array(n)
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]
    for (let c = i + 1; c < n; c++) s -= A[i][c] * h[c]
    h[i] = s / A[i][i]
  }
  return h
}

function sample(d, sw, sh, u, v, out) {
  u = Math.min(Math.max(u - 0.5, 0), sw - 1.001)
  v = Math.min(Math.max(v - 0.5, 0), sh - 1.001)
  const x0 = u | 0
  const y0 = v | 0
  const fx = u - x0
  const fy = v - y0
  const i = (y0 * sw + x0) * 4
  const j = i + sw * 4
  for (let c = 0; c < 3; c++) {
    const top = d[i + c] * (1 - fx) + d[i + 4 + c] * fx
    const bot = d[j + c] * (1 - fx) + d[j + 4 + c] * fx
    out[c] = top * (1 - fy) + bot * fy
  }
}

function insideDist(quad, px, py) {
  let best = Infinity
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i]
    const [bx, by] = quad[(i + 1) % 4]
    const ex = bx - ax
    const ey = by - ay
    const d = (ex * (py - ay) - ey * (px - ax)) / Math.hypot(ex, ey)
    if (d < best) best = d
  }
  return best
}

async function render(opts) {
  const tpl = await loadImage(await cached(TEMPLATE, 'template-pelet2.jpeg'))
  const W = tpl.width
  const H = tpl.height
  const k = W / BASE_W
  const quad = QUAD.map(([x, y]) => [x * k, y * k])

  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(tpl, 0, 0, W, H)

  const img = await loadSrc(opts.image)
  const sh = SRC_H
  const sw = Math.round(SRC_H * ASPECT)
  const sc = createCanvas(sw, sh)
  const sctx = sc.getContext('2d')
  const s = Math.max(sw / img.width, sh / img.height)
  const cw = sw / s
  const ch = sh / s
  sctx.drawImage(img, (img.width - cw) / 2, (img.height - ch) / 2, cw, ch, 0, 0, sw, sh)
  const src = sctx.getImageData(0, 0, sw, sh).data

  const xs = quad.map(p => p[0])
  const ys = quad.map(p => p[1])
  const m = MARGIN + 2
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - m)
  const x1 = Math.min(W, Math.ceil(Math.max(...xs)) + m)
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - m)
  const y1 = Math.min(H, Math.ceil(Math.max(...ys)) + m)
  const bw = x1 - x0
  const bh = y1 - y0
  const frame = ctx.getImageData(x0, y0, bw, bh)
  const f = frame.data
  const h = homography(quad, sw, sh)
  const tmp = [0, 0, 0]
  const acc = [0, 0, 0]

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const o = (y * bw + x) * 4
      const r = f[o]
      const g = f[o + 1]
      const b = f[o + 2]
      const dk = Math.max(r, g, b)
      const a = Math.min(Math.max((DARK_NONE - dk) / (DARK_NONE - DARK_FULL), 0), 1)
      if (a <= 0) continue
      if (insideDist(quad, x0 + x + 0.5, y0 + y + 0.5) < -MARGIN) continue

      acc[0] = acc[1] = acc[2] = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x0 + x + (sx + 0.5) / SS
          const py = y0 + y + (sy + 0.5) / SS
          const w = h[6] * px + h[7] * py + 1
          sample(src, sw, sh, (h[0] * px + h[1] * py + h[2]) / w, (h[3] * px + h[4] * py + h[5]) / w, tmp)
          acc[0] += tmp[0]; acc[1] += tmp[1]; acc[2] += tmp[2]
        }
      }
      const n = SS * SS
      f[o] = (acc[0] / n) * a + r * (1 - a)
      f[o + 1] = (acc[1] / n) * a + g * (1 - a)
      f[o + 2] = (acc[2] / n) * a + b * (1 - a)
    }
  }
  ctx.putImageData(frame, x0, y0)

  if (opts.debug) {
    ctx.fillStyle = 'red'
    for (const [x, y] of quad) ctx.fillRect(x - 3, y - 3, 6, 6)
  }
  return canvas.encode('jpeg', 95)
}

export default async function pelet2(options) {
  try {
    const opt = Object.assign({}, options || {})
    if (!opt.image) return { status: false, message: 'Foto kosong' }
    return { status: true, buffer: await render(opt) }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}
