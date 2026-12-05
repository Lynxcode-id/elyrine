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

/**
 * .cardspotifyvid judul | artis | wm        (pakai sesi, 2 langkah)
 *
 * SESI 1 → reply SOUND dengan: .cardspotifyvid judul | artis | wm
 *          (menit mulai → jalan → akhir otomatis dari durasi sound)
 * SESI 2 → reply FOTO dengan:  .cardspotifyvid
 *          (foto jadi cover + background blur, video langsung dibuat)
 *
 * Kalau salah satu sesi gagal, sesi dihapus dan harus ulang dari sesi 1.
 * Sesi hangus otomatis setelah 5 menit.
 */

const sessions = new Map()
const SESSION_TTL = 5 * 60 * 1000
const MAX_TITLE = 120
const MAX_ARTIST = 160
const MAX_WM = 30

const cleanup = () => {
  const now = Date.now()
  for (const [k, v] of sessions) if (now - v.ts > SESSION_TTL) sessions.delete(k)
}

const mimeOf = x => x.mimetype || (x.msg && x.msg.mimetype) || ''

function kindOf(x) {
  if (!x || typeof x.download !== 'function') return null
  const mime = mimeOf(x)
  if (x.mtype === 'audioMessage' || /^audio\//i.test(mime)) return 'audio'
  if (x.mtype === 'videoMessage' || /^video\//i.test(mime)) return 'audio'
  if (x.mtype === 'imageMessage' || /^image\//i.test(mime)) return 'image'
  return null
}

function pickMedia(m) {
  const own = kindOf(m)
  if (own) return { kind: own, download: () => m.download() }
  const q = kindOf(m.quoted)
  if (q) return { kind: q, download: () => m.quoted.download() }
  return null
}

const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  cleanup()
  const cmd = usedPrefix + command
  const key = `${m.chat}:${m.sender}`
  const session = sessions.get(key)
  const media = pickMedia(m)

  const info = `*CARD SPOTIFY VIDEO*
Bikin video kartu music player (menit jalan otomatis ngikutin durasi sound).

*Sesi 1* → reply *sound* dengan:
${cmd} judul | artis | wm
Contoh: ${cmd} about you | the 1975 | lynx

*Sesi 2* → reply *foto* dengan:
${cmd}

• *judul* → judul lagu
• *artis* → nama pembuat lagu
• *wm* → tulisan di pill bawah kartu, contoh lynx (kosongin = pill hilang)
• Durasi sound maks 90 detik
• Sesi hangus 5 menit. Kalau ada sesi gagal, ulang dari sesi 1.`

  const restart = why => {
    sessions.delete(key)
    return m.reply(`${why}\n\nSesi dihapus, silakan *ulang dari sesi 1*: reply sound dengan\n${cmd} judul | artis | wm`)
  }

  if (!media) {
    if (session) {
      const sisa = Math.max(1, Math.ceil((SESSION_TTL - (Date.now() - session.ts)) / 60000))
      return m.reply(`✅ Sesi 1 sudah selesai (${session.title} • ${mmss(session.duration)}).\n\n*Sesi 2*: reply *foto* dengan ${cmd}\n_(sesi hangus dalam ${sisa} menit)_`)
    }
    return m.reply(info)
  }

  const file = join(__dirname, '..', 'scrape', 'cardspotifyvid.js')
  if (!existsSync(file)) throw `Scrape *cardspotifyvid* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape cardspotifyvid`
  const mod = await import(pathToFileURL(file).href + '?t=' + Date.now())

  if (media.kind === 'audio') {
    sessions.delete(key)

    const parts = String(text || '').split('|').map(v => v.trim())
    const [title = '', artist = '', wm = ''] = parts
    if (parts.length < 2 || !title || !artist) {
      return restart(`❌ *Sesi 1 gagal*: judul dan artis wajib diisi, pisahkan pakai tanda *|*\nContoh: ${cmd} about you | the 1975 | lynx`)
    }

    await m.react('⏳').catch(() => {})
    try {
      const audio = await media.download()
      if (!audio || !audio.length) throw new Error('Sound kosong / gagal diunduh')
      const duration = await mod.probeDuration(audio)
      const { minSec, maxSec } = mod.LIMIT
      if (duration < minSec) throw new Error(`Sound terlalu pendek (min ${minSec} detik)`)
      if (duration > maxSec) throw new Error(`Sound terlalu panjang (maks ${maxSec} detik, sound kamu ${mmss(duration)})`)

      sessions.set(key, {
        title: title.slice(0, MAX_TITLE),
        artist: artist.slice(0, MAX_ARTIST),
        wm: wm.slice(0, MAX_WM),
        audio,
        duration,
        ts: Date.now()
      })
      await m.react('✅').catch(() => {})
      return m.reply(`✅ *Sesi 1 selesai*\n• Judul: ${title}\n• Artis: ${artist}\n• WM: ${wm || '-'}\n• Durasi: 0:00 → ${mmss(duration)}\n\n*Sesi 2*: reply *foto* cover dengan ${cmd}\n_(sesi hangus dalam 5 menit)_`)
    } catch (e) {
      console.error('[CARDSPOTIFYVID] sesi 1:', (e && e.stack) || e)
      await m.react('❌').catch(() => {})
      return restart(`❌ *Sesi 1 gagal*: ${(e && e.message) || e}`)
    }
  }

  if (!session) {
    return m.reply(`❌ Sesi belum ada atau sudah hangus.\n\nMulai dari *sesi 1*: reply sound dengan\n${cmd} judul | artis | wm`)
  }
  if (session.busy) return m.reply('⏳ Video masih diproses, tunggu sebentar...')
  session.busy = true

  await m.react('⚡').catch(() => {})
  try {
    const cover = await media.download()
    if (!cover || !cover.length) throw new Error('Foto kosong / gagal diunduh')

    const data = await mod.default({
      cover,
      audio: session.audio,
      duration: session.duration,
      title: session.title,
      artist: session.artist,
      wm: session.wm
    })
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat video')

    sessions.delete(key)
    await conn.sendFile(m.chat, data.buffer, 'cardspotifyvid.mp4', '', m)
    await m.react('✅').catch(() => {})
  } catch (e) {
    console.error('[CARDSPOTIFYVID] sesi 2:', (e && e.stack) || e)
    await m.react('❌').catch(() => {})
    return restart(`❌ *Sesi 2 gagal*: ${(e && e.message) || e}`)
  }
}

handler.help = ['cardspotifyvid <judul | artis | wm> (reply sound, lalu reply foto)']
handler.tags = ['maker']
handler.command = /^(cardspotifyvid)$/i
handler.limit = true
handler.register = true

export default handler
