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

import axios from 'axios'
import uploadImage from './uploader.js'
import { fileTypeFromBuffer } from 'file-type'

const API = 'https://lynxapis.my.id/api/image/remove-bg'
const MAX_SIZE = 25 * 1024 * 1024
const TIMEOUT = 120000

function findResultUrl(value, depth = 0) {
	if (depth > 5 || value == null) return null
	if (typeof value === 'string') {
		const text = value.trim()
		return /^https?:\/\//i.test(text) ? text : null
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = findResultUrl(item, depth + 1)
			if (found) return found
		}
		return null
	}
	if (typeof value === 'object') {
		for (const key of ['url', 'imageUrl', 'image_url', 'output', 'result', 'data', 'image']) {
			const found = findResultUrl(value[key], depth + 1)
			if (found) return found
		}
	}
	return null
}

async function imageFromResponse(response) {
	let buffer = Buffer.from(response.data)
	const detected = await fileTypeFromBuffer(buffer).catch(() => null)
	if (detected?.mime?.startsWith('image/')) return buffer

	let json
	try {
		json = JSON.parse(buffer.toString('utf8').trim())
	} catch {
		throw new Error('API tidak mengembalikan gambar.')
	}

	const base64 = json?.base64 || json?.data?.base64
	if (typeof base64 === 'string') {
		buffer = Buffer.from(base64.replace(/^data:image\/[^;]+;base64,/i, ''), 'base64')
		const type = await fileTypeFromBuffer(buffer).catch(() => null)
		if (!type?.mime?.startsWith('image/')) throw new Error('Hasil base64 bukan gambar valid.')
		return buffer
	}

	const resultUrl = findResultUrl(json)
	if (!resultUrl) throw new Error(json?.message || json?.error || 'URL hasil remove background tidak ditemukan.')

	const result = await axios.get(resultUrl, {
		responseType: 'arraybuffer',
		timeout: TIMEOUT,
		maxContentLength: MAX_SIZE,
		maxBodyLength: MAX_SIZE
	})
	buffer = Buffer.from(result.data)
	const type = await fileTypeFromBuffer(buffer).catch(() => null)
	if (!type?.mime?.startsWith('image/')) throw new Error('File hasil API bukan gambar valid.')
	return buffer
}

export async function removeBackground(buffer) {
	if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Foto gagal diunduh.')
	if (buffer.length > MAX_SIZE) throw new Error('Ukuran foto maksimal 25 MB.')

	const imageUrl = await uploadImage(buffer)
	if (!/^https?:\/\//i.test(imageUrl || '')) throw new Error('Uploader tidak menghasilkan URL foto yang valid.')

	const response = await axios.get(API, {
		params: { url: imageUrl },
		responseType: 'arraybuffer',
		timeout: TIMEOUT,
		maxContentLength: MAX_SIZE,
		maxBodyLength: MAX_SIZE,
		headers: { Accept: 'image/*, application/json' }
	})

	return imageFromResponse(response)
}