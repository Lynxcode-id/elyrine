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

import { generateWAMessageFromContent, proto } from 'elyrine-baileys'
import { statusOf, remaining } from '../../lib/sewa.js'

const PER_CARD = 3
const CARDS_PER_PAGE = 3
const PER_PAGE = PER_CARD * CARDS_PER_PAGE
const sleep = ms => new Promise(r => setTimeout(r, ms))
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

async function sendCard(conn, m, title, body, groups) {
  const Msg = proto.Message.InteractiveMessage
  const msg = generateWAMessageFromContent(m.chat, {
    viewOnceMessage: {
      message: {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage: Msg.create({
          header: Msg.Header.create({ title, hasMediaAttachment: false }),
          body: Msg.Body.create({ text: body }),
          footer: Msg.Footer.create({ text: global.namebot || '© ERINE-AI' }),
          nativeFlowMessage: Msg.NativeFlowMessage.create({
            buttons: groups.map(g => ({
              name: 'cta_copy',
              buttonParamsJson: JSON.stringify({
                display_text: `Salin ID • ${cut(g.name, 18)}`,
                id: `copy_${g.num}`,
                copy_code: g.id
              })
            }))
          })
        })
      }
    }
  }, { quoted: m })
  await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id })
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  await m.react('⏳').catch(() => { })

  let all
  try {
    all = await conn.groupFetchAllParticipating()
  } catch (e) {
    await m.react('❌').catch(() => { })
    return m.gagal(`Gagal mengambil daftar grup: ${e?.message || e}`)
  }

  const groups = Object.values(all || {})
    .map(g => ({ id: g.id, name: g.subject || 'Tanpa Nama', size: g.size || g.participants?.length || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
    .map((g, i) => ({ ...g, num: i + 1 }))

  if (!groups.length) return m.reply('♡ Bot belum masuk grup mana pun.')

  const pages = Math.ceil(groups.length / PER_PAGE)
  const page = Math.min(Math.max(parseInt(String(text || '').trim()) || 1, 1), pages)
  const slice = groups.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  await m.reply([
    `୨ৎ 𝐆𝐑𝐎𝐔𝐏 𝐋𝐈𝐒𝐓`,
    `♡ Total grup : ${groups.length}`,
    `♡ Halaman : ${page}/${pages}`,
    pages > 1 ? `♡ Halaman lain : ${usedPrefix}${command} <nomor halaman>` : '',
    '',
    '♡ Tekan tombol di tiap kartu untuk menyalin ID grup.'
  ].filter(l => l !== '').join('\n'))

  for (let i = 0; i < slice.length; i += PER_CARD) {
    const chunk = slice.slice(i, i + PER_CARD)
    const body = chunk.map(g => {
      const sewa = global.db.data.chats[g.id]?.sewa
      const sewaLine = sewa ? `\n   Sewa : ${statusOf(sewa) === 'AKTIF' ? remaining(sewa.expired - Date.now()) : 'EXPIRED'}` : ''
      return `*${g.num}. ${g.name}*\n   ID : \`${g.id}\`\n   Anggota : ${g.size}${sewaLine}`
    }).join('\n\n')
    try {
      await sendCard(conn, m, `GRUP ${chunk[0].num}-${chunk[chunk.length - 1].num}`, body, chunk)
    } catch (e) {
      console.error('[LISTGC] kartu gagal, kirim teks:', e?.message || e)
      await m.reply(body)
    }
    await sleep(800)
  }
  await m.react('✅').catch(() => { })
}

handler.help = ['listgc']
handler.tags = ['owner']
handler.command = /^(listgc|cekgc|daftargc)$/i
handler.owner = true

export default handler
