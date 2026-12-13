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

import fs from 'node:fs'
import { getRing, formatEntry, clearLogs, logFile } from '../../lib/errwatch.js'

const MAX_CHARS = 3500

const handler = async (m, { conn, args, usedPrefix, command }) => {
  const sub = (args[0] || '').toLowerCase()
  const ring = getRing()
  const numArg = args.find(a => /^\d{1,4}$/.test(a))
  const n = Math.min(Number(numArg) || 40, 500)

  if (sub === 'clear') {
    clearLogs()
    return m.reply('✅ Log dibersihkan.')
  }

  if (sub === 'file') {
    const f = logFile()
    if (!fs.existsSync(f)) throw 'Belum ada log error.'
    return conn.sendMessage(m.chat, { document: fs.readFileSync(f), mimetype: 'text/plain', fileName: 'error.log' }, { quoted: m })
  }

  if (sub === 'all') {
    if (!ring.length) throw 'Log kosong.'
    return conn.sendMessage(m.chat, { document: Buffer.from(ring.map(formatEntry).join('\n')), mimetype: 'text/plain', fileName: 'bot-log.txt' }, { quoted: m })
  }

  let list = ring
  let label = 'SEMUA'
  if (sub === 'error' || sub === 'err') { list = ring.filter(e => e.level === 'error'); label = 'ERROR' }
  else if (sub === 'warn') { list = ring.filter(e => e.level === 'warn'); label = 'WARN' }
  else if (sub === 'find' || sub === 'plugin') {
    const kw = args.slice(1).filter(a => !/^\d{1,4}$/.test(a)).join(' ').toLowerCase()
    if (!kw) throw `Contoh: *${usedPrefix + command} find tiktok*`
    list = ring.filter(e => e.text.toLowerCase().includes(kw)); label = `CARI "${kw}"`
  } else if (sub && !numArg) {
    throw `Opsi: error | warn | all | file | find <kata> | clear | <jumlah>\nContoh: *${usedPrefix + command} error 20*`
  }

  if (!list.length) return m.reply(`Log ${label} kosong.`)
  const picked = list.slice(-n)
  let body = picked.map(formatEntry).join('\n')
  if (body.length > MAX_CHARS) {
    const cut = body.slice(-MAX_CHARS)
    body = '...' + cut.slice(cut.indexOf('\n') + 1)
  }
  await m.reply(`*LOG ${label}* (${Math.min(picked.length, list.length)}/${list.length})\n\n\`\`\`${body}\`\`\`\n\nFile lengkap: *${usedPrefix + command} all* atau *${usedPrefix + command} file*`)
}

handler.help = ['getlog [error|warn|all|file|find <kata>|clear]']
handler.tags = ['owner']
handler.command = /^(getlog|getlogs|ambillog|logs)$/i
handler.owner = true

export default handler
