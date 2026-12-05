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
 * timpateks(options) → foto yang direply/dikirim dipasang jadi background,
 * ditimpa stiker teks (hasil chroma-key dari template hijau), 9:16
 * return sukses: { status: true, buffer (jpeg 1080x1920) }
 * return gagal : { status: false, message }
 *
 * options:
 *   index   nomor template 1..TEMPLATES.length (wajib)
 *   photo   URL/path/Buffer foto buat background (wajib)
 *   debug
 */

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'timpateks')

export const DEFAULTS = {
  index: 1,
  photo: '',
  debug: false
}

/* ============================== ASSETS ============================== */
export const TEMPLATES = [
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338019931.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338027907.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338034112.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338043838.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338053892.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338057517.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338067779.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338074731.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338081294.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338086246.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338097561.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338103302.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338109240.jpeg',
  'https://raw.githubusercontent.com/its-dinda/image/main/1795338115869.jpeg'
]

const ASSETS = { dir: STORE_DIR }

const KEY = { r: 0, g: 177, b: 64 }
const KEY_LO = 40
const KEY_HI = 95

const W = 1080
const H = 1920

const warn = (...a) => console.warn('[timpateks]', ...a)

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

function chromaKeyGreen(ctx, w, h) {
  const id = ctx.getImageData(0, 0, w, h)
  const d = id.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    const dr = r - KEY.r, dg = g - KEY.g, db = b - KEY.b
    const dist = Math.sqrt(dr * dr + dg * dg + db * db)
    let a = 255
    if (dist < KEY_LO) a = 0
    else if (dist < KEY_HI) a = Math.round(255 * (dist - KEY_LO) / (KEY_HI - KEY_LO))
    if (a < 255 && g > Math.max(r, b)) {
      const avg = (r + b) / 2
      d[i + 1] = Math.round(g * (a / 255) + avg * (1 - a / 255))
    }
    d[i + 3] = a
  }
  ctx.putImageData(id, 0, 0)
}

async function loadTemplateKeyed(index) {
  const n = Math.max(1, Math.min(TEMPLATES.length, Math.round(index) || 1))
  const url = TEMPLATES[n - 1]
  const ext = (url.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [0, 'jpeg'])[1].toLowerCase()
  const img = await loadImage(await cached(url, `tpl-${n}.${ext}`))

  const c = createCanvas(img.width, img.height)
  const cx = c.getContext('2d')
  cx.drawImage(img, 0, 0)
  chromaKeyGreen(cx, img.width, img.height)
  return c
}

async function renderTimpateks(opts) {
  const I = Object.assign({}, DEFAULTS, opts || {})

  const bg = await loadSrc(I.photo, 'foto background')
  if (!bg) throw new Error('Foto background gagal dimuat')

  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  drawCover(ctx, bg, 0, 0, W, H)

  const keyed = await loadTemplateKeyed(I.index)
  const s = Math.max(W / keyed.width, H / keyed.height)
  ctx.drawImage(keyed, (W - keyed.width * s) / 2, (H - keyed.height * s) / 2, keyed.width * s, keyed.height * s)

  if (I.debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,0,0,0.8)'
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, W - 2, H - 2)
    ctx.restore()
  }

  return canvas.encode('jpeg', 95)
}

export default async function timpateks(options) {
  try {
    const opt = Object.assign({}, options || {})
    const n = Math.round(Number(opt.index))
    if (!Number.isFinite(n) || n < 1 || n > TEMPLATES.length) {
      return { status: false, message: `Nomor template harus 1-${TEMPLATES.length}` }
    }
    if (!opt.photo) return { status: false, message: 'Foto background kosong' }

    const buffer = await renderTimpateks(opt)
    return { status: true, buffer }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}
