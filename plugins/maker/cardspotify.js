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
 * .cardspotify teks atas | judul | artis | awal | akhir
 *
 *   teks atas = tulisan kecil di atas judul (boleh kosong)
 *   awal      = menit mulai lagu, contoh 0:00 (default 0:00)
 *   akhir     = durasi lagu,      contoh 3:50 (default 3:20)
 *
 * Contoh: .cardspotify lynxdecode | about you | the 1975 | 0:00 | 3:50
 *
 * FOTO COVER:
 *   - Kirim foto dengan caption .cardspotify ...
 *   - Atau reply foto dengan .cardspotify ...
 *   - Reply album -> foto pertama dipakai
 *
 * Flag opsional (taruh paling akhir, pakai spasi):
 *   --remain=off   kanan tampil durasi total, bukan sisa waktu (-2:05)
 *   --debug        garis bantu merah
 */

const FLAG_RE = /(?:^|\s)--(remain|debug)(?:=([^\s|]+))?/gi
const TIME_RE = /^(\d{1,3}:)?\d{1,2}:\d{2}$|^\d+$/

function parseFlags(raw) {
  const flags = {}
  const text = raw.replace(FLAG_RE, (_, key, val) => {
    flags[key.toLowerCase()] = val === undefined ? true : val
    return ' '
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

async function pickCover(m) {
  const direct = await downloadIfImage(m)
  if (direct) return direct
  const quoted = await downloadIfImage(m.quoted)
  if (quoted) return quoted

  let album = null
  try {
    album = await readAlbumMessage(m, { type: 'image' })
  } catch (e) {
    console.error('[CARDSPOTIFY] readAlbumMessage error:', (e && e.message) || e)
  }
  if (album && album.found && album.images.length) return album.images[0]
  return null
}

const toSec = v => {
  const p = String(v).split(':').map(Number)
  return p.reduce((a, n) => a * 60 + n, 0)
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const cmd = usedPrefix + command
  const info = `*CARD SPOTIFY*
Bikin kartu music player iOS dari foto cover.

*Format:*
${cmd} teks atas | judul | artis | awal | akhir

*Contoh:*
${cmd} lynxdecode | about you | the 1975 | 0:00 | 3:50

*Keterangan:*
• *teks atas* → tulisan kecil di atas judul (boleh kosong)
• *judul* → judul lagu
• *artis* → nama pembuat lagu
• *awal* → menit mulai, contoh 0:00 (default 0:00)
• *akhir* → durasi lagu, contoh 3:50 (default 3:20)

*Cover:* kirim foto dengan caption format di atas, atau reply foto pakai command ini.
*Tanpa teks atas:* ${cmd} | about you | the 1975 | 0:00 | 3:50
*Opsional:* tambah --remain=off di akhir biar kanan tampil durasi total, bukan sisa waktu.

Teks kepanjangan otomatis kepotong + fade di kanan, kayak player iOS asli.`

  const raw = String(text || '').trim()
  if (!raw) return m.reply(info)

  const { flags, text: fields } = parseFlags(raw)
  const parts = fields.split('|').map(v => v.trim())
  if (parts.length < 3) return m.reply(`Format kurang lengkap, pisahkan tiap bagian pakai tanda *|*\n\n${info}`)

  const [label = '', title = '', artist = '', start = '', end = ''] = parts
  if (!title) return m.reply(`Judul lagu tidak boleh kosong.\n\n${info}`)
  if (!artist) return m.reply(`Nama artis tidak boleh kosong.\n\n${info}`)

  const startT = start || '0:00'
  const endT = end || '3:20'
  if (!TIME_RE.test(startT)) return m.reply(`Menit awal *${startT}* formatnya salah, contoh: *0:00* atau *1:15*\n\n${info}`)
  if (!TIME_RE.test(endT)) return m.reply(`Menit akhir *${endT}* formatnya salah, contoh: *3:50*\n\n${info}`)
  if (toSec(endT) <= 0) return m.reply(`Menit akhir harus lebih dari 0:00`)
  if (toSec(startT) > toSec(endT)) return m.reply(`Menit awal (*${startT}*) tidak boleh lebih besar dari menit akhir (*${endT}*)`)

  const file = join(__dirname, '..', 'scrape', 'cardspotify.js')
  if (!existsSync(file)) throw `Scrape *cardspotify* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape cardspotify`

  const cover = await pickCover(m)
  if (!cover) return m.reply(`Kirim atau reply 1 foto buat cover.\n\n${info}`)

  const opt = { title, artist, label, cover, start: startT, end: endT, debug: !!flags.debug }
  if (typeof flags.remain === 'string') opt.remain = !/^(off|false|0|no)$/i.test(flags.remain)

  await m.react('⚡').catch(() => {})

  try {
    const { default: cardspotify } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const data = await cardspotify(opt)
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat card')

    await conn.sendFile(m.chat, data.buffer, 'cardspotify.jpg', '', m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[CARDSPOTIFY]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal memproses card: ${(error && error.message) || error}`
  }
}

handler.help = ['cardspotify <teks atas | judul | artis | awal | akhir> (kirim/reply foto)']
handler.tags = ['maker']
handler.command = /^(cardspotify)$/i
handler.limit = true
handler.register = true

export default handler
