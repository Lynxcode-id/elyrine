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

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readAlbumMessage } from '../../lib/album.js'

const mimeOf = m => m.mimetype || (m.msg && m.msg.mimetype) || ''

async function downloadIfImage(target) {
  if (!target || !/^image\//i.test(mimeOf(target)) || typeof target.download !== 'function') return null
  try {
    return await target.download()
  } catch (e) {
    return null
  }
}

async function pickImage(m) {
  const direct = await downloadIfImage(m)
  if (direct) return direct
  const quoted = await downloadIfImage(m.quoted)
  if (quoted) return quoted

  let album = null
  try {
    album = await readAlbumMessage(m, { type: 'image' })
  } catch (e) {
    console.error('[YOUDIED] readAlbumMessage error:', (e && e.message) || e)
  }
  if (album && album.found && album.images.length) return album.images[0]
  return null
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const cmd = usedPrefix + command
  const info = `*YOU DIED*
Taruh fotomu (tanpa background) di template "You died!" rumput + item Minecraft.

*Cara pakai:*
• Reply foto *tanpa background* (PNG transparan) dengan *${cmd}*
• Kirim PNG sebagai *dokumen* (bukan foto biasa) dengan caption *${cmd}*, karena WhatsApp menghapus transparansi kalau dikirim sebagai foto
• Sticker juga bisa: reply stikernya dengan *${cmd}*

Cahaya, bayangan, dan gradasi gelap di sekeliling objek diatur otomatis biar menyatu dengan template.`

  const file = join(__dirname, '..', 'scrape', 'youdied.js')
  if (!existsSync(file)) throw `Scrape *youdied* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape youdied`

  const image = await pickImage(m)
  if (!image) return m.reply(info)

  await m.react('⚡').catch(() => {})

  try {
    const { default: youdied } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const data = await youdied({ image, debug: /--debug/i.test(String(text || '')) })
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat gambar')

    await conn.sendFile(m.chat, data.buffer, 'youdied.jpg', '', m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[YOUDIED]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal memproses gambar: ${(error && error.message) || error}`
  }
}

handler.help = ['youdied (reply foto tanpa background)']
handler.tags = ['maker']
handler.command = /^(youdied)$/i
handler.limit = true
handler.register = true

export default handler
