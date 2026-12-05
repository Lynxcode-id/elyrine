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

  Plugin   : Audio Sticker (Static & Animated GIF)
  Path     : plugins/sticker/stickeraudio.js
  Desc     : Stiker bersuara maks 25 detik (auto-animate video & session foto 60 detik)
  Asal     : Nimzz (alur sesi), ©iEnz (pengiriman protobuf field 134), disesuaikan untuk Elyrine
*/

import {
	proto,
	downloadMediaMessage,
	downloadContentFromMessage
} from 'elyrine-baileys'
import { getStickerWatermark } from '../../lib/sticker-maker.js'
import {
	randomBytes,
	createCipheriv,
	createHmac,
	createHash,
	hkdfSync
} from 'node:crypto'
import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

const execFileAsync = promisify(execFile)
const MAX_DURATION = 25
const SESSION_SECONDS = 60
const FFMPEG = () => global.ffmpegPath || 'ffmpeg'
const COMMANDS = ['audiosticker', 'stikeraudio', 'stickeraudio', 'figurinhasom', 'saudio', 'soundsticker', 'stikersuara']
const CMD_RE = new RegExp(`^(${COMMANDS.join('|')})(\\s|$)`, 'i')
const AUDIO_MIME = 'audio/ogg; codecs=opus'

const LAYOUT_ERR = /channel layout[^\n]*not supported|Failed to configure (?:input|output) pad on (?:auto_)?(?:aresample|Parsed_)/i
const LAYOUT_FIXES = [
	'channelmap=map=0|1:channel_layout=stereo',
	'channelmap=map=0|0:channel_layout=stereo'
]

if (!globalThis.__audioStickerSessions) {
	globalThis.__audioStickerSessions = new Map()
}
const sessions = globalThis.__audioStickerSessions

let sendLock = Promise.resolve()
const withLock = (fn) => {
	const run = sendLock.then(fn, fn)
	sendLock = run.catch(() => {})
	return run
}

function makeSend(m, client, reply) {
	if (typeof reply === 'function') return reply
	return (t) => {
		if (typeof m.reply === 'function') return m.reply(t)
		return client.sendMessage(m.chat, { text: t }, { quoted: m })
	}
}

function makeReact(m, client) {
	return async (emoji) => {
		if (typeof m.react === 'function') {
			await Promise.resolve(m.react(emoji)).catch(() => {})
			return
		}
		if (client?.sendMessage) {
			await client.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})
		}
	}
}

function getSessionKey(m) {
	return `${m.chat}:${m.sender}`
}

function clearUserSession(key) {
	const existing = sessions.get(key)
	if (existing?.timer) clearTimeout(existing.timer)
	sessions.delete(key)
}

function unwrapMessageContainer(raw) {
	let cur = raw
	for (let i = 0; i < 6 && cur; i++) {
		const next =
			cur.ephemeralMessage?.message ||
			cur.viewOnceMessageV2?.message ||
			cur.viewOnceMessageV2Extension?.message ||
			cur.viewOnceMessage?.message ||
			cur.documentWithCaptionMessage?.message ||
			cur.editedMessage?.message
		if (!next) break
		cur = next
	}
	return cur || {}
}

