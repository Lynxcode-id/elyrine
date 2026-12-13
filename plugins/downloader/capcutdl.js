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

import { capcutDownloader } from '../../scrape/capcut.js'

const URL_RE = /https?:\/\/[^\s]+/i

const extractUrl = (text = '') => {
  const found = (String(text).match(URL_RE) || [])[0]
  return found ? found.replace(/[)\]}>,.]+$/, '') : null
}

const buildCaption = (d) => {
  const lines = ['*[ CapCut Downloader ]*', '']
  if (d.title) lines.push(`• Judul: ${d.title}`)
  if (d.desc && d.desc !== d.title) lines.push(`• Deskripsi: ${d.desc}`)
  return lines.join('\n')
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  const src = (text || '').trim() || m.quoted?.text || m.quoted?.msg?.text || m.quoted?.caption || ''
  const url = extractUrl(src)
  if (!url) throw `*Contoh:* ${usedPrefix || '.'}${command} https://www.capcut.com/tv2/ZSXXSAX2q/`

  try {
    if (!/(^|\.)capcut\.com$/i.test(new URL(url).hostname)) throw 0
  } catch {
    throw 'Link nggak valid, harus dari capcut.com'
  }

  await m.react('⏳').catch(() => { })

  try {
    const res = await capcutDownloader(url)

    await conn.sendMessage(m.chat, {
      video: res.buffer,
      mimetype: 'video/mp4',
      caption: buildCaption(res)
    }, { quoted: m })

    await m.react('✅').catch(() => { })
  } catch (e) {
    console.error('[CAPCUT]', e)
    await m.react('❌').catch(() => { })
    const msg = e.response?.status ? `HTTP ${e.response.status}` : (e.message || 'Terjadi kesalahan')
    if (typeof m.gagal === 'function') return m.gagal(`Gagal mengunduh: ${msg}`, 'CapCut')
    throw `Gagal mengunduh: ${msg}`
  }
}

handler.help = ['capcutdl', 'ccdl']
handler.tags = ['downloader']
handler.command = /^(capcutdl|ccdl)$/i
handler.wait = true
handler.limit = true
handler.register = true

export default handler
