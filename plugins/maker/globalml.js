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

import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'

const WIDTH = 720
const HEIGHT = 1265
const FONT_NAME = 'GlobalMLJost'

const TEMPLATE_URL = 'https://www.image2url.com/r2/default/images/1796789695491-84f2e509-ff0f-4b26-a57d-199ff214baa9.jpg'
const GLOBAL_BADGE_URL = 'https://www.image2url.com/r2/default/images/1796816624084-ffb9c367-37f0-4d3b-85b4-b6dfb0de5936.jpg'
const RANK_URLS = {
  mythic: 'https://www.image2url.com/r2/default/images/1796789037108-eed3975f-3831-45bf-8985-fe43a083f6f4.jpeg',
  honor: 'https://www.image2url.com/r2/default/images/1796789150604-af402119-78b6-4da0-b2c5-884e01eb4e07.jpeg',
  glory: 'https://www.image2url.com/r2/default/images/1796789213008-e69ec89b-0691-46a8-aeee-cc542bc91f28.jpeg',
  immortal: 'https://www.image2url.com/r2/default/images/1796789254011-c9a6f971-4567-4464-bde6-33fe6fe78b70.jpeg'
}

const RANK_ALIASES = {
  mythic: 'mythic', myth: 'mythic', m: 'mythic',
  honor: 'honor', honour: 'honor', h: 'honor',
  glory: 'glory', g: 'glory',
  immortal: 'immortal', imo: 'immortal', immo: 'immortal', i: 'immortal'
}

const PHOTO_WINDOW = [
  [155, 220], [560, 220], [564, 780], [556, 800], [535, 820], [505, 840],
  [448, 880], [384, 920], [360, 940], [336, 920], [272, 880], [215, 840],
  [185, 820], [166, 800], [157, 780]
]

const FONT_BASE = 'https://cdn.jsdelivr.net/npm/@fontsource/jost@5.0.8/files/'
const FONT_FILE = 'jost-latin-400-normal'

let fontPromise = null
function loadFont() {
  if (!fontPromise) {
    fontPromise = (async () => {
      const cachePath = path.join(os.tmpdir(), `${FONT_FILE}.woff`)
      try {
        const cached = await fs.readFile(cachePath)
        if (cached.length > 10000 && GlobalFonts.register(cached, FONT_NAME)) return true
      } catch {}
      for (const ext of ['woff', 'woff2']) {
        try {
          const res = await fetch(`${FONT_BASE}${FONT_FILE}.${ext}`, { signal: AbortSignal.timeout(20000) })
          if (!res.ok) continue
          const buf = Buffer.from(await res.arrayBuffer())
          if (buf.length > 10000 && GlobalFonts.register(buf, FONT_NAME)) {
            if (ext === 'woff') await fs.writeFile(cachePath, buf).catch(() => {})
            return true
          }
        } catch {}
      }
      throw new Error('Gagal memuat font Jost (cek koneksi ke cdn.jsdelivr.net).')
    })().catch(error => {
      fontPromise = null
      throw error
    })
  }
  return fontPromise
}

const MAX_BYTES = 25 * 1024 * 1024
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function fetchBuffer(url, label, retries = 2, timeoutMs = 20000) {
  let lastError

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; GlobalMLCanvas/2.0; +https://nodejs.org)',
          Accept: 'image/*,*/*;q=0.8'
        }
      })

      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim())
        error.fatal = response.status !== 429 && response.status < 500
        throw error
      }

      const declared = Number(response.headers.get('content-length') || 0)
      if (declared > MAX_BYTES) {
        const error = new Error('Ukuran file melebihi batas 25 MB.')
        error.fatal = true
        throw error
      }

      const buffer = Buffer.from(await response.arrayBuffer())
      if (!buffer.length) {
        const error = new Error('Respons kosong.')
        error.fatal = true
        throw error
      }
      if (buffer.length > MAX_BYTES) {
        const error = new Error('Ukuran file melebihi batas 25 MB.')
        error.fatal = true
        throw error
      }
      return buffer
    } catch (error) {
      lastError = error
      if (error.fatal || attempt === retries) break
      await sleep(350 * (attempt + 1))
    }
  }

  throw new Error(`Gagal mengambil ${label}: ${lastError ? lastError.message : 'tidak diketahui'}`)
}