function detectMediaInfo(node) {
	if (!node) return { kind: null, mime: '', seconds: 0, mediaObj: null, dlType: null }

	const container = unwrapMessageContainer(node.message || node.fakeObj?.message || {})
	const mtype =
		node.mtype ||
		node.type ||
		Object.keys(container).find(k =>
			/imageMessage|videoMessage|stickerMessage|audioMessage|documentMessage/i.test(k)
		) ||
		''

	const directMsg =
		node.msg && typeof node.msg === 'object' && (node.msg.mediaKey || node.msg.url || node.msg.directPath || node.msg.mimetype)
			? node.msg
			: null

	const mediaObj =
		directMsg ||
		container[mtype] ||
		container.videoMessage ||
		container.imageMessage ||
		container.stickerMessage ||
		container.audioMessage ||
		container.documentMessage ||
		(node.mediaKey || node.url || node.directPath ? node : null)

	const mime = String(node.mimetype || mediaObj?.mimetype || '').toLowerCase()
	const seconds = Number(mediaObj?.seconds || node.seconds || node.msg?.seconds || 0)

	if (/video/i.test(mime) || /videoMessage/i.test(mtype)) {
		const dlType = /documentMessage/i.test(mtype) ? 'document' : 'video'
		return { kind: 'video', mime: mime || 'video/mp4', seconds, mediaObj, dlType }
	}
	if (/webp/i.test(mime) || /stickerMessage/i.test(mtype)) {
		const isAnim = Boolean(mediaObj?.isAnimated)
		return { kind: 'webp', mime: 'image/webp', seconds, isAnimated: isAnim, mediaObj, dlType: 'sticker' }
	}
	if (/image/i.test(mime) || /imageMessage/i.test(mtype)) {
		const dlType = /documentMessage/i.test(mtype) ? 'document' : 'image'
		return { kind: 'image', mime: mime || 'image/jpeg', seconds: 0, mediaObj, dlType }
	}
	if (/audio|ogg|opus|mpeg|mp3|wav|m4a|aac/i.test(mime) || /audioMessage/i.test(mtype)) {
		const dlType = /documentMessage/i.test(mtype) ? 'document' : 'audio'
		return { kind: 'audio', mime: mime || 'audio/mpeg', seconds, mediaObj, dlType }
	}
	return { kind: null, mime: '', seconds: 0, mediaObj: null, dlType: null }
}

async function downloadBuffer(node, info, client) {
	if (!node) return null

	if (info?.mediaObj && info?.dlType && (info.mediaObj.mediaKey || info.mediaObj.directPath || info.mediaObj.url)) {
		try {
			const stream = await downloadContentFromMessage(info.mediaObj, info.dlType)
			const chunks = []
			for await (const chunk of stream) {
				chunks.push(chunk)
			}
			const buf = Buffer.concat(chunks)
			if (buf.length) return buf
		} catch {}
	}

	if (node.fakeObj?.message || node.message) {
		try {
			const msgObj = node.fakeObj?.message ? node.fakeObj : node
			const buf = await downloadMediaMessage(
				msgObj,
				'buffer',
				{},
				{
					logger: { info: () => {}, error: () => {}, warn: () => {} },
					reuploadRequest: client?.updateMediaMessage
				}
			)
			if (buf?.length) return buf
		} catch {}
	}

	if (info?.mediaObj && info?.dlType) {
		try {
			const synthetic = {
				key: node.key || { remoteJid: node.chat || 'status@broadcast', id: '0' },
				message: { [`${info.dlType}Message`]: info.mediaObj }
			}
			const buf = await downloadMediaMessage(
				synthetic,
				'buffer',
				{},
				{
					logger: { info: () => {}, error: () => {}, warn: () => {} },
					reuploadRequest: client?.updateMediaMessage
				}
			)
			if (buf?.length) return buf
		} catch {}
	}

	if (typeof node.download === 'function') {
		try {
			const buf = await node.download()
			if (buf?.length) return buf
		} catch {}
	}

	return null
}

function buildExifPayload(packname, author) {
	const json = {
		'sticker-pack-id': 'com.erine.ai.audiosticker',
		'sticker-pack-name': String(packname ?? ''),
		'sticker-pack-publisher': String(author ?? ''),
		emojis: ['🔊']
	}
	const exifAttr = Buffer.from([
		0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
		0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
		0x00, 0x00, 0x16, 0x00, 0x00, 0x00
	])
	const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8')
	const exif = Buffer.concat([exifAttr, jsonBuff])
	exif.writeUIntLE(jsonBuff.length, 14, 4)
	return exif
}

