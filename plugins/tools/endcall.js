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

import { listActive, forceEnd } from '../../lib/callplay.js'

const fmt = ms => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

let handler = async (m, { conn, text, usedPrefix, isOwner }) => {
  const p = usedPrefix || '.'
  const arg = (text || '').trim().toLowerCase()
  const running = listActive()
  const mine = running.filter(e => e.owner === m.sender)

  if (arg === 'list' || arg === 'status') {
    const pool = isOwner ? running : mine
    if (!pool.length) return m.reply('Tidak ada panggilan aktif.')
    return m.reply([
      '📞 *Panggilan aktif*',
      '',
      ...pool.map((e, i) => `${i + 1}. ${e.target} · ${e.title}\n   berjalan ${fmt(Date.now() - e.startedAt)}`),
      '',
      `Matikan: ${p}callstop${isOwner ? ' all' : ''}`
    ].join('\n'))
  }

  let targets
  if (arg === 'all' || /^\d{8,16}$/.test(arg)) {
    if (!isOwner) throw 'Opsi ini hanya untuk owner. Ketik .callstop untuk mematikan panggilan kamu sendiri.'
    targets = arg === 'all' ? running : running.filter(e => e.target === arg)
  } else {
    targets = mine
  }

  if (!targets.length) return m.reply('Tidak ada panggilan aktif yang bisa dimatikan.')

  targets.forEach(e => forceEnd(e, 'dimatikan lewat .callstop'))
  await m.react('📴').catch(() => {})
  return m.reply(`📴 Mematikan ${targets.length} panggilan...`)
}

handler.help = ['callstop', 'callstop list']
handler.tags = ['tools']
handler.command = /^(callstop|stopcall|endcall)$/i
handler.register = true

export default handler
