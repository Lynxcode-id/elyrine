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
 * .timpateks1 .. .timpateks14
 *
 * FOTO BACKGROUND:
 *   - Reply 1 foto dengan .timpateks<nomor>
 *   - Atau kirim foto dengan caption .timpateks<nomor>
 *   - Reply album -> foto pertama dipakai
 *
 * Template hijau yang disediain otomatis dibuang backgroundnya (chroma key),
 * yang kepasang cuma stiker teksnya, numpuk di atas foto yang direply/dikirim.
 *
 * Alias: .tt1 .. .tt14
 * Flag opsional:
 *   --debug   garis merah penanda tepi kanvas (buat ngecek)
 */

const TOTAL = 14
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
    console.error('[TIMPATEKS] readAlbumMessage error:', (e && e.message) || e)
  }
  if (album && album.found && album.images.length) return album.images[0]
  return null
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const match = String(command || '').toLowerCase().match(/^(?:timpateks(\d{1,2})?|tt(\d{1,2}))$/)
  const raw = match && (match[1] || match[2])
  if (!raw) {
    throw `Command ini butuh nomor template.\nPakai *${usedPrefix}timpateks1* sampai *${usedPrefix}timpateks${TOTAL}* (atau *${usedPrefix}tt1*-*${usedPrefix}tt${TOTAL}*).\nContoh: *${usedPrefix}timpateks1* (reply/kirim foto)`
  }
  const index = parseInt(raw, 10)
  if (!index || index < 1 || index > TOTAL) {
    throw `Nomor template tidak valid. Pakai *${usedPrefix}timpateks1* sampai *${usedPrefix}timpateks${TOTAL}*.`
  }

  const contoh = `${usedPrefix}timpateks${index} (reply/kirim foto)`
  const { flags } = parseFlags(String(text || '').trim())

  const file = join(__dirname, '..', 'scrape', 'timpateks.js')
  if (!existsSync(file)) throw `Scrape *timpateks* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape timpateks`

  const photo = await pickPhoto(m)
  if (!photo) throw `Kirim atau reply 1 foto dulu buat background.\nContoh: kirim foto dengan caption *${contoh}*`

  await m.react('⚡').catch(() => {})

  try {
    const { default: timpateks } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const data = await timpateks({ index, photo, debug: !!flags.debug })
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat gambar')

    await conn.sendFile(m.chat, data.buffer, `timpateks${index}.jpg`, '', m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[TIMPATEKS]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal memproses gambar: ${(error && error.message) || error}`
  }
}

handler.help = [`timpateks1-${TOTAL} (reply/kirim foto)`]
handler.tags = ['maker']
handler.command = /^(?:timpateks(\d{1,2})?|tt(\d{1,2}))$/i
handler.limit = true
handler.register = true

export default handler
