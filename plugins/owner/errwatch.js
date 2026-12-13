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

import { cfg, saveCfg, scanAll, targets, markOwnerGroup, markCommand } from '../../lib/errwatch.js'

const handler = async (m, { conn, args, usedPrefix, command }) => {
  if (/^(cekerror|cekplugin)$/i.test(command)) {
    await m.wait()
    const r = await scanAll()
    const lines = [
      '*CEK ERROR PLUGIN / LIB / SCRAPE*',
      '',
      `File dicek : ${r.total}`,
      `Syntax error : ${r.syntax.length}`,
      `Plugin tidak termuat : ${r.notLoaded.length}`
    ]
    if (r.syntax.length) lines.push('', '*Syntax error*', ...r.syntax.slice(0, 15).map(x => `• ${x.file}${x.line ? ':' + x.line : ''}\n  ${String(x.msg).slice(0, 140)}`))
    if (r.notLoaded.length) lines.push('', '*Gagal dimuat (cek .getlog error)*', ...r.notLoaded.slice(0, 20).map(x => `• plugins/${x}`))
    if (!r.syntax.length && !r.notLoaded.length) lines.push('', '✅ Semua aman.')
    return m.reply(lines.join('\n'))
  }

  const c = cfg()
  const sub = (args[0] || 'status').toLowerCase()
  if (sub === 'on' || sub === 'off') {
    c.enabled = sub === 'on'
    await saveCfg()
    return m.reply(`Notif error: *${c.enabled ? 'ON' : 'OFF'}*`)
  }
  if (sub === 'here') {
    if (!m.isGroup) throw 'Pakai perintah ini di dalam grup tujuan notif.'
    c.groupId = m.chat
    await saveCfg()
    return m.reply('✅ Notif error dikunci ke grup ini.')
  }
  if (sub === 'auto') {
    c.groupId = null
    await saveCfg()
    return m.reply('✅ Mode auto: notif ke grup terakhir yang kamu pakai, atau grup backupsc.')
  }
  const t = targets()
  return m.reply([
    '*ERRWATCH*',
    '',
    `Status : ${c.enabled ? 'ON' : 'OFF'}`,
    `Mode   : ${c.groupId ? 'dikunci' : 'auto'}`,
    `Tujuan : ${t.length ? t.join(', ') : 'belum ada (tambah grup backupsc / pakai .errwatch here)'}`,
    '',
    `${usedPrefix}errwatch on|off|here|auto`,
    `${usedPrefix}cekerror  → scan semua file`,
    `${usedPrefix}getlog    → ambil log`
  ].join('\n'))
}

handler.all = async function (m) {
  try {
    if (!m?.chat || m.isBaileys) return
    const owners = (global.owner || []).map(([n]) => String(n).replace(/\D/g, ''))
    const isOwner = m.fromMe || owners.includes(String(m.sender || '').replace(/\D/g, '').replace(/@.*/, ''))
    if (isOwner && String(m.chat).endsWith('@g.us')) markOwnerGroup(m.chat)
    if (typeof m.text === 'string' && /^[^\w\s]\w/.test(m.text)) markCommand(m.chat, m.text.slice(0, 100), m.sender)
  } catch { }
}

handler.help = ['errwatch', 'cekerror']
handler.tags = ['owner']
handler.command = /^(errwatch|cekerror|cekplugin)$/i
handler.owner = true

export default handler
