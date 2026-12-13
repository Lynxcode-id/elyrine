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

import fs from 'fs'
import { startCall, prepareAudio, tmpAudioPath, MAX_DURATION_MS } from '../../lib/callplay.js'

const FOOTER = 'with love, elyra !!'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
const MAX_SIZE = 50 * 1024 * 1024

const usage = p => [
  '📞 *Call Play*',
  '',
  'Bot menelepon lalu memutar musik.',
  'Kamu cukup angkat dan dengarkan.',
  '',
  `♡ ${p}callplay <judul / link>`,
  `♡ ${p}callplay <judul> | <nomor>  (owner)`,
  `♡ balas audio/voice note lalu ${p}callplay`,
  '',
  `Matikan kapan saja: ${p}callstop`,
  '',
  FOOTER
].join('\n')

const isUrl = s => /^https?:\/\/\S+$/i.test(s)
const isYoutube = s => /(?:youtu\.be\/|youtube\.com\/|music\.youtube\.com\/)/i.test(s)

async function fromQuoted(m) {
  const q = m.quoted
  if (!q) return null
  const mime = String(q.mimetype || q.msg?.mimetype || '')
  if (!/^(audio|video)\//i.test(mime)) return null
  const buf = await q.download()
  if (!buf?.length) throw new Error('Gagal mengunduh audio yang dibalas.')
  const file = tmpAudioPath(/video/i.test(mime) ? 'mp4' : 'ogg')
  await fs.promises.writeFile(file, buf)
  return { source: file, file, title: 'Audio balasan', ms: MAX_DURATION_MS }
}

async function fromYoutube(query) {
  const yts = (await import('lynx-yts')).default
  const axios = (await import('axios')).default
  const { savetubeDownloader } = await import('../../lib/ytaudio.js')

  const id = query.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/)|music\.youtube\.com\/watch\?(?:\S*&)?v=)([\w-]{11})/i)?.[1]
  const v = id ? await yts({ videoId: id }) : ((await yts(query))?.videos || [])[0]
  if (!v) throw new Error(`Hasil untuk "${query}" tidak ditemukan.`)
  if (!v.url) v.url = `https://youtu.be/${id}`

  const info = await savetubeDownloader(v.url, { quality: 128 })
  const pick = { url: info.download_url, ext: 'mp3' }

  const res = await axios.get(pick.url, {
    responseType: 'arraybuffer', timeout: 120000,
    maxContentLength: MAX_SIZE, maxBodyLength: MAX_SIZE,
    headers: { 'User-Agent': UA }
  })
  const buf = Buffer.from(res.data)
  if (!buf.length) throw new Error('File audio kosong.')

  const file = tmpAudioPath(pick.ext || 'mp3')
  await fs.promises.writeFile(file, buf)
  return { source: file, file, title: info.title || v.title, ms: ((v.seconds || 0) + 3) * 1000 }
}

let handler = async (m, { conn, text, usedPrefix, isOwner }) => {
  const p = usedPrefix || '.'
  const [rawQuery, rawTarget] = (text || '').split('|').map(s => s.trim())

  let target
  if (rawTarget) {
    if (!isOwner) throw 'Menelepon nomor lain hanya untuk owner. Tanpa nomor, bot akan menelepon kamu sendiri.'
    target = rawTarget.replace(/\D/g, '')
    if (target.length < 8 || target.length > 16) throw 'Nomor tidak valid. Contoh: 628123456789'
  } else {
    target = String(conn.getNumber(m.sender) || '').replace(/\D/g, '')
    if (!target) throw 'Nomor kamu tidak terbaca, coba lagi.'
  }

  const query = rawQuery || ''
  if (!query && !m.quoted) throw usage(p)

  await m.react('⏳').catch(() => {})
  let media
  try {
    media = (!query && (await fromQuoted(m))) || null
    if (!media) {
      if (!query) throw new Error('Balas audio atau voice note, atau tulis judul lagunya.')
      if (isUrl(query) && !isYoutube(query)) media = { source: query, title: query, ms: MAX_DURATION_MS }
      else media = await fromYoutube(query)
    }
  } catch (e) {
    await m.react('❌').catch(() => {})
    return m.gagal(`Gagal menyiapkan audio: ${e.message}`, 'Call Play')
  }

  const prepared = await prepareAudio(media.source)
  const files = [media.file, prepared?.file].filter(Boolean)

  try {
    const entry = await startCall({
      conn, target,
      source: prepared?.source || media.source, files,
      durationMs: media.ms,
      owner: m.sender, chat: m.chat, title: media.title,
      onEnd: reason => conn.sendMessage(m.chat, {
        text: `📴 Panggilan selesai.\n♡ Lagu : ${media.title}\n♡ Alasan : ${reason}`
      }, { quoted: m })
    })
    await m.react('📞').catch(() => {})
    const menit = Math.ceil(entry.limit / 60000)
    return m.reply([
      '📞 *Memanggil...*',
      '',
      `♡ Tujuan : ${target}`,
      `♡ Lagu   : ${media.title}`,
      `♡ Batas  : ${menit} menit`,
      '',
      `Angkat teleponnya, musik langsung diputar.`,
      `Matikan kapan saja: ${p}callstop`,
      '',
      FOOTER
    ].join('\n'))
  } catch (e) {
    for (const f of files) fs.promises.unlink(f).catch(() => {})
    await m.react('❌').catch(() => {})
    return m.gagal(e.message || String(e), 'Call Play')
  }
}

handler.help = ['callplay <judul/link>']
handler.tags = ['tools']
handler.command = /^(callplay|cplay|telponmusik)$/i
handler.limit = true
handler.register = true

export default handler
