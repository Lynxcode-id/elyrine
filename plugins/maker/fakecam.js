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

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readAlbumMessage } from '../../lib/album.js'

/**
 * .camscreen
 *
 * FOTO:
 *   - Reply 1 foto dengan .camscreen
 *   - Atau kirim foto dengan caption .camscreen
 *   - Reply album -> foto pertama dipakai
 *
 * Foto ditaruh di kotak viewfinder (layar kamera hitam), seolah lagi diintip kamera.
 *
 * Flag opsional:
 *   --debug   kotak merah penanda area viewfinder (buat ngecek alignment)
 */

const FLAG_RE = /--(debug)(?:=(\S+))?/gi

function parseFlags(raw) {
  const flags = {}
  const text = raw.replace(FLAG_RE, (_, key, val) => {
    flags[key.toLowerCase()] = val === undefined ? true : val
    return ''
  }).replace(/\s{2,}/g, ' ').trim()
  return { flags, text }
}

const mimeOf = m => m.mimetype || (m.msg && m.msg.mimetype) || ''

async function downloadIfImage(target) {
  if (!target || !/^image\//i.test(mimeOf(target)) || typeof target.download !== 'function') return null
  try {
    return await target.download()
  } catch (e) {
    return null
  }
}

async function pickPhoto(m) {
  const direct = await downloadIfImage(m)
  if (direct) return direct
  const quoted = await downloadIfImage(m.quoted)
  if (quoted) return quoted

  let album = null
  try {
    album = await readAlbumMessage(m, { type: 'image' })
  } catch (e) {
    console.error('[CAMSCREEN] readAlbumMessage error:', (e && e.message) || e)
  }
  if (album && album.found && album.images.length) return album.images[0]
  return null
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const contoh = `${usedPrefix + command} (reply/kirim foto)`
  const { flags } = parseFlags(String(text || '').trim())

  const file = join(__dirname, '..', 'scrape', 'camscreen.js')
  if (!existsSync(file)) throw `Scrape *camscreen* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape camscreen`

  const photo = await pickPhoto(m)
  if (!photo) throw `Kirim atau reply 1 foto dulu.\nContoh: kirim foto dengan caption *${contoh}*`

  await m.react('⚡').catch(() => {})

  try {
    const { default: camscreen } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const data = await camscreen({ image: photo, debug: !!flags.debug })
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat gambar')

    await conn.sendFile(m.chat, data.buffer, 'camscreen.jpg', '', m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[CAMSCREEN]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal memproses gambar: ${(error && error.message) || error}`
  }
}

handler.help = ['camscreen (reply/kirim foto)']
handler.tags = ['maker']
handler.command = /^(camscreen|fakecam)$/i
handler.limit = true
handler.register = true

export default handler
