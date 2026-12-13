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

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const run = promisify(execFile)
const MAX_KEEP = 30

const WARNA = new Map([
  ['biru', '#34B7F1'], ['hijau', '#25D366'], ['kuning', '#FFD700'],
  ['jingga', '#FF8C00'], ['oranye', '#FF8C00'], ['merah', '#FF3B30'],
  ['ungu', '#9C27B0'], ['abu', '#9E9E9E'], ['hitam', '#000000'],
  ['putih', '#FFFFFF'], ['cyan', '#00BCD4'], ['pink', '#E91E63']
])

const chatOf = jid => {
  const chats = global.db.data.chats
  if (typeof chats[jid] !== 'object' || !chats[jid]) chats[jid] = {}
  return chats[jid]
}

const typeOf = content => content.image ? 'Gambar' : content.video ? 'Video' : 'Teks'
const clock = ts => new Date(ts).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', hour12: false, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

function remember(jid, sent, type, caption) {
  const chat = chatOf(jid)
  if (!Array.isArray(chat.swgcList)) chat.swgcList = []
  chat.swgcList.push({ key: sent.key, type, caption: String(caption || '').slice(0, 40), at: Date.now() })
  if (chat.swgcList.length > MAX_KEEP) chat.swgcList.splice(0, chat.swgcList.length - MAX_KEEP)
}

async function postStatus(conn, jid, content, options = {}) {
  const sent = await conn.sendMessage(jid, { ...content, groupStatus: true }, options)
  if (sent?.key) remember(jid, sent, typeOf(content), content.caption || content.text)
  return sent
}

async function audioToVideo(buffer, ext) {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const tin = path.join(tmpdir(), `swgc_${stamp}_in.${ext}`)
  const tout = path.join(tmpdir(), `swgc_${stamp}_out.mp4`)
  try {
    await fs.promises.writeFile(tin, buffer)
    await run('ffmpeg', [
      '-y', '-i', tin,
      '-filter_complex', '[0:a]showwaves=s=720x1280:mode=cline:colors=0x25D366:r=25[wv];color=c=black:s=720x1280:r=25[bg];[bg][wv]overlay=format=auto:shortest=1[v]',
      '-map', '[v]', '-map', '0:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-shortest', tout
    ], { timeout: 180000 })
    let seconds = 0
    try {
      const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', tout])
      seconds = Math.max(1, Math.ceil(parseFloat(stdout.trim()) || 0))
    } catch { }
    return { video: await fs.promises.readFile(tout), seconds }
  } finally {
    for (const f of [tin, tout]) fs.promises.unlink(f).catch(() => { })
  }
}

async function resolveTargetGroup(conn, url) {
  const code = url.trim().split('/').pop().split('?')[0]
  const info = await conn.groupGetInviteInfo(code)
  return info.id
}

const usage = (p, c) => [
  '♡ Reply gambar / video / audio, atau kirim teks berwarna.',
  `♡ ${p}${c} teks | warna`,
  `♡ ${p}${c} teks | warna | link grup (owner)`,
  `♡ Warna : ${[...new Set(WARNA.keys())].join(', ')}`,
  '',
  `♡ ${p}listswgc : daftar SWGC yang dikirim bot`,
  `♡ ${p}delswgc <nomor/all> : hapus SWGC`,
  `♡ ${p}antiswgc on/off : hapus SWGC member biasa`
].join('\n')