function injectExifRiffFallback(webpBuffer, exifData) {
	if (
		!Buffer.isBuffer(webpBuffer) ||
		webpBuffer.length < 16 ||
		webpBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
		webpBuffer.toString('ascii', 8, 12) !== 'WEBP'
	) {
		return webpBuffer
	}

	const chunks = []
	let offset = 12
	let hasVp8x = false
	let isAnim = false

	while (offset + 8 <= webpBuffer.length) {
		const id = webpBuffer.toString('ascii', offset, offset + 4)
		const size = webpBuffer.readUInt32LE(offset + 4)
		const padded = size + (size % 2)
		const end = Math.min(webpBuffer.length, offset + 8 + padded)
		const rawChunk = Buffer.from(webpBuffer.subarray(offset, end))

		if (id === 'VP8X') hasVp8x = true
		if (id === 'ANIM' || id === 'ANMF') isAnim = true
		if (id !== 'EXIF') chunks.push({ id, rawChunk })

		offset = end
	}

	if (!hasVp8x) {
		const vp8x = Buffer.alloc(18)
		vp8x.write('VP8X', 0, 4, 'ascii')
		vp8x.writeUInt32LE(10, 4)
		vp8x[8] = 0x18
		vp8x.writeUIntLE(511, 12, 3)
		vp8x.writeUIntLE(511, 15, 3)
		chunks.unshift({ id: 'VP8X', rawChunk: vp8x })
	} else {
		const vp8xEntry = chunks.find(c => c.id === 'VP8X')
		if (vp8xEntry && vp8xEntry.rawChunk.length >= 18) {
			vp8xEntry.rawChunk[8] |= 0x08
			if (isAnim) vp8xEntry.rawChunk[8] |= 0x02
		}
	}

	const padByte = exifData.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0)
	const exifHeader = Buffer.alloc(8)
	exifHeader.write('EXIF', 0, 4, 'ascii')
	exifHeader.writeUInt32LE(exifData.length, 4)
	chunks.push({ id: 'EXIF', rawChunk: Buffer.concat([exifHeader, exifData, padByte]) })

	const body = Buffer.concat(chunks.map(c => c.rawChunk))
	const header = Buffer.alloc(12)
	header.write('RIFF', 0, 4, 'ascii')
	header.writeUInt32LE(body.length + 4, 4)
	header.write('WEBP', 8, 4, 'ascii')

	return Buffer.concat([header, body])
}

async function addStickerExif(webpBuffer, packname, author) {
	const exifData = buildExifPayload(packname, author)
	try {
		const webpMod = await import('node-webpmux')
		const WebpImage = webpMod.default?.Image || webpMod.Image || webpMod.default
		if (WebpImage) {
			const img = new WebpImage()
			await img.load(webpBuffer)
			img.exif = exifData
			return await img.save(null)
		}
	} catch {}
	return injectExifRiffFallback(webpBuffer, exifData)
}

function isWebpAnimated(buf) {
	if (!Buffer.isBuffer(buf) || buf.length < 22) return false
	if (buf.toString('ascii', 12, 16) === 'VP8X' && (buf[20] & 0x02) !== 0) return true
	return buf.includes(Buffer.from('ANIM'))
}

async function videoBufferToAnimatedWebp(buffer) {
	const tmpId = randomBytes(6).toString('hex')
	const inPath = path.join(os.tmpdir(), `as_vid_${tmpId}.mp4`)
	const outPath = path.join(os.tmpdir(), `as_out_${tmpId}.webp`)

	const encodeAttempt = async (fps, qv) => {
		await execFileAsync(FFMPEG(), [
			'-y',
			'-i', inPath,
			'-t', String(MAX_DURATION),
			'-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`,
			'-c:v', 'libwebp',
			'-lossless', '0',
			'-compression_level', '6',
			'-q:v', String(qv),
			'-loop', '0',
			'-preset', 'picture',
			'-an',
			'-vsync', '0',
			outPath
		])
		return await fs.readFile(outPath)
	}

	try {
		await fs.writeFile(inPath, buffer)
		const profiles = [
			[10, 50],
			[8, 36],
			[6, 24],
			[5, 16]
		]
		let webp = null
		for (const [fps, qv] of profiles) {
			webp = await encodeAttempt(fps, qv)
			if (webp.length <= 880 * 1024) break
		}
		return webp
	} finally {
		await fs.unlink(inPath).catch(() => {})
		await fs.unlink(outPath).catch(() => {})
	}
}