function surface(width, height) {
  const canvas = createCanvas(width, height)
  return { canvas, ctx: canvas.getContext('2d') }
}

function pointInPoly(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1]
    const xj = poly[j][0], yj = poly[j][1]
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside
  }
  return inside
}

function borderColor(data, width, height) {
  const samples = []
  const add = (x, y) => {
    const i = (y * width + x) * 4
    samples.push([data[i], data[i + 1], data[i + 2]])
  }
  for (let x = 0; x < width; x += 3) {
    add(x, 0)
    add(x, height - 1)
  }
  for (let y = 0; y < height; y += 3) {
    add(0, y)
    add(width - 1, y)
  }
  samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
  return samples[(samples.length / 2) | 0]
}

function cutout(image, options = {}) {
  const tolerance = options.tolerance ?? 36
  const maxSize = options.maxSize || 0
  const feather = options.feather !== false
  const width = image.width
  const height = image.height
  const { ctx } = surface(width, height)
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, width, height).data

  const bg = borderColor(data, width, height)
  const alpha = new Uint8ClampedArray(width * height).fill(255)
  const seen = new Uint8Array(width * height)
  const stack = []
  const toleranceSq = tolerance * tolerance
  const nearBackground = i => {
    const r = data[i * 4] - bg[0]
    const g = data[i * 4 + 1] - bg[1]
    const b = data[i * 4 + 2] - bg[2]
    return r * r + g * g + b * b <= toleranceSq
  }

  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1)

  while (stack.length) {
    const i = stack.pop()
    if (seen[i]) continue
    seen[i] = 1
    if (!nearBackground(i)) continue
    alpha[i] = 0
    const x = i % width
    const y = (i / width) | 0
    if (x > 0) stack.push(i - 1)
    if (x < width - 1) stack.push(i + 1)
    if (y > 0) stack.push(i - width)
    if (y < height - 1) stack.push(i + width)
  }

  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) throw new Error('Gambar badge kosong setelah background removal.')

  const pad = 4
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(width - 1, maxX + pad)
  maxY = Math.min(height - 1, maxY + pad)
  const outW = maxX - minX + 1
  const outH = maxY - minY + 1

  let finalAlpha = alpha
  if (feather) {
    const soft = new Uint8ClampedArray(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0, count = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              sum += alpha[ny * width + nx]
              count++
            }
          }
        }
        soft[y * width + x] = Math.round(sum / count)
      }
    }
    finalAlpha = soft
  }

  let result = createCanvas(outW, outH)
  let resultCtx = result.getContext('2d')
  const imageData = resultCtx.createImageData(outW, outH)
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const si = ((y + minY) * width + (x + minX)) * 4
      const di = (y * outW + x) * 4
      imageData.data[di] = data[si]
      imageData.data[di + 1] = data[si + 1]
      imageData.data[di + 2] = data[si + 2]
      imageData.data[di + 3] = finalAlpha[(y + minY) * width + (x + minX)]
    }
  }
  resultCtx.putImageData(imageData, 0, 0)

  if (maxSize && Math.max(outW, outH) > maxSize) {
    const scale = maxSize / Math.max(outW, outH)
    const scaled = createCanvas(Math.round(outW * scale), Math.round(outH * scale))
    const sctx = scaled.getContext('2d')
    sctx.imageSmoothingEnabled = true
    sctx.imageSmoothingQuality = 'high'
    sctx.drawImage(result, 0, 0, scaled.width, scaled.height)
    result = scaled
    resultCtx = sctx
  }

  return result
}

