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

let handler = async (m, { conn, text, usedPrefix, command }) => {
  const chat = global.db.data.chats[m.chat] || (global.db.data.chats[m.chat] = {})
  const cmd = command.toLowerCase()
  const status = chat.welcome ? 'ON' : 'OFF'
  const kind = cmd.replace(/^(set|del|cek)/, '')

  if (/^cek/.test(cmd)) {
    if (!chat.sBye) return m.reply(`Teks left/out belum diset (pakai teks default).\nWelcome/left: *${status}*\n\nSet: ${usedPrefix}setleft <teks>`)
    await m.reply(`Welcome/left: *${status}*\n\nTeks left/out:`)
    return conn.sendMessage(m.chat, { text: chat.sBye }, { quoted: m })
  }

  if (/^del/.test(cmd)) {
    if (!chat.sBye) throw 'Teks left/out belum diset.'
    delete chat.sBye
    return m.reply('Teks left/out dihapus, kembali ke teks default.')
  }

  const body = (text || '').trim() || (m.quoted && (m.quoted.text || m.quoted.caption) || '').trim()
  if (!body) {
    return m.reply(`Status welcome/left: *${status}*\n\n${usedPrefix}${command} <teks>\n\nPlaceholder:\n@user = tag member yang keluar\n@namegc = nama grup\n@deskgc = deskripsi grup\n@member = jumlah member\n\nContoh:\n${usedPrefix}${command} yah @user cabut dari @namegc 😭\n\nHapus: ${usedPrefix}del${kind}\nCek: ${usedPrefix}cek${kind}`)
  }
  chat.sBye = body
  m.reply(`Teks left/out disimpan.${chat.welcome ? '' : `\n\nCatatan: fitur ini aktif bareng welcome. Nyalakan dengan ${usedPrefix}welcome on`}`)
}

handler.help = ['setleft <teks>', 'setout <teks>', 'delleft', 'cekleft']
handler.tags = ['group']
handler.command = /^(setleft|setout|setbye|delleft|delout|delbye|cekleft|cekout|cekbye)$/i
handler.group = true
handler.admin = true

export default handler