let handler = async (m, { conn, text, usedPrefix, command, isOwner }) => {
  const p = usedPrefix || '.'
  const cmd = String(command || '').toLowerCase()
  text = String(text || '')

  if (cmd === 'antiswgc') {
    const arg = text.trim().toLowerCase()
    const chat = chatOf(m.chat)
    if (arg === 'on') chat.antiswgc = true
    else if (arg === 'off') chat.antiswgc = false
    else return m.reply(`♡ Anti SWGC : ${chat.antiswgc ? 'ON' : 'OFF'}\n♡ Gunakan : ${p}${cmd} on/off`)
    return m.sukses(`♡ Anti SWGC ${chat.antiswgc ? 'diaktifkan. Bot menghapus SWGC dari member biasa.' : 'dimatikan.'}`)
  }

  if (cmd === 'listswgc') {
    const list = chatOf(m.chat).swgcList || []
    if (!list.length) return m.reply('♡ Belum ada SWGC yang dikirim bot di grup ini.')
    const rows = list.map((s, i) => `♡ ${i + 1}. ${s.type} · ${clock(s.at)}${s.caption ? ` · ${s.caption}` : ''}`)
    return m.sukses([`♡ SWGC grup ini (${list.length})`, ...rows, '', `♡ Hapus : ${p}delswgc <nomor/all>`].join('\n'))
  }

  if (cmd === 'delswgc' || cmd === 'swgcdel') {
    await m.react('⏳').catch(() => { })
    try {
      if (m.quoted) {
        const key = m.quoted.vM?.key || m.quoted.key
        await conn.sendMessage(m.chat, { delete: key })
        await m.react('✅').catch(() => { })
        return m.sukses('♡ SWGC yang di-reply berhasil dihapus.')
      }
      const arg = text.trim().toLowerCase()
      const chat = chatOf(m.chat)
      const list = chat.swgcList || []
      if (!arg) return m.reply(`♡ Reply SWGC yang mau dihapus,\n♡ atau ${p}${cmd} <nomor/all>\n♡ Cek nomor : ${p}listswgc`)
      if (!list.length) return m.reply('♡ Tidak ada SWGC tersimpan di grup ini.')

      let targets
      if (arg === 'all') targets = [...list]
      else {
        const t = list[parseInt(arg) - 1]
        if (!t) return m.reply(`♡ SWGC nomor ${arg} tidak ada. Cek ${p}listswgc`)
        targets = [t]
      }
      for (const t of targets) {
        await conn.sendMessage(m.chat, { delete: t.key })
        chat.swgcList = chat.swgcList.filter(x => x !== t)
        if (targets.length > 1) await new Promise(r => setTimeout(r, 1500))
      }
      await m.react('✅').catch(() => { })
      return m.sukses(`♡ Berhasil hapus ${targets.length} SWGC.`)
    } catch (e) {
      await m.react('❌').catch(() => { })
      const limited = /rate-overlimit/i.test(e?.message || '')
      return m.gagal(limited ? 'Kena limit WhatsApp, tunggu sebentar lalu coba lagi.' : `Gagal menghapus SWGC: ${e?.message || e}. Pastikan bot admin grup.`)
    }
  }

  const [textInput = '', warna = '', url = ''] = text.split('|').map(v => v.trim())
  let target = m.chat
  if (url) {
    if (!isOwner) return m.gagal('Kirim SWGC ke grup lain via link hanya untuk owner.')
    try { target = await resolveTargetGroup(conn, url) } catch {
      return m.gagal('Gagal mendapatkan info grup. Pastikan tautan undangan valid dan bot ada di grup itu.')
    }
  }

  const q = m.quoted || m
  const cap = q.caption || textInput
  const mime = q.mimetype || q.msg?.mimetype || ''

  await m.react('⏳').catch(() => { })
  try {
    if (/image/.test(mime)) {
      const buffer = await q.download().catch(() => null)
      if (!buffer) throw new Error('Gagal mengunduh gambar.')
      await postStatus(conn, target, { image: buffer, caption: cap })
      await m.react('✅').catch(() => { })
      return m.sukses('♡ Status gambar berhasil diunggah ke grup.')
    }

    if (/video/.test(mime)) {
      const buffer = await q.download().catch(() => null)
      if (!buffer) throw new Error('Gagal mengunduh video.')
      await postStatus(conn, target, { video: buffer, caption: cap })
      await m.react('✅').catch(() => { })
      return m.sukses('♡ Status video berhasil diunggah ke grup.')
    }

    if (/audio/.test(mime)) {
      await m.reply('♡ Mengonversi audio ke video waveform, tunggu sebentar...')
      const media = await q.download().catch(() => null)
      if (!media) throw new Error('Gagal mengunduh audio.')
      let ext = mime.split('/')[1]?.split(';')[0] || 'ogg'
      if (ext === 'mpeg') ext = 'mp3'
      if (ext === 'mp4') ext = 'm4a'
      ext = ext.replace(/[^a-z0-9]/gi, '') || 'ogg'
      const { video, seconds } = await audioToVideo(media, ext)
      await postStatus(conn, target, { video, caption: cap || '🎤 Voice Note', mimetype: 'video/mp4' })
      await m.react('✅').catch(() => { })
      return m.sukses(`♡ Status audio (waveform video) berhasil diunggah.\n♡ Durasi : ${seconds}s`)
    }

    if (warna) {
      if (!cap) throw new Error('Teks untuk status tidak boleh kosong.')
      let color = null
      for (const [nama, kode] of WARNA) if (warna.toLowerCase().includes(nama)) { color = kode; break }
      if (!color) throw new Error(`Warna "${warna}" tidak dikenal. Pilihan: ${[...new Set(WARNA.keys())].join(', ')}`)
      await postStatus(conn, target, { text: cap }, { backgroundColor: color })
      await m.react('✅').catch(() => { })
      return m.sukses('♡ Status teks berwarna berhasil diunggah ke grup.')
    }

    if (textInput && !m.quoted) {
      await postStatus(conn, target, { text: textInput })
      await m.react('✅').catch(() => { })
      return m.sukses('♡ Status teks berhasil diunggah ke grup.')
    }

    await m.react('❌').catch(() => { })
    return m.reply(usage(p, cmd))
  } catch (error) {
    console.error('[SWGC ERROR]', error)
    await m.react('❌').catch(() => { })
    return m.gagal(`Gagal mengunggah status: ${error?.message || error}`)
  }
}

handler.before = async function (m, { conn, isAdmin, isOwner, isBotAdmin }) {
  if (!m.isGroup || m.fromMe) return
  if (!global.db.data.chats[m.chat]?.antiswgc) return

  const types = ['groupStatusMessage', 'groupStatusMessageV2', 'groupStatusMentionMessage']
  const isSWGC = types.includes(m.mtype) ||
    types.some(t => m.message?.[t]) ||
    !!m.msg?.contextInfo?.isGroupStatus
  if (!isSWGC) return
  if (isAdmin || isOwner || !isBotAdmin) return

  try {
    await conn.sendMessage(m.chat, { delete: m.key })
    const tag = conn.identity?.tag?.(m.sender) || `@${String(m.sender).split('@')[0]}`
    await conn.sendMessage(m.chat, {
      text: `${tag} jangan SWGC sembarangan tanpa izin admin.`,
      mentions: [m.sender]
    })
  } catch (e) {
    console.error('[ANTI SWGC] gagal menghapus:', e?.message || e)
  }
}

handler.help = ['swgc', 'upswgc', 'listswgc', 'delswgc', 'antiswgc <on/off>']
handler.command = /^(swgc|upswgc|antiswgc|delswgc|swgcdel|listswgc)$/i
handler.tags = ['group']
handler.admin = true
handler.group = true
handler.register = true

export default handler