async function imageBufferToWebp(buffer) {
	try {
		const sharp = (await import('sharp')).default
		return await sharp(buffer, { animated: true })
			.rotate()
			.resize(512, 512, {
				fit: 'contain',
				background: { r: 0, g: 0, b: 0, alpha: 0 }
			})
			.webp({ quality: 82 })
			.toBuffer()
	} catch {
		const tmpId = randomBytes(6).toString('hex')
		const inPath = path.join(os.tmpdir(), `as_img_${tmpId}.jpg`)
		const outPath = path.join(os.tmpdir(), `as_img_out_${tmpId}.webp`)
		try {
			await fs.writeFile(inPath, buffer)
			await execFileAsync(FFMPEG(), [
				'-y',
				'-i', inPath,
				'-vf', 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1',
				'-c:v', 'libwebp',
				'-lossless', '0',
				'-q:v', '80',
				'-an',
				outPath
			])
			return await fs.readFile(outPath)
		} finally {
			await fs.unlink(inPath).catch(() => {})
			await fs.unlink(outPath).catch(() => {})
		}
	}
}

async function buildStickerWithExif(buffer, kind, packname, author) {
	let rawWebp = buffer
	if (kind === 'video') {
		rawWebp = await videoBufferToAnimatedWebp(buffer)
	} else if (kind === 'image') {
		rawWebp = await imageBufferToWebp(buffer)
	}
	return await addStickerExif(rawWebp, packname, author)
}

async function convertToOggOpus(buffer, ext = 'mp3') {
	const tmpId = randomBytes(6).toString('hex')
	const inPath = path.join(os.tmpdir(), `ptt_in_${tmpId}.${ext}`)
	const outPath = path.join(os.tmpdir(), `ptt_out_${tmpId}.ogg`)

	const baseFilter = 'aresample=48000:async=1:first_pts=0'
	const runOnce = (filter) => execFileAsync(FFMPEG(), [
		'-y',
		'-i', inPath,
		'-vn',
		'-map', '0:a:0',
		'-map_metadata', '-1',
		'-t', String(MAX_DURATION),
		'-af', filter,
		'-c:a', 'libopus',
		'-b:a', '64k',
		'-ar', '48000',
		'-ac', '1',
		'-f', 'ogg',
		outPath
	])

	try {
		await fs.writeFile(inPath, buffer)

		try {
			await runOnce(baseFilter)
		} catch (e) {
			if (!LAYOUT_ERR.test(`${e?.message || ''}\n${e?.stderr || ''}`)) throw e
			let last = e
			for (const fix of LAYOUT_FIXES) {
				try {
					await runOnce(`${fix},${baseFilter}`)
					last = null
					break
				} catch (e2) {
					last = e2
				}
			}
			if (last) throw last
		}

		const oggBuffer = await fs.readFile(outPath)
		if (!oggBuffer || oggBuffer.length < 200) {
			throw new Error('Jalur audio kosong atau terlalu pendek.')
		}
		return oggBuffer
	} finally {
		await fs.unlink(inPath).catch(() => {})
		await fs.unlink(outPath).catch(() => {})
	}
}

const varint = (n) => {
	const o = []
	while (n > 127) {
		o.push((n % 128) | 128)
		n = Math.floor(n / 128)
	}
	o.push(n)
	return Buffer.from(o)
}

const ld = (f, body) => Buffer.concat([varint(f * 8 + 2), varint(body.length), body])

function parseWebp(b) {
	if (
		b.length < 30 ||
		b.toString('ascii', 0, 4) !== 'RIFF' ||
		b.toString('ascii', 8, 12) !== 'WEBP'
	) throw new Error('Invalid WebP')

	const c = b.toString('ascii', 12, 16)

	if (c === 'VP8 ') {
		return {
			width: b.readUInt16LE(26) & 0x3fff,
			height: b.readUInt16LE(28) & 0x3fff,
			isAnimated: false
		}
	}

	if (c === 'VP8L') {
		return {
			width: 1 + (b[21] | ((b[22] & 0x3f) << 8)),
			height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)),
			isAnimated: false
		}
	}

	if (c === 'VP8X') {
		return {
			width: 1 + b.readUIntLE(24, 3),
			height: 1 + b.readUIntLE(27, 3),
			isAnimated: (b[20] & 2) !== 0
		}
	}

	throw new Error('Unsupported WebP chunk')
}

