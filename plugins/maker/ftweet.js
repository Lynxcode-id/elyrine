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
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readAlbumMessage } from '../../lib/album.js'

/**
 * .tweet nama | username | isi tweet
 *
 * FOTO:
 *   - Kirim 2 foto sebagai ALBUM (pilih 2 foto sekaligus di galeri, kirim jadi satu),
 *     lalu REPLY album itu dengan .tweet nama|username|teks
 *     -> foto PERTAMA di album = FOTO TWEET (besar), foto KEDUA = AVATAR (profil)
 *     -> urutan kebalik? tambahin --swap
 *   - Reply 1 foto aja -> dipakai sebagai AVATAR (default) atau FOTO TWEET kalau pakai --photo
 *   - Foto nempel langsung di pesan .tweet ini (bukan reply) -> dipakai sebagai FOTO TWEET
 *
 * Mau avatar yang sama dipakai berkali-kali tanpa kirim ulang foto tiap saat?
 *   1) .twpp   (reply/kirim foto profil)         -> avatar kesimpen 10 menit
 *   2) .tweet nama | username | teks             -> avatar otomatis kepake dari langkah 1
 *
 * Flag opsional (taruh di mana saja di teks, dipisah spasi):
 *   --verified   centang biru
 *   --android    sumber "Twitter for Android" (default: iPhone)
 *   --web        sumber "Twitter Web App"
 *   --photo      kalau cuma reply 1 foto, paksa foto itu jadi FOTO TWEET bukan avatar
 *   --swap       kalau reply album 2 foto, tukar: foto pertama jadi avatar, kedua jadi foto tweet
 *   --rt=200     paksa jumlah retweet (default: random tiap kirim)
 *   --likes=900  paksa jumlah like (default: random tiap kirim)
 *   --date=18/07/21
 *   --time=10.20
 */

const FLAG_RE = /--(verified|photo|swap|debug|android|web|rt|likes|date|time)(?:=(\S+))?/gi
const AVATAR_TTL_MS = 10 * 60 * 1000
const avatarCache = new Map() // sender -> { buffer, expiresAt }
if (!global.tweetOutputs) global.tweetOutputs = new Set()

const sha = b => createHash('sha1').update(b).digest('hex')

function isOwnOutput(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return false
  if (global.tweetOutputs.has(sha(buf))) return true
  return buf.subarray(1, 4).toString() === 'PNG' && buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1350
}

function parseFlags(raw) {
  const flags = {}
  const text = raw.replace(FLAG_RE, (_, key, val) => {
    flags[key.toLowerCase()] = val === undefined ? true : val
    return ''
  }).replace(/\s{2,}/g, ' ').trim()
  return { flags, text }
}

function defaultTimeDate() {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(now)
  const get = t => {
    const found = parts.find(p => p.type === t)
    return found ? found.value : '00'
  }
  return { time: get('hour') + '.' + get('minute'), date: get('day') + '/' + get('month') + '/' + get('year') }
}

function cachedAvatar(sender) {
  const hit = avatarCache.get(sender)
  if (!hit) return null
  if (Date.now() > hit.expiresAt) {
    avatarCache.delete(sender)
    return null
  }
  return hit.buffer
}

function directImageMime(m) {
  return (m.mimetype || (m.msg && m.msg.mimetype) || '')
}

