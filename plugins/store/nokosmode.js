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

const target = (m, text) => {
  const raw = String(text || '').trim().split(/\s+/)[0] || ''
  if (/@g\.us$/.test(raw)) return raw
  if (/^\d{10,}-?\d*$/.test(raw)) return `${raw}@g.us`
  return m.isGroup ? m.chat : ''
}

const chatOf = jid => {
  const chats = global.db.data.chats
  if (typeof chats[jid] !== 'object' || !chats[jid]) chats[jid] = {}
  return chats[jid]
}

let handler = async (m, { conn, text, command }) => {
  const cmd = String(command || '').toLowerCase()

  if (cmd === 'listgcnokos') {
    const ids = Object.entries(global.db.data.chats)
      .filter(([jid, c]) => jid.endsWith('@g.us') && c?.nokosOnly)
      .map(([jid]) => jid)
    if (!ids.length) return m.reply('Belum ada grup mode nokos.')
    const rows = []
    for (const [i, jid] of ids.entries()) {
      let name = jid
      try { name = (await conn.groupMetadata(jid))?.subject || jid } catch {}
      rows.push(`${i + 1}. ${name}\n   ${jid}`)
    }
    return m.reply(`*GRUP MODE NOKOS (${ids.length})*\n\n${rows.join('\n\n')}`)
  }

  const jid = target(m, text)
  if (!jid) return m.reply(`Jalankan di grup, atau pakai ID grup: .${cmd} 1203630xxxxxxxx@g.us`)

  if (cmd === 'setgcnokos') {
    const chat = chatOf(jid)
    if (chat.nokosOnly) return m.reply('Grup ini sudah mode nokos.')
    chat.nokosOnly = true
    return m.reply('Mode nokos aktif. Di grup ini hanya fitur ber-tags store yang bisa dipakai.')
  }

  const chat = chatOf(jid)
  if (!chat.nokosOnly) return m.reply('Grup ini bukan mode nokos.')
  delete chat.nokosOnly
  return m.reply('Mode nokos dimatikan. Semua fitur grup ini normal kembali.')
}

handler.help = ['setgcnokos', 'delgcnokos', 'listgcnokos']
handler.tags = ['store', 'owner']
handler.command = /^(setgcnokos|delgcnokos|listgcnokos)$/i
handler.owner = true
handler.nokosAllowed = true

export default handler