const HKDF = {
	audio: 'WhatsApp Audio Keys',
	sticker: 'WhatsApp Image Keys'
}

async function uploadEncrypted(client, plain, kind) {
	const mediaKey = randomBytes(32)
	const k = Buffer.from(
		hkdfSync('sha256', mediaKey, Buffer.alloc(32), HKDF[kind], 112)
	)

	const iv = k.subarray(0, 16)
	const cipher = createCipheriv('aes-256-cbc', k.subarray(16, 48), iv)
	const enc = Buffer.concat([
		cipher.update(plain),
		cipher.final()
	])

	const mac = createHmac('sha256', k.subarray(48, 80))
		.update(iv)
		.update(enc)
		.digest()
		.subarray(0, 10)

	const file = Buffer.concat([enc, mac])
	const fileEncSha256 = createHash('sha256').update(file).digest()
	const tmp = path.join(
		os.tmpdir(),
		`as-${kind}-${randomBytes(8).toString('hex')}.enc`
	)

	await fs.writeFile(tmp, file)

	try {
		const opts = {
			fileEncSha256B64: fileEncSha256.toString('base64'),
			mediaType: kind
		}

		let res
		try {
			res = await client.waUploadToServer(tmp, opts)
		} catch (firstErr) {
			try {
				res = await client.waUploadToServer(createReadStream(tmp), opts)
			} catch {
				throw firstErr
			}
		}

		if (!res?.directPath) {
			throw new Error(`${kind} upload returned no directPath`)
		}

		return {
			url: res.mediaUrl || `https://mmg.whatsapp.net${res.directPath}`,
			directPath: res.directPath,
			mediaKey,
			fileEncSha256,
			fileSha256: createHash('sha256').update(plain).digest(),
			fileLength: plain.length,
			mediaKeyTimestamp: Math.floor(Date.now() / 1000)
		}
	} finally {
		fs.unlink(tmp).catch(() => {})
	}
}

async function sendCombinedAudioSticker(client, chat, stickerBuffer, audioBuffer) {
	const webp = parseWebp(stickerBuffer)

	const [a, s] = await Promise.all([
		uploadEncrypted(client, audioBuffer, 'audio'),
		uploadEncrypted(client, stickerBuffer, 'sticker')
	])

	const mediaDomainInfo = (key) =>
		ld(74, Buffer.concat([
			Buffer.from([0x08, 0x01]),
			ld(2, key)
		]))

	const audioBytes = Buffer.concat([
		Buffer.from(proto.Message.AudioMessage.encode(
			proto.Message.AudioMessage.create({
				url: a.url,
				mimetype: AUDIO_MIME,
				fileSha256: a.fileSha256,
				fileEncSha256: a.fileEncSha256,
				fileLength: a.fileLength,
				mediaKey: a.mediaKey,
				directPath: a.directPath,
				mediaKeyTimestamp: a.mediaKeyTimestamp
			})
		).finish()),
		ld(17, mediaDomainInfo(a.mediaKey))
	])

	const stickerBase = Buffer.concat([
		Buffer.from(proto.Message.StickerMessage.encode(
			proto.Message.StickerMessage.create({
				url: s.url,
				fileSha256: s.fileSha256,
				fileEncSha256: s.fileEncSha256,
				mediaKey: s.mediaKey,
				mimetype: 'image/webp',
				height: webp.height,
				width: webp.width,
				directPath: s.directPath,
				fileLength: s.fileLength,
				mediaKeyTimestamp: s.mediaKeyTimestamp,
				isAnimated: webp.isAnimated,
				stickerSentTs: Date.now()
			})
		).finish()),
		ld(17, Buffer.concat([
			mediaDomainInfo(s.mediaKey),
			ld(82, varint(13001))
		]))
	])

	const futureProofBody = ld(
		1,
		ld(26, Buffer.concat([
			stickerBase,
			ld(26, audioBytes)
		]))
	)

	const RAW = Symbol('rawFields')
	const payload = proto.Message.create({
		messageContextInfo: {
			messageSecret: randomBytes(32)
		}
	})

	payload[RAW] = [[134, futureProofBody]]

	return withLock(async () => {
		const originalEncode = proto.Message.encode

		proto.Message.encode = function (msg, w) {
			const out = originalEncode.call(this, msg, w)

			if (msg && msg[RAW]) {
				for (const [f, body] of msg[RAW]) {
					out.uint32(f * 8 + 2).bytes(body)
				}
			}

			return out
		}

		try {
			return await client.relayMessage(chat, payload, {})
		} finally {
			proto.Message.encode = originalEncode
		}
	})
}