function dilate(mask, width, height, radius) {
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue
          const nx = x + dx, ny = y + dy
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) out[ny * width + nx] = 1
        }
      }
    }
  }
  return out
}

function feather(mask, width, height) {
  const out = new Uint8ClampedArray(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0, count = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            sum += mask[ny * width + nx]
            count++
          }
        }
      }
      out[y * width + x] = Math.round((sum / count) * 255)
    }
  }
  return out
}

function extractVOrnament(template) {
  const vx = 312, vy = 186, vw = 100, vh = 50
  const { ctx } = surface(vw, vh)
  ctx.drawImage(template, vx, vy, vw, vh, 0, 0, vw, vh)
  const data = ctx.getImageData(0, 0, vw, vh).data
  const poly = [
    [318, 209], [330, 197], [343, 193], [360, 205], [377, 193], [390, 197], [404, 210],
    [402, 216], [386, 207], [378, 214], [368, 230], [360, 235], [352, 230], [342, 214],
    [334, 207], [318, 216]
  ]
  let mask = new Uint8Array(vw * vh)
  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      if (!pointInPoly(x + vx, y + vy, poly)) continue
      const i = (y * vw + x) * 4
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (luma > 91) mask[y * vw + x] = 1
    }
  }
  mask = dilate(mask, vw, vh, 2)
  const alpha = feather(mask, vw, vh)

  let minX = vw, minY = vh, maxX = -1, maxY = -1
  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      if (alpha[y * vw + x] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  const outW = maxX - minX + 1
  const outH = maxY - minY + 1
  const { canvas, ctx: outCtx } = surface(outW, outH)
  const imageData = outCtx.createImageData(outW, outH)
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const si = ((y + minY) * vw + (x + minX)) * 4
      const di = (y * outW + x) * 4
      imageData.data[di] = data[si]
      imageData.data[di + 1] = data[si + 1]
      imageData.data[di + 2] = data[si + 2]
      imageData.data[di + 3] = alpha[(y + minY) * vw + (x + minX)]
    }
  }
  outCtx.putImageData(imageData, 0, 0)
  return { canvas, x: vx + minX, y: vy + minY }
}

