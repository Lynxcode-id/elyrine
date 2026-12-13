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

import { blendMusicCards, hasAlpha } from '../../scrape/musicblend.js'
import { removeBackground } from '../../lib/removebg.js'

const mediaOf = t => t?.mediaMessage?.[t.mediaType]

const isImage = t => {
  const media = mediaOf(t)
  const mime = t?.mimetype || t?.msg?.mimetype || media?.mimetype || ''
  return /^image\//i.test(mime) || /^imageMessage$/i.test(t?.mediaType || '')
}

async function pickImage(m) {
  for (const t of [m.quoted, m]) {
    if (!t || !isImage(t) || typeof t.download !== 'function') continue
    try {
      const buf = await t.download()
      if (Buffer.isBuffer(buf) && buf.length) return buf
    } catch (e) {
      console.error('[MUSICBLEND] download gagal:', e?.message || e)
    }
  }
  return null
}

const handler = async (m, { conn, usedPrefix, command }) => {
  const input = await pickImage(m)
  if (!input) {
    const q = m.quoted
    console.error('[MUSICBLEND] foto tidak ditemukan', { qType: q?.mtype, qMedia: !!q?.mediaMessage, qDownload: typeof q?.download })
    if (/image|document/i.test(q?.mtype || '')) {
      throw 'Foto yang kamu reply tidak bisa diunduh lagi (biasanya karena dikirim sebelum bot restart, jadi sudah tidak ada di cache bot). Kirim ulang fotonya langsung dengan caption *' + usedPrefix + command + '*.'
    }
    throw `Kirim atau reply foto dengan caption *${usedPrefix + command}*`
  }

  await m.wait()

  let person = input
  if (!(await hasAlpha(input))) {
    person = await removeBackground(input).catch(e => {
      throw `Remove background gagal: ${e?.message || e}`
    })
  }

  const result = await blendMusicCards(person).catch(e => {
    throw `Gagal memproses: ${e?.message === 'NO_ALPHA' ? 'background foto gagal dihapus, coba foto lain.' : e?.message || e}`
  })

  await conn.sendMessage(m.chat, { image: result, mimetype: 'image/jpeg' }, { quoted: m })
}

handler.help = ['musicblend (kirim/reply foto)']
handler.tags = ['maker']
handler.command = /^(musicblend)$/i
handler.limit = true
handler.register = true
handler.wait = true

export default handler
