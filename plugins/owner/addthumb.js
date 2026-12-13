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

import { uploadOne } from '../uploader/tourlgh.js'
import { normKind, setThumbUrl, delThumbUrl, getThumbUrl, getPreview } from '../../lib/wlthumb.js'

let handler = async (m, { conn, args, usedPrefix, command }) => {
    const cmd = command.toLowerCase()
    const kind = normKind(args[0])
    const usage = `Pakai:\n• Reply foto → ${usedPrefix}addthumb welcome | left\n• ${usedPrefix}delthumb welcome | left\n• ${usedPrefix}cekthumb`

    if (cmd === 'cekthumb') {
        const w = getThumbUrl('welcome'), l = getThumbUrl('left')
        return m.reply(`Thumbnail link-preview\n\n*Welcome:* ${w || 'belum diset (pakai gambar default)'}\n*Left:* ${l || 'belum diset (pakai gambar default)'}`)
    }
    if (!kind) return m.reply(usage)

    if (cmd === 'delthumb') {
        if (!delThumbUrl(kind)) throw `Thumbnail ${kind} belum diset.`
        return m.reply(`Thumbnail ${kind} dihapus, kembali ke tampilan default.`)
    }

    const q = m.quoted ? m.quoted : m
    const mime = (q.msg || q).mimetype || ''
    if (!/^image\//i.test(mime) || typeof q.download !== 'function') throw `Reply/kirim *foto* dengan caption ${usedPrefix}addthumb ${kind}`
    await m.react('⏳')
    try {
        const buffer = await q.download()
        if (!buffer?.length) throw new Error('gagal mengunduh gambar')
        const { url } = await uploadOne(buffer, mime, 'image', 0)
        setThumbUrl(kind, url)
        await getPreview(kind)   // pemanasan: langsung dicek valid & di-cache
        await m.react('✅')
        m.reply(`Thumbnail *${kind}* disimpan.\n${url}\n\nSekarang pesan ${kind} tampil sebagai link-preview dengan gambar ini.`)
    } catch (e) {
        delThumbUrl(kind)
        await m.react('❌')
        throw `Gagal: ${e.message || e}`
    }
}

handler.help = ['addthumb welcome|left', 'delthumb welcome|left', 'cekthumb']
handler.tags = ['owner']
handler.command = /^(addthumb|delthumb|cekthumb)$/i
handler.owner = true

export default handler
