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
import { writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'

/**
 * camscreen(options) → screenshot layar kamera iPhone (viewfinder) palsu, mentahan 1:1
 * foto yang dikasih ditaruh di kotak viewfinder (hitam) persis seperti sedang "diintip" kamera
 * return sukses: { status: true, buffer (jpeg 1080x1080) }
 * return gagal : { status: false, message }
 *
 * options: image (URL/path/Buffer, wajib), debug
 */

const STORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'store', 'camscreen')

export const DEFAULTS = {
  image: '',
  debug: false
}

/* ============================== ASSETS ============================== */
const ASSETS = {
  dir: STORE_DIR,
  template: 'https://raw.githubusercontent.com/its-dinda/image/main/1795336432421.jpeg'
}

/* ============================== LAYOUT ============================== */
const BASE = 736
const W = 1080
const H = 1080
const SCALE = W / BASE
const VIEW = {
  x: Math.round(80 * SCALE),
  y: Math.round(147 * SCALE),
  w: Math.round((659 - 80) * SCALE),
  h: Math.round((478 - 147) * SCALE)
}

const warn = (...a) => console.warn('[camscreen]', ...a)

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

/* ============================== RENDER ============================== */
let templateImg = null

async function loadTemplate() {
  if (templateImg) return templateImg
  const src = ASSETS.template
  const ext = (src.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [0, 'jpeg'])[1].toLowerCase()
  templateImg = await loadImage(await cached(src, 'template-1x1.' + ext))
  return templateImg
}

async function renderCamscreen(opts) {
  const I = Object.assign({}, DEFAULTS, opts || {})

  const tpl = await loadTemplate()
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const s = Math.max(W / tpl.width, H / tpl.height)
  ctx.drawImage(tpl, (W - tpl.width * s) / 2, (H - tpl.height * s) / 2, tpl.width * s, tpl.height * s)

  const img = await loadSrc(I.image, 'foto')
  if (!img) throw new Error('Foto gagal dimuat')

  ctx.save()
  ctx.beginPath()
  ctx.rect(VIEW.x, VIEW.y, VIEW.w, VIEW.h)
  ctx.clip()
  drawCover(ctx, img, VIEW.x, VIEW.y, VIEW.w, VIEW.h)
  ctx.restore()

  if (I.debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,0,0,0.8)'
    ctx.lineWidth = 2
    ctx.strokeRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h)
    ctx.restore()
  }

  return canvas.encode('jpeg', 95)
}

export default async function camscreen(options) {
  try {
    const opt = Object.assign({}, options || {})
    if (!opt.image) return { status: false, message: 'Foto kosong' }

    const buffer = await renderCamscreen(opt)
    return { status: true, buffer }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  }
}
