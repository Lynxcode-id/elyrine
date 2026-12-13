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

const DEFAULT_BASE = 'https://rizkyrohan.ai.id'
const BASE = String(global.APIs?.rizkyrohan || DEFAULT_BASE).replace(/\/+$/, '')
const DURASI_REGEX = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/
const DEFAULT_PART = '00:30 - 01:30'
const toSec = (mm, ss) => parseInt(mm) * 60 + parseInt(ss)

let handler = async (m, { conn, text, usedPrefix, command }) => {
  const p = usedPrefix || '.'
  const apikey = global.APIKeys?.[BASE] || global.APIKeys?.[DEFAULT_BASE]
  if (!apikey) throw `API key belum diatur. Tambahkan di config.js:\nglobal.APIKeys['${BASE}'] = '<apikey>'`

  const input = String(text || '').trim()
  if (!input) {
    return m.reply([
      '♡ *LYRICS VIDEO*',
      `♡ ${p}${command} judul lagu`,
      `♡ ${p}${command} judul lagu | 00:30 - 01:30`,
      '',
      `♡ Contoh : ${p}${command} Angel Baby`,
      `♡ Lebih akurat : ${p}${command} judul - artis`,
      `♡ Contoh : ${p}${command} Closer | 00:20 - 01:20`,
      `♡ Tanpa waktu otomatis ${DEFAULT_PART}`
    ].join('\n'))
  }

  const [judul, durasiRaw] = input.split('|').map(v => v.trim())
  if (!judul) return m.reply('Masukkan judul lagu!')

  let part = DEFAULT_PART
  if (durasiRaw) {
    const d = durasiRaw.match(DURASI_REGEX)
    if (!d) return m.reply('Format durasi tidak valid!\nContoh: 00:30 - 01:30')
    const start = toSec(d[1], d[2])
    const end = toSec(d[3], d[4])
    if (end <= start) return m.reply('Waktu akhir harus lebih besar dari waktu awal.')
    const f = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
    part = `${f(start)} - ${f(end)}`
  }

  await m.react('⏱️').catch(() => { })

  try {
    const params = { key: apikey, title: judul, part }

    const { data } = await axios.get(`${BASE}/api/lyricsdev`, { params, timeout: 120000 })

    const res = data?.result || {}
    const videoUrl = res.videoUrl || res.video || res.url
    if (!data?.status || !videoUrl) {
      await m.react('❌').catch(() => { })
      return m.gagal(data?.message || 'Gagal membuat lyrics video. Coba lagi nanti.')
    }

    const { titleSong, durasi: apiDurasi, artis } = res

    await conn.sendMessage(m.chat, {
      video: { url: videoUrl },
      mimetype: 'video/mp4',
      caption: [
        '乂  *LYRICS VIDEO*',
        '',
        `♡ Judul : ${titleSong || judul}`,
        `♡ Artis : ${artis || '-'}`,
        `♡ Bagian : ${apiDurasi || part}`,
        '',
        `> © ${global.namebot || 'ERINE-AI'}`
      ].join('\n')
    }, { quoted: m })

    await m.react('✅').catch(() => { })
  } catch (e) {
    await m.react('❌').catch(() => { })
    const msg = e.response?.data?.message || e.message || String(e)
    return m.gagal(`Error: ${String(msg).replaceAll(apikey, '***')}`)
  }
}

handler.help = ['lyricsdev <judul> | <durasi>']
handler.tags = ['maker']
handler.command = /^lyricsdev$/i
handler.limit = true
handler.register = true

export default handler