async function downloadIfImage(target) {
  if (!target) return null
  const mime = target.mimetype || (target.msg && target.msg.mimetype) || ''
  if (!/^image\//i.test(mime)) return null
  if (typeof target.download !== 'function') return null
  try {
    return await target.download()
  } catch (e) {
    return null
  }
}

function randomInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1))
}

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const cmd = String(command || '').toLowerCase()

  /* ===== .twpp / .setavatar: simpan foto profil sementara ===== */
  if (cmd === 'twpp' || cmd === 'setavatar') {
    const target = /^image\//i.test(directImageMime(m)) ? m : m.quoted
    const buf = await downloadIfImage(target)
    if (!buf) throw `Kirim atau reply foto buat dijadiin avatar.\nContoh: kirim foto dengan caption *${usedPrefix}twpp*`
    avatarCache.set(m.sender, { buffer: buf, expiresAt: Date.now() + AVATAR_TTL_MS })
    return m.reply(`✅ Foto profil disimpan. Lanjut pakai *${usedPrefix}tweet nama | username | teks*, avatar ini otomatis kepake selama 10 menit.`)
  }

  /* ===== .tweet / .faketweet ===== */
  const contoh = `${usedPrefix + command} Rin | rinmd | hari ini capek banget 😩`

  const raw = String(text || (m.quoted && (m.quoted.text || m.quoted.caption)) || '').trim()
  if (!raw) throw `Format: *${usedPrefix + command} nama | username | isi tweet*\nContoh: *${contoh}*\n\nReply album 2 foto buat avatar + foto tweet sekaligus (lihat ${usedPrefix}help ${command}).`

  const { flags, text: fields } = parseFlags(raw)

  const idx1 = fields.indexOf('|')
  if (idx1 < 0) throw `Pisahkan nama, username, dan isi tweet dengan tanda *|*\nContoh: *${contoh}*`
  const idx2 = fields.indexOf('|', idx1 + 1)
  if (idx2 < 0) throw `Pisahkan nama, username, dan isi tweet dengan tanda *|*\nContoh: *${contoh}*`

  const name = fields.slice(0, idx1).trim()
  const username = fields.slice(idx1 + 1, idx2).trim()
  const tweetText = fields.slice(idx2 + 1).trim()
  if (!name || !username || !tweetText) throw `Nama, username, dan isi tweet tidak boleh kosong.\nContoh: *${contoh}*`

  const file = join(__dirname, '..', 'scrape', 'tweet.js')
  if (!existsSync(file)) throw `Scrape *tweet* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape tweet`

  let photoBuf = null
  let avatarBuf = null

  let album = null
  try {
    album = await readAlbumMessage(m, { type: 'image' })
  } catch (e) {
    console.error('[ERINE TWEET] readAlbumMessage error:', (e && e.message) || e)
    album = null
  }

  if (album && album.found) {
    const imgs = album.images.filter(b => !isOwnOutput(b))
    if (imgs.length >= 2) {
      const [first, second] = imgs
      photoBuf = flags.swap ? second : first
      avatarBuf = flags.swap ? first : second
    } else if (album.expected > imgs.length || album.failed) {
      throw `Baru kebaca ${imgs.length} dari ${album.expected} foto. Tunggu sebentar sampai album selesai terkirim, lalu reply lagi.`
    } else if (imgs.length === 1) {
      if (flags.photo) photoBuf = imgs[0]
      else avatarBuf = imgs[0]
    }
  }

  if (!photoBuf && !avatarBuf) {
    const directBuf = /^image\//i.test(directImageMime(m)) ? await downloadIfImage(m) : null
    const quotedBuf = await downloadIfImage(m.quoted)
    if (directBuf && quotedBuf) {
      photoBuf = directBuf
      avatarBuf = quotedBuf
    } else {
      const single = directBuf || quotedBuf
      if (single) {
        if (flags.photo) photoBuf = single
        else avatarBuf = single
      }
    }
  }

  if (!avatarBuf) avatarBuf = cachedAvatar(m.sender)

  const d = defaultTimeDate()
  const rt = typeof flags.rt === 'string' ? flags.rt : formatNum(randomInt(3, 480))
  const likes = typeof flags.likes === 'string' ? flags.likes : formatNum(randomInt(15, 5200))
  const opt = {
    name,
    username,
    text: tweetText,
    verified: !!flags.verified,
    time: typeof flags.time === 'string' ? flags.time : d.time,
    date: typeof flags.date === 'string' ? flags.date : d.date,
    source: flags.web ? 'Twitter Web App' : flags.android ? 'Twitter for Android' : 'Twitter for iPhone',
    debug: !!flags.debug,
    stats: [{ n: rt, label: 'Retweets' }, { n: likes, label: 'Likes' }]
  }
  if (avatarBuf) opt.avatar = avatarBuf
  if (photoBuf) opt.image = photoBuf

  await m.react('⚡').catch(() => {})

  try {
    const { default: tweet } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const data = await tweet(opt)
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat tweet')

    global.tweetOutputs.add(sha(data.buffer))
    await conn.sendFile(m.chat, data.buffer, 'tweet.png', '', m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[ERINE TWEET]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal memproses tweet: ${(error && error.message) || error}`
  }
}

handler.help = ['ftweet <nama | username | teks>', 'twpp (reply foto)']
handler.tags = ['maker']
handler.command = /^(tweet|ftweet|twpp|setavatar)$/i
handler.limit = true
handler.register = true

export default handler