function cleanVertical(ctx, data, x0, y0, width, y1) {
  for (let x = x0; x < x0 + width; x++) {
    const ti = (y0 * WIDTH + x) * 4
    const bi = (y1 * WIDTH + x) * 4
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0) / (y1 - y0 || 1)
      const r = Math.round(data[ti] * (1 - t) + data[bi] * t)
      const g = Math.round(data[ti + 1] * (1 - t) + data[bi + 1] * t)
      const b = Math.round(data[ti + 2] * (1 - t) + data[bi + 2] * t)
      ctx.fillStyle = `rgb(${r},${g},${b})`
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

function buildOverlay(template) {
  const { canvas, ctx } = surface(WIDTH, HEIGHT)
  ctx.drawImage(template, 0, 0)
  const source = ctx.getImageData(0, 0, WIDTH, HEIGHT).data

  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.moveTo(PHOTO_WINDOW[0][0], PHOTO_WINDOW[0][1])
  for (const [x, y] of PHOTO_WINDOW.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fillStyle = '#000'
  ctx.fill()
  ctx.restore()

  const ornament = extractVOrnament(template)
  ctx.drawImage(ornament.canvas, ornament.x, ornament.y)

  cleanVertical(ctx, source, 150, 1040, 415, 1126)

  return canvas
}

let templatePromise = null
let badgePromise = null
const rankPromises = new Map()

function getTemplateOverlay() {
  if (!templatePromise) {
    templatePromise = (async () => {
      const buffer = await fetchBuffer(TEMPLATE_URL, 'template global MLBB')
      const image = await loadImage(buffer)
      if (image.width !== WIDTH || image.height !== HEIGHT) {
        throw new Error(`Ukuran template tidak sesuai: ${image.width}x${image.height}.`)
      }
      return buildOverlay(image)
    })()
  }
  return templatePromise
}

function getGlobalBadge() {
  if (!badgePromise) {
    badgePromise = (async () => {
      const buffer = await fetchBuffer(GLOBAL_BADGE_URL, 'badge global')
      const image = await loadImage(buffer)
      return cutout(image, { tolerance: 20, feather: true })
    })()
  }
  return badgePromise
}

function getRankSprite(rank) {
  if (!rankPromises.has(rank)) {
    rankPromises.set(rank, (async () => {
      const buffer = await fetchBuffer(RANK_URLS[rank], `badge rank ${rank}`)
      const image = await loadImage(buffer)
      return cutout(image, {
        tolerance: rank === 'glory' ? 30 : 38,
        maxSize: 256,
        feather: false
      })
    })())
  }
  return rankPromises.get(rank)
}

function normalizeRank(value) {
  if (value === undefined || value === null) return null
  const key = String(value).trim().toLowerCase()
  if (!key) return null
  const rank = RANK_ALIASES[key]
  if (!rank) {
    throw new Error(`Rank tidak dikenal: "${value}". Pilih mythic, honor, glory, atau immortal/imo.`)
  }
  return rank
}

function autoRank(globalNo) {
  if (globalNo <= 10) return 'immortal'
  if (globalNo <= 100) return 'glory'
  if (globalNo <= 500) return 'honor'
  return 'mythic'
}

function toInteger(value, label, min = 0) {
  if (value === undefined || value === null || value === '') {
    throw new Error(`${label} wajib diisi.`)
  }
  const raw = typeof value === 'string' ? value.replace(/[,\s]/g, '') : value
  const number = Number(raw)
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < min) {
    throw new Error(`${label} harus bilangan bulat >= ${min}.`)
  }
  return number
}

function parseBotInput(input) {
  const parts = String(input || '').split('|').map(part => part.trim())
  if (parts.length < 4) {
    throw new Error('Field kurang. Minimal: "nama | angka | total_game | total_mcl".')
  }

  const name = parts[0]
  if (!name) throw new Error('Nama/Username wajib diisi.')

  let rank = null
  let gameRaw
  let mclRaw

  const rankField = parts[2]
  if (rankField !== '' && /^\d+$/.test(rankField)) {
    gameRaw = parts[2]
    mclRaw = parts[3]
  } else {
    rank = normalizeRank(rankField)
    gameRaw = parts[3]
    mclRaw = parts[4]
  }

  return {
    name,
    globalNo: toInteger(parts[1], 'Angka global', 1),
    rank,
    gameMatches: toInteger(gameRaw, 'Total pertandingan game', 0),
    mclMatches: toInteger(mclRaw, 'Total pertandingan MCL', 0)
  }
}

function clipPhotoWindow(ctx) {
  ctx.beginPath()
  ctx.moveTo(PHOTO_WINDOW[0][0], PHOTO_WINDOW[0][1])
  for (const [x, y] of PHOTO_WINDOW.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
}

function drawPhoto(ctx, image, box, focusX = 0.5, focusY = 0.35) {
  const scale = Math.max(box.w / image.width, box.h / image.height)
  const drawW = image.width * scale
  const drawH = image.height * scale
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(
    image,
    box.x + (box.w - drawW) * focusX,
    box.y + (box.h - drawH) * focusY,
    drawW,
    drawH
  )
}

function drawPhotoGradients(ctx) {
  ctx.save()
  clipPhotoWindow(ctx)
  ctx.clip()

  let gradient = ctx.createLinearGradient(0, 220, 0, 400)
  gradient.addColorStop(0, 'rgba(0,0,0,.58)')
  gradient.addColorStop(0.35, 'rgba(0,0,0,.28)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(150, 215, 420, 190)

  gradient = ctx.createLinearGradient(0, 620, 0, 940)
  gradient.addColorStop(0, 'rgba(0,0,0,0)')
  gradient.addColorStop(0.45, 'rgba(0,0,0,.28)')
  gradient.addColorStop(0.75, 'rgba(0,0,0,.62)')
  gradient.addColorStop(1, 'rgba(0,0,0,.92)')
  ctx.fillStyle = gradient
  ctx.fillRect(150, 610, 420, 335)

  ctx.restore()
}

function fitText(ctx, text, maxWidth, baseSize, letterSpacing = '0px', minSize = 12) {
  let size = baseSize
  ctx.letterSpacing = letterSpacing
  ctx.font = `${size}px ${FONT_NAME}`
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 0.5
    ctx.font = `${size}px ${FONT_NAME}`
  }
  return size
}

function drawTexts(ctx, name, globalNo, gameMatches, mclMatches) {
  const gameExp = Math.round(gameMatches * 8.8064516)
  const mclExp = Math.round(mclMatches * 17.105263)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0,0,0,.72)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 1
  const nameSize = fitText(ctx, name, 340, 36, '1.2px')
  ctx.font = `${nameSize}px ${FONT_NAME}`
  ctx.letterSpacing = nameSize === 36 ? '1.2px' : '0px'
  ctx.fillText(name, 360, 784.5)
  ctx.restore()

  ctx.save()
  const globalText = `Global No. ${globalNo}`
  const globalSize = fitText(ctx, globalText, 330, 36, '-0.35px')
  ctx.font = `${globalSize}px ${FONT_NAME}`
  ctx.letterSpacing = globalSize === 36 ? '-0.35px' : '0px'

  const goldGradient = ctx.createLinearGradient(0, 804, 0, 840)
  goldGradient.addColorStop(0, '#fffdf1')
  goldGradient.addColorStop(1, '#ffd98c')

  ctx.fillStyle = goldGradient
  ctx.shadowColor = 'rgba(255,200,70,.55)'
  ctx.shadowBlur = 9
  ctx.fillText(globalText, 365, 829.5)

  ctx.shadowColor = 'rgba(0,0,0,.55)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 1
  ctx.fillText(globalText, 365, 829.5)
  ctx.restore()

  ctx.save()
  ctx.font = `39.5px ${FONT_NAME}`
  ctx.letterSpacing = '0px'

  ctx.shadowColor = 'rgba(90,255,190,.9)'
  ctx.shadowBlur = 17
  ctx.fillStyle = '#b3ffe2'
  ctx.fillText(`+${gameExp}`, 252, 1082)
  ctx.fillText(`+${mclExp}`, 465, 1082)

  ctx.shadowColor = 'rgba(0,0,0,.35)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 1
  ctx.fillStyle = '#a8ffd9'
  ctx.fillText(`+${gameExp}`, 252, 1082)
  ctx.fillText(`+${mclExp}`, 465, 1082)
  ctx.restore()

  ctx.save()
  ctx.fillStyle = '#c7d7e7'
  ctx.shadowColor = 'rgba(0,0,0,.45)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 1
  const gameText = `${gameMatches} Pertandingan`
  const mclText = `${mclMatches} Pertandingan`
  const gameSize = fitText(ctx, gameText, 200, 24, '0.7px')
  const mclSize = fitText(ctx, mclText, 190, 24, '0.7px')
  ctx.letterSpacing = '0.7px'
  ctx.font = `${gameSize}px ${FONT_NAME}`
  ctx.fillText(gameText, 255.5, 1113)
  ctx.font = `${mclSize}px ${FONT_NAME}`
  ctx.fillText(mclText, 463.5, 1113)
  ctx.restore()

  return { gameExp, mclExp }
}

function drawRank(ctx, image) {
  const maxW = 82
  const maxH = 88
  const centerX = 250
  const centerY = 989
  const scale = Math.min(maxW / image.width, maxH / image.height)
  const drawW = image.width * scale
  const drawH = image.height * scale

  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.45)'
  ctx.shadowBlur = 7
  ctx.shadowOffsetY = 2
  ctx.drawImage(image, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH)
  ctx.restore()
}

