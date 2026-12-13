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

const THEME = 'whatsapp'
const TIMEZONE = 'Asia/Makassar'

const MAX_TEXT = 1000
const MAX_NAME = 40
const MAX_REPLY = 300

let modPromise = null
let warm = null
const loadMod = () => (modPromise ||= import('iqc-maker'))
const preloadOnce = mod => (warm ||= Promise.resolve(mod.preload()).catch(() => {}))

const mimeOf = x => (x && (x.mimetype || (x.msg && x.msg.mimetype))) || ''
const isImage = x =>
  !!x && typeof x.download === 'function' &&
  (x.mtype === 'imageMessage' || /^image\/(jpe?g|png|webp)/i.test(mimeOf(x)))

function mediaLabel(q) {
  const mime = mimeOf(q)
  if (q.mtype === 'stickerMessage') return '🏷️ Stiker'
  if (q.mtype === 'imageMessage' || /^image\//i.test(mime)) return '📷 Foto'
  if (q.mtype === 'videoMessage' || /^video\//i.test(mime)) return '🎥 Video'
  if (q.mtype === 'audioMessage' || /^audio\//i.test(mime)) return '🎵 Audio'
  if (q.mtype === 'documentMessage') return '📄 Dokumen'
  return 'Pesan'
}

const quotedText = q => String((q && (q.text || q.caption)) || '').trim()

async function quotedName(conn, q) {
  try {
    const n = q.name || (typeof conn.getName === 'function' ? await conn.getName(q.sender) : '')
    if (n) return String(n)
  } catch {}
  return String(q.sender || '').split('@')[0] || 'Pengguna'
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const cmd = usedPrefix + command
  const info = `*IQC*
Fake chat WhatsApp iPhone.

*Cara pakai:*
• ${cmd} halo semua
• ${cmd} teks | nama | pesan yang dibalas
• Reply sebuah chat + ${cmd} teks → muncul bubble reply otomatis
• Reply sebuah chat + ${cmd} → teksnya diambil dari chat itu
• Kirim/reply foto + ${cmd} [caption] → gambar di dalam bubble`

  const raw = String(text || '').trim()
  const q = m.quoted || null
  const imgSrc = isImage(m) ? m : isImage(q) ? q : null

  let body = raw
  let reply = null

  const parts = raw.split('|').map(s => s.trim())
  if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
    body = parts[0]
    reply = { name: parts[1].slice(0, MAX_NAME), text: parts.slice(2).join(' | ').slice(0, MAX_REPLY) }
  } else if (parts.length === 2) {
    return m.reply(`Format reply: *${cmd} teks | nama | pesan yang dibalas*`)
  } else if (q && raw && !imgSrc) {
    reply = {
      name: (await quotedName(conn, q)).slice(0, MAX_NAME),
      text: (quotedText(q) || mediaLabel(q)).slice(0, MAX_REPLY)
    }
  } else if (q && !raw && !imgSrc) {
    body = quotedText(q)
  }

  body = body.slice(0, MAX_TEXT)
  if (!body && !imgSrc) return m.reply(info)

  let iqc
  try {
    iqc = await loadMod()
  } catch {
    throw `Package *iqc-maker* belum terpasang. Jalankan: npm i iqc-maker`
  }

  if (typeof iqc.resolveTheme === 'function' && !iqc.resolveTheme(THEME)) {
    throw `iqc-maker yang terpasang (v${iqc.version || '?'}) belum punya tema *${THEME}*.\nUpdate dulu: *npm i iqc-maker@latest* lalu restart bot.`
  }

  await m.wait()
  try {
    await preloadOnce(iqc)
    const image = imgSrc ? await imgSrc.download() : null

    const opt = { text: body, theme: THEME, timeZone: TIMEZONE, scale: 2 }
    if (image && image.length) opt.image = image
    else if (reply) opt.reply = reply // reply tidak tampil kalau ada gambar

    const buffer = await iqc.render(opt)
    await conn.sendFile(m.chat, buffer, 'iqc.png', '', m)
  } catch (e) {
    console.error('[iqc]', (e && e.stack) || e)
    throw `IQC gagal: ${(e && e.message) || e}`
  }
}

handler.help = ['iqc <teks>', 'iqc <teks> | <nama> | <pesan reply>']
handler.tags = ['maker']
handler.command = /^(iqc)$/i
handler.register = true

export default handler