function startStickerSession({ m, client, send, stickerBuffer, isAnimated, packname, author, usedPrefix, command }) {
	const key = getSessionKey(m)
	clearUserSession(key)

	const timer = setTimeout(() => {
		if (sessions.has(key)) {
			sessions.delete(key)
			if (client?.sendMessage) {
				client.sendMessage(m.chat, {
					text: `⏰ *SESI AUDIO STICKER BERAKHIR*\n> _Waktu tunggu ${SESSION_SECONDS} detik telah habis. Silakan kirim ulang foto jika ingin membuat Audio Sticker._`
				}, { quoted: m }).catch(() => {})
			}
		}
	}, SESSION_SECONDS * 1000)

	sessions.set(key, {
		stickerBuffer,
		isAnimated,
		packname,
		author,
		expiresAt: Date.now() + SESSION_SECONDS * 1000,
		processing: false,
		timer
	})

	return send(
		`✦ *SESI AUDIO STICKER AKTIF* ✦\n` +
		`> _Media stiker berhasil disimpan ke dalam sesi sementara._\n\n` +
		`╭─「 *DETAIL SESI* 」\n` +
		`│ ◦ *Pack* : *${packname}*\n` +
		`│ ◦ *Author* : *${author}*\n` +
		`│ ◦ *Tipe* : \`${isAnimated ? 'Animated GIF' : 'Static Image'}\`\n` +
		`│ ◦ *Durasi Audio Maks* : \`${MAX_DURATION} Detik\`\n` +
		`│ ◦ *Estimasi Waktu* : \`${SESSION_SECONDS} Detik\`\n` +
		`╰───────────────\n\n` +
		`╭─「 *LANGKAH SELANJUTNYA* 」\n` +
		`│ 1. Kirim *Audio MP3 / Voice Note / Video* langsung ke chat ini\n` +
		`│ 2. Atau *Reply Audio / Voice Note / Video* dengan \`${usedPrefix}${command}\`\n` +
		`│ 3. Ketik \`${usedPrefix}${command} batal\` untuk membatalkan\n` +
		`╰───────────────`
	)
}

const extOf = (info) =>
	info.kind === 'video'
		? 'mp4'
		: /ogg|opus/i.test(info.mime)
			? 'ogg'
			: /mp4|m4a|aac/i.test(info.mime)
				? 'm4a'
				: 'mp3'

async function consumeSessionWithAudio(m, client, send, react, session, audioNode, audioInfo) {
	const key = getSessionKey(m)
	session.processing = true
	await react('⏳')

	try {
		const audioBuf = await downloadBuffer(audioNode, audioInfo, client)
		if (!audioBuf || !audioBuf.length) throw new Error('Gagal mengunduh file audio/video.')

		const oggBuffer = await convertToOggOpus(audioBuf, extOf(audioInfo))

		await sendCombinedAudioSticker(client, m.chat, session.stickerBuffer, oggBuffer)

		clearUserSession(key)
		await react('✅')
	} catch (err) {
		session.processing = false
		console.error('[AUDIOSTICKER SESSION ERROR]', err)
		await react('❌')
		await send(`❌ Gagal menggabungkan suara ke stiker: ${err?.message || String(err)}`)
	}
}

