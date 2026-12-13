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

export const MUSICBLEND_BG_URL = 'https://raw.githubusercontent.com/its-dinda/image/main/1796774564841-1.jpg'

const DEFAULTS = {
	heightRatio: 0.6,
	maxWidthRatio: 0.72,
	centerX: 0.52,
	edgeErode: 1,
	quality: 92,
	grain: 12
}

let bgCache = null

async function fetchBackground(url) {
	if (bgCache?.url === url) return bgCache.buf
	const res = await fetch(url)
	if (!res.ok) throw new Error(`Gagal ambil background (${res.status})`)
	const buf = Buffer.from(await res.arrayBuffer())
	bgCache = { url, buf }
	return buf
}

const clamp = (v, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v)

function alphaBounds(img) {
	const c = createCanvas(img.width, img.height)
	const x = c.getContext('2d')
	x.drawImage(img, 0, 0)
	const { data, width, height } = x.getImageData(0, 0, img.width, img.height)

	let minX = width, minY = height, maxX = -1, maxY = -1, clear = 0
	for (let y = 0; y < height; y++) {
		for (let px = 0; px < width; px++) {
			const a = data[(y * width + px) * 4 + 3]
			if (a < 250) clear++
			if (a > 16) {
				if (px < minX) minX = px
				if (px > maxX) maxX = px
				if (y < minY) minY = y
				if (y > maxY) maxY = y
			}
		}
	}

	if (maxX < 0 || clear / (width * height) < 0.01) throw new Error('NO_ALPHA')
	return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

function meanColor(data, weighted = false) {
	let r = 0, g = 0, b = 0, n = 0
	for (let i = 0; i < data.length; i += 16) {
		const w = weighted ? data[i + 3] / 255 : 1
		r += data[i] * w
		g += data[i + 1] * w
		b += data[i + 2] * w
		n += w
	}
	n = n || 1
	return [r / n, g / n, b / n]
}

function softenAlpha(data, w, h, erode) {
	const size = w * h
	let a = new Uint8Array(size)
	for (let i = 0; i < size; i++) a[i] = data[i * 4 + 3]

	for (let pass = 0; pass < erode; pass++) {
		const out = new Uint8Array(size)
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				let m = 255
				for (let dy = -1; dy <= 1; dy++) {
					const yy = clamp(y + dy, 0, h - 1)
					for (let dx = -1; dx <= 1; dx++) {
						const v = a[yy * w + clamp(x + dx, 0, w - 1)]
						if (v < m) m = v
					}
				}
				out[y * w + x] = m
			}
		}
		a = out
	}

	const blur = new Uint8Array(size)
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let s = 0
			for (let dy = -1; dy <= 1; dy++) {
				const yy = clamp(y + dy, 0, h - 1)
				for (let dx = -1; dx <= 1; dx++) s += a[yy * w + clamp(x + dx, 0, w - 1)]
			}
			blur[y * w + x] = s / 9
		}
	}

	for (let i = 0; i < size; i++) data[i * 4 + 3] = blur[i]
	return blur
}

function gradePerson(img, bgMean, edgeErode) {
	const ctx = img.getContext('2d')
	const { width: w, height: h } = img
	const frame = ctx.getImageData(0, 0, w, h)
	const d = frame.data
	const alpha = softenAlpha(d, w, h, edgeErode)

	const tint = [0.97, 0.99, 1.04]
	const mix = 0.08

	for (let i = 0; i < w * h; i++) {
		const o = i * 4
		const a = alpha[i]
		if (!a) continue

		let r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255

		r *= 0.9; g *= 0.9; b *= 0.9
		r = (r - 0.5) * 1.1 + 0.5
		g = (g - 0.5) * 1.1 + 0.5
		b = (b - 0.5) * 1.1 + 0.5

		const l = 0.299 * r + 0.587 * g + 0.114 * b
		r = l + (r - l) * 0.8
		g = l + (g - l) * 0.8
		b = l + (b - l) * 0.8

		r = r * tint[0] * (1 - mix) + (bgMean[0] / 255) * mix
		g = g * tint[1] * (1 - mix) + (bgMean[1] / 255) * mix
		b = b * tint[2] * (1 - mix) + (bgMean[2] / 255) * mix

		const edge = a < 255 ? 1 - a / 255 : 0
		if (edge) {
			const k = 0.5 * edge
			r = r * (1 - k) + (bgMean[0] / 255) * k
			g = g * (1 - k) + (bgMean[1] / 255) * k
			b = b * (1 - k) + (bgMean[2] / 255) * k
		}

		d[o] = clamp(r * 255)
		d[o + 1] = clamp(g * 255)
		d[o + 2] = clamp(b * 255)
	}

	ctx.putImageData(frame, 0, 0)
	return img
}

