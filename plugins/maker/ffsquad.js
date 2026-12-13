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

import { readFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const cmd = usedPrefix + command
  const info = `*FFSQUAD*\nKartu lobby squad Free Fire (4 nama sekaligus).\n\n*Format:*\n${cmd} nama1|nama2|nama3|nama4|lobby\n\n*Contoh:*\n${cmd} Lynx|Firman|Dinda|Farhan\n${cmd} Lynx|Firman|Dinda|Farhan|3\n\n• Lobby 1-7, opsional (kosong = random)\n• Nama kurang dari 4 → sisanya otomatis "Player N"\n• Maks 20 karakter per nama`

  const raw = String(text || '').trim()
  if (!raw) return m.reply(info)

  const parts = raw.split('|').map(v => v.trim())
  const names = parts.slice(0, 4)
  const lobby = parts.length > 4 && /^\d+$/.test(parts[4]) ? Number(parts[4]) : undefined

  let generateFFSquad
  try {
    ;({ generateFFSquad } = await import('ffsquad'))
  } catch (e) {
    throw `Package *ffsquad* belum terpasang. Jalankan dulu: \`npm install ffsquad\``
  }

  await m.react('⚡').catch(() => {})

  let file
  try {
    const res = await generateFFSquad({ names, lobby, outputDir: tmpdir() })
    file = res.result
    const buffer = await readFile(file)

    await conn.sendFile(m.chat, buffer, 'ffsquad.jpg', `👥 ${res.names.join(' | ')}\n🎮 Lobby ${res.lobby}`, m)
    await m.react('✅').catch(() => {})
  } catch (error) {
    console.error('[FFSQUAD]', (error && error.stack) || error)
    await m.react('❌').catch(() => {})
    throw `Gagal membuat kartu: ${(error && error.message) || error}`
  } finally {
    if (file) await unlink(file).catch(() => {})
  }
}

handler.help = ['ffsquad <nama1|nama2|nama3|nama4|lobby>']
handler.tags = ['maker']
handler.command = /^(ffsquad)$/i
handler.limit = true
handler.register = true

export default handler