const handler = async (m, extra = {}) => {
	const { sock, conn, text, reply, usedPrefix = '.', command = 'audiosticker' } = extra
	const client = conn || sock || m.conn || global.conn || global.sock
	const send = makeSend(m, client, reply)
	const react = makeReact(m, client)

	const key = getSessionKey(m)
	const activeSession = sessions.get(key)
	const rawText = String(text || '').trim()

	if (/^(batal|cancel|stop)$/i.test(rawText)) {
		if (!activeSession) return send('⚠️ Tidak ada sesi Audio Sticker yang sedang aktif.')
		clearUserSession(key)
		await react('✅')
		return send('✅ Sesi Audio Sticker berhasil dibatalkan.')
	}

	const ownInfo = detectMediaInfo(m)
	const quoted = m.quoted
	const quotedInfo = detectMediaInfo(quoted)

	const hasOwnVisual = ownInfo.kind === 'video' || ownInfo.kind === 'image' || ownInfo.kind === 'webp'
	const hasQuotedVisual = quotedInfo.kind === 'video' || quotedInfo.kind === 'image' || quotedInfo.kind === 'webp'
	const hasOwnAudio = ownInfo.kind === 'audio'
	const hasQuotedAudio = quotedInfo.kind === 'audio'

	if (activeSession && !activeSession.processing && (hasOwnAudio || hasQuotedAudio) && !hasOwnVisual) {
		const targetAudioNode = hasOwnAudio ? m : quoted
		const targetAudioInfo = hasOwnAudio ? ownInfo : quotedInfo
		return await consumeSessionWithAudio(m, client, send, react, activeSession, targetAudioNode, targetAudioInfo)
	}

	if (!hasOwnVisual && !hasQuotedVisual && !hasOwnAudio && !hasQuotedAudio) {
		if (activeSession) {
			const remSec = Math.max(1, Math.ceil((activeSession.expiresAt - Date.now()) / 1000))
			return send(
				`⏳ *SESI MASIH AKTIF (${remSec} DETIK)*\n\n` +
				`Silakan kirim *Audio MP3 / Voice Note* atau reply sebuah audio dengan \`${usedPrefix}${command}\`.\n` +
				`Ketik \`${usedPrefix}${command} batal\` untuk membatalkan sesi.`
			)
		}

		return send(
			`✦ *AUDIO STICKER GENERATOR* ✦\n` +
			`> _Buat stiker gambar atau GIF bergerak yang mengeluarkan suara saat diketuk._\n\n` +
			`╭─「 *CARA PAKAI (VERSI FOTO)* 」\n` +
			`│ 1. Kirim/Reply *Foto* dengan \`${usedPrefix}${command}\`\n` +
			`│ 2. Bot akan membuka sesi selama *${SESSION_SECONDS} detik*\n` +
			`│ 3. Kirim/Reply *Audio MP3 / Voice Note* (maks ${MAX_DURATION}d)!\n` +
			`╰───────────────\n\n` +
			`╭─「 *CARA PAKAI (VERSI VIDEO)* 」\n` +
			`│ ◦ Kirim/Reply *Video (maks ${MAX_DURATION} detik)* dengan \`${usedPrefix}${command}\`\n` +
			`│   _(Otomatis jadi stiker GIF bergerak + suara video)_\n` +
			`│ ◦ Custom Pack: \`${usedPrefix}${command} PackName|Author\`\n` +
			`╰───────────────`
		)
	}

	if (!hasOwnVisual && !hasQuotedVisual && (hasOwnAudio || hasQuotedAudio)) {
		return send(
			`⚠️ *FOTO / STIKER BELUM DIPILIH*\n\n` +
			`Silakan kirim atau reply *Foto / Stiker* terlebih dahulu dengan perintah \`${usedPrefix}${command}\`, lalu bot akan memberikan waktu *${SESSION_SECONDS} detik* untuk membalas audio ini.`
		)
	}

	await react('⏳')

	try {
		const [customPack, customAuth] = rawText.includes('|')
			? rawText.split('|').map(s => s.trim())
			: [rawText, '']

		const wm = getStickerWatermark()

		const packname =
			customPack ||
			wm.packName ||
			global.stickpack ||
			global.packname ||
			global.namebot ||
			'Erine AI'

		const author =
			customAuth ||
			wm.publisher ||
			global.stickauth ||
			global.author ||
			m.pushName ||
			'Sticker'

		const visualNode = hasOwnVisual ? m : quoted
		const visualInfo = hasOwnVisual ? ownInfo : quotedInfo
		const isVideo = visualInfo.kind === 'video'
		const videoSeconds = visualInfo.seconds || 0

		if (isVideo && videoSeconds > MAX_DURATION) {
			await react('❌')
			return send(`⚠️ Durasi video maksimal *${MAX_DURATION} detik* untuk dijadikan Audio Sticker.`)
		}

		const visualData = await downloadBuffer(visualNode, visualInfo, client)
		if (!visualData || !visualData.length) {
			throw new Error('Gagal mengunduh media foto/video.')
		}

		const stickerBuffer = await buildStickerWithExif(visualData, visualInfo.kind, packname, author)
		const isAnimated = isVideo || isWebpAnimated(stickerBuffer)

		if (hasOwnVisual && hasQuotedAudio) {
			const audioBuf = await downloadBuffer(quoted, quotedInfo, client)
			if (!audioBuf || !audioBuf.length) throw new Error('Gagal mengunduh audio yang di-reply.')
			const oggBuffer = await convertToOggOpus(audioBuf, extOf(quotedInfo))
			await sendCombinedAudioSticker(client, m.chat, stickerBuffer, oggBuffer)
			clearUserSession(key)
			await react('✅')
			return
		}

		if (isVideo) {
			try {
				const oggBuffer = await convertToOggOpus(visualData, 'mp4')
				await sendCombinedAudioSticker(client, m.chat, stickerBuffer, oggBuffer)
				clearUserSession(key)
				await react('✅')
				return
			} catch (e) {
				console.error('[AUDIOSTICKER VIDEO]', e)
				await react('⏳')
				return await startStickerSession({
					m,
					client,
					send,
					stickerBuffer,
					isAnimated: true,
					packname,
					author,
					usedPrefix,
					command
				})
			}
		}

		return await startStickerSession({
			m,
			client,
			send,
			stickerBuffer,
			isAnimated,
			packname,
			author,
			usedPrefix,
			command
		})
	} catch (e) {
		console.error('[AUDIOSTICKER ERROR]', e)
		await react('❌')
		await send(`❌ Gagal memproses media: ${e?.message || String(e)}`)
	}
}