function cornerGlow(ctx, W, H) {
	const R = Math.max(W, H) * 0.5
	for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
		const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R)
		g.addColorStop(0, 'rgba(0,0,0,0.85)')
		g.addColorStop(0.45, 'rgba(0,0,0,0.38)')
		g.addColorStop(1, 'rgba(0,0,0,0)')
		ctx.fillStyle = g
		ctx.fillRect(0, 0, W, H)
	}
}

function vignette(ctx, W, H) {
	const g = ctx.createRadialGradient(W / 2, H * 0.5, H * 0.3, W / 2, H * 0.5, H * 0.85)
	g.addColorStop(0, 'rgba(0,0,0,0)')
	g.addColorStop(1, 'rgba(0,0,0,0.2)')
	ctx.fillStyle = g
	ctx.fillRect(0, 0, W, H)
}

function bottomFade(ctx, W, H) {
	const g = ctx.createLinearGradient(0, H * 0.7, 0, H)
	g.addColorStop(0, 'rgba(0,0,0,0)')
	g.addColorStop(1, 'rgba(0,0,0,0.4)')
	ctx.fillStyle = g
	ctx.fillRect(0, H * 0.7, W, H * 0.3)
}

function filmGrain(ctx, W, H, amount) {
	if (!amount) return
	const frame = ctx.getImageData(0, 0, W, H)
	const d = frame.data
	for (let i = 0; i < d.length; i += 4) {
		const n = (Math.random() - 0.5) * amount
		d[i] = clamp(d[i] + n)
		d[i + 1] = clamp(d[i + 1] + n)
		d[i + 2] = clamp(d[i + 2] + n)
	}
	ctx.putImageData(frame, 0, 0)
}

export async function hasAlpha(buffer) {
	try {
		alphaBounds(await loadImage(buffer))
		return true
	} catch (e) {
		if (e?.message === 'NO_ALPHA') return false
		throw e
	}
}

export async function blendMusicCards(personBuffer, options = {}) {
	const o = { ...DEFAULTS, ...options }
	const bgBuffer = o.bgBuffer || await fetchBackground(o.bgUrl || MUSICBLEND_BG_URL)

	const bg = await loadImage(bgBuffer)
	const person = await loadImage(personBuffer)
	const W = bg.width
	const H = bg.height

	const box = alphaBounds(person)
	const scale = Math.min((o.heightRatio * H) / box.h, (o.maxWidthRatio * W) / box.w)
	const dw = Math.round(box.w * scale)
	const dh = Math.round(box.h * scale)
	const dx = Math.round(clamp(o.centerX * W - dw / 2, -dw * 0.1, W - dw * 0.9))
	const dy = H - dh

	const canvas = createCanvas(W, H)
	const ctx = canvas.getContext('2d')
	ctx.imageSmoothingEnabled = true
	ctx.imageSmoothingQuality = 'high'
	ctx.drawImage(bg, 0, 0, W, H)

	const sample = ctx.getImageData(0, 0, W, H).data
	const bgMean = meanColor(sample)

	const layer = createCanvas(dw, dh)
	const lctx = layer.getContext('2d')
	lctx.imageSmoothingEnabled = true
	lctx.imageSmoothingQuality = 'high'
	lctx.drawImage(person, box.x, box.y, box.w, box.h, 0, 0, dw, dh)
	gradePerson(layer, bgMean, o.edgeErode)

	ctx.save()
	ctx.shadowColor = 'rgba(0,0,0,0.6)'
	ctx.shadowBlur = Math.round(W * 0.05)
	ctx.shadowOffsetY = Math.round(H * 0.008)
	ctx.drawImage(layer, dx, dy)
	ctx.restore()

	ctx.fillStyle = 'rgba(8,10,16,0.04)'
	ctx.fillRect(0, 0, W, H)

	bottomFade(ctx, W, H)
	vignette(ctx, W, H)
	cornerGlow(ctx, W, H)
	filmGrain(ctx, W, H, o.grain)

	return canvas.toBuffer('image/jpeg', o.quality)
}