function drawGlobalBadge(ctx, image) {
  const drawH = 87
  const drawW = drawH * (image.width / image.height)
  const centerX = 141 + drawW / 2
  const centerY = 270.5

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.shadowColor = 'rgba(0,0,0,.35)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 1
  ctx.drawImage(image, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH)
  ctx.restore()
}

async function renderGlobalML({ photoImage, name, globalNo, rank: requestedRankRaw, gameMatches, mclMatches }) {
  await loadFont()

  const requestedRank = normalizeRank(requestedRankRaw)
  const rank = requestedRank || autoRank(globalNo)

  const [overlay, badge, rankSprite] = await Promise.all([
    getTemplateOverlay(),
    getGlobalBadge(),
    getRankSprite(rank)
  ])

  const canvas = createCanvas(WIDTH, HEIGHT)
  const ctx = canvas.getContext('2d')

  drawPhoto(ctx, photoImage, { x: 155, y: 220, w: 405, h: 720 })
  drawPhotoGradients(ctx)
  ctx.drawImage(overlay, 0, 0)

  drawTexts(ctx, name, globalNo, gameMatches, mclMatches)
  drawRank(ctx, rankSprite)
  drawGlobalBadge(ctx, badge)

  return canvas.toBuffer('image/png')
}

const active = new Set()

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const chat = m.chat
  const sender = m.sender
  const lockKey = `${chat}|${sender}`
  const prefix = usedPrefix || '.'
  const p = prefix + command

  const say = t => conn.sendMessage(chat, { text: t }, { quoted: m })
  const react = emoji => m.react(emoji).catch(() => {})

  const usage =
    `Kirim atau reply foto (untuk foto profil), lalu:\n` +
    `${p} nama | angka top global | rank | total pertandingan game | total pertandingan mcl\n\n` +
    `• rank opsional (mythic/honor/glory/immortal), kalau dikosongin dipilih otomatis dari angka\n\n` +
    `Contoh pakai rank  : ${p} Lancelot | 1 | immortal | 100 | 22\n` +
    `Contoh tanpa rank  : ${p} Lancelot | 1 | 100 | 22`

  const isImage = msg => {
    if (!msg) return false
    const mime = msg.mimetype || msg.msg?.mimetype || ''
    return mime.startsWith('image/') || msg.mtype === 'imageMessage' || Boolean(msg.message?.imageMessage)
  }

  const target = m.quoted || m
  if (!isImage(target)) return say(`Kirim atau reply foto dulu untuk foto profilnya ya.\n\n${usage}`)

  let parsed
  try {
    parsed = parseBotInput(text)
  } catch (e) {
    return say(`❌ ${e.message}\n\n${usage}`)
  }

  if (active.has(lockKey)) return say('Tunggu proses sebelumnya selesai dulu ya.')
  active.add(lockKey)

  try {
    await react('⏳')

    if (typeof target.download !== 'function') throw new Error('Serializer bot tidak menyediakan fungsi download gambar.')
    const photoBuf = await target.download()
    if (!photoBuf?.length) throw new Error('Foto gagal diunduh.')

    const photoImage = await loadImage(Buffer.from(photoBuf)).catch(() => {
      throw new Error('Foto tidak valid.')
    })

    const png = await renderGlobalML({ photoImage, ...parsed })

    await conn.sendMessage(chat, { image: png, caption: `✅ Top Global — ${parsed.name}` }, { quoted: m })
    await react('✅')
  } catch (e) {
    console.error('[ERINE GLOBALML]', e?.stack || e)
    await react('❌')
    await say(`❌ ${e?.message || 'Terjadi kesalahan saat membuat canvas.'}`)
  } finally {
    active.delete(lockKey)
  }
}

handler.help = ['globalml nama | angka | rank | total_game | total_mcl']
handler.tags = ['maker']
handler.command = ['globalml']

export default handler
