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

/**
 * ───「 FEATURE AUTHOR 」───
 * 👤 Developer : Lynx Decode
 * 📞 WhatsApp  : +62 882-5804-1396
 * 📢 Channel   : https://whatsapp.com/channel/0029VbAnuii6GcGCu73oep1i
 * ⚠️ Note      : Keep credit to respect the creator!
 * ─────────────────────────
 * 📝 Plugin: Find Command (Pencari Lokasi File Plugin) — UI ELYRINE (interactive native flow)
 */

import { generateWAMessageFromContent, proto } from 'elyrine-baileys'

const MAX_LIST = 15   // maksimal hasil yang ditulis di body
const MAX_BTN = 6     // maksimal tombol salin

const join = v => (Array.isArray(v) ? v.join(', ') : v) || '-'

function matches(cmd, keyword) {
    if (cmd instanceof RegExp) {
        const re = new RegExp(cmd.source, cmd.flags.replace(/[gy]/g, '')) // hindari bug lastIndex
        return re.test(keyword) || cmd.toString().toLowerCase().includes(keyword)
    }
    if (Array.isArray(cmd)) return cmd.some(c => String(c).toLowerCase().includes(keyword) || (c instanceof RegExp && c.test(keyword)))
    if (typeof cmd === 'string') return cmd.toLowerCase().includes(keyword)
    return false
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) {
        return m.reply(`⚠️ *Nama command-nya apa cuy?*\n\n📌 *Cara pakai:*\n${usedPrefix + command} <nama_cmd>\n\n*Contoh:*\n${usedPrefix + command} upcode`)
    }

    await m.react('⏳')

    const keyword = text.toLowerCase().trim()
    const found = []

    for (const [filename, plugin] of Object.entries(global.plugins || {})) {
        if (!plugin || plugin.disabled || !plugin.command) continue
        if (matches(plugin.command, keyword)) {
            found.push({ file: filename, help: join(plugin.help), tags: join(plugin.tags) })
        }
    }

    if (!found.length) {
        await m.react('❌')
        return m.reply(`❌ Plugin yang memuat command *${keyword}* tidak ditemukan di sistem.`)
    }

    const shown = found.slice(0, MAX_LIST)
    const body = [
        '*HASIL PENCARIAN COMMAND*',
        '',
        `Kata kunci : \`${keyword}\``,
        `Ditemukan : ${found.length} plugin`,
        '',
        ...shown.map((v, i) => `*${i + 1}. ${v.file}*\n   ◦ Tags : ${v.tags}\n   ◦ Help : ${v.help}`),
        found.length > shown.length ? `\n...dan ${found.length - shown.length} plugin lainnya.` : '',
        '',
        'Tekan tombol di bawah untuk menyalin path plugin.'
    ].filter(v => v !== '').join('\n')

    try {
        const Msg = proto.Message.InteractiveMessage

        const buttons = found.slice(0, MAX_BTN).map((v, i) => ({
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({
                display_text: `Salin ${i + 1}. ${v.file}`.slice(0, 40),
                id: `findcmd_copy_${i}`,
                copy_code: v.file
            })
        }))

        const msg = generateWAMessageFromContent(m.chat, {
            viewOnceMessage: {
                message: {
                    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                    interactiveMessage: Msg.create({
                        header: Msg.Header.create({ title: 'FIND COMMAND', hasMediaAttachment: false }),
                        body: Msg.Body.create({ text: body }),
                        footer: Msg.Footer.create({ text: global.namebot || '© ERINE-AI' }),
                        nativeFlowMessage: Msg.NativeFlowMessage.create({ buttons })
                    })
                }
            }
        }, { quoted: m })

        await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id })
        await m.react('✅')
    } catch (error) {
        console.error('[FINDCMD] native flow gagal:', error?.stack || error?.message || error)
        await conn.sendMessage(m.chat, { text: body }, { quoted: m })
        await m.react('✅')
    }
}

handler.help = ['findcmd <nama_cmd>']
handler.tags = ['owner']
handler.command = /^(findcmd|caricmd|searchcmd|whereis)$/i
handler.owner = true

export default handler