handler.before = async function (m, extra = {}) {
	if (!m || m.fromMe) return false
	const key = getSessionKey(m)
	const session = sessions.get(key)
	if (!session || session.processing) return false

	if (Date.now() > session.expiresAt) {
		clearUserSession(key)
		return false
	}

	const bodyText = String(m.text || m.body || '').trim()
	const prefixUsed = String((extra.match?.[0] || [])[0] || '')
	const withoutPrefix = prefixUsed && bodyText.startsWith(prefixUsed) ? bodyText.slice(prefixUsed.length).trim() : bodyText
	if (CMD_RE.test(withoutPrefix) || CMD_RE.test(bodyText.replace(/^[^\p{L}\p{N}\s]{1,3}/u, '').trim())) {
		return false
	}

	const ownInfo = detectMediaInfo(m)
	const quoted = m.quoted
	const quotedInfo = detectMediaInfo(quoted)

	const isDirectAudio = ownInfo.kind === 'audio'
	const isReplyToAudio = !bodyText && quotedInfo.kind === 'audio'

	if (!isDirectAudio && !isReplyToAudio) return false

	const { sock, conn, reply } = extra
	const client = conn || this || sock || m.conn || global.conn || global.sock
	const send = makeSend(m, client, reply)
	const react = makeReact(m, client)

	const targetNode = isDirectAudio ? m : quoted
	const targetInfo = isDirectAudio ? ownInfo : quotedInfo

	await consumeSessionWithAudio(m, client, send, react, session, targetNode, targetInfo)
	return true
}

handler.help = ['audiosticker [pack|author]', 'stikeraudio', 'stickeraudio', 'figurinhasom', 'saudio']
handler.tags = ['sticker']
handler.command = COMMANDS
handler.desc = 'Membuat stiker gambar/GIF bersuara (Audio Sticker) maks 25 detik dengan sistem sesi'
handler.limit = true

export default handler
