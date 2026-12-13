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

const sleep = ms => new Promise(r => setTimeout(r, ms))
const digits = s => String(s || '').replace(/\D/g, '')

global.erineEvents ||= {}
global.erineEvents.joinRequest = async (sock, u) => {
    for (const ev of [].concat(u || [])) {
        if (ev?.action !== 'created' || !ev?.id) continue
        const chat = global.db?.data?.chats?.[ev.id]
        if (!chat?.joinNotif) continue
        const who = ev.participantPn || ev.participant || ''
        const num = digits(String(who).split('@')[0])
        await sock.sendMessage(ev.id, {
            text: `📥 *Permintaan bergabung baru*\n@${num}\n\nAdmin: *.reqacc ${num}* / *.reqtolak ${num}* / *.reqlist*`,
            mentions: who ? [who] : []
        }).catch(() => { })
    }
}

const list = async (conn, jid) => {
    if (typeof conn.groupRequestParticipantsList !== 'function') throw 'Engine bot belum punya groupRequestParticipantsList (update elyrine-baileys ke 1.3.0).'
    return (await conn.groupRequestParticipantsList(jid)) || []
}

let handler = async (m, { conn, text, args, command }) => {
    const chat = (global.db.data.chats[m.chat] ||= {})
    if (/^joinnotif$/i.test(command)) {
        const v = (args[0] || '').toLowerCase()
        if (!/^(on|off)$/.test(v)) return m.reply(`Notifikasi permintaan gabung: *${chat.joinNotif ? 'ON' : 'OFF'}*\nPakai: .joinnotif on / off`)
        chat.joinNotif = v === 'on'
        return m.reply(`✅ Notifikasi permintaan gabung *${v.toUpperCase()}*`)
    }

    const pending = await list(conn, m.chat)
    if (/^reqlist$/i.test(command)) {
        if (!pending.length) return m.reply('✅ Tidak ada permintaan bergabung.')
        const rows = pending.slice(0, 50).map((p, i) => `${i + 1}. @${digits(String(p.phone_number || p.jid || '').split('@')[0])}`)
        return conn.reply(m.chat, `*Permintaan bergabung (${pending.length})*\n\n${rows.join('\n')}\n\n.reqacc all / .reqtolak all / .reqacc <nomor>`, m,
            { contextInfo: { mentionedJid: pending.slice(0, 50).map(p => p.phone_number || p.jid).filter(Boolean) } })
    }

    const action = /^reqacc$/i.test(command) ? 'approve' : 'reject'
    const arg = (text || '').trim().toLowerCase()
    let targets
    if (arg === 'all' || arg === 'semua') targets = pending
    else {
        const n = digits(arg || (m.quoted?.sender || '').split('@')[0])
        if (!n) return m.reply(`Pakai: .${command} all | .${command} 628xxx | balas pesan`)
        targets = pending.filter(p => digits(String(p.phone_number || p.jid || '')).includes(n))
    }
    if (!targets.length) return m.reply('❌ Tidak ada permintaan yang cocok.')

    let ok = 0
    for (let i = 0; i < targets.length; i += 10) {
        const batch = targets.slice(i, i + 10).map(p => p.jid || p.phone_number).filter(Boolean)
        try { await conn.groupRequestParticipantsUpdate(m.chat, batch, action); ok += batch.length } catch (e) { console.error('[JOINREQ]', e?.message || e) }
        if (i + 10 < targets.length) await sleep(1200 + Math.random() * 800)
    }
    m.reply(`${action === 'approve' ? '✅ Disetujui' : '🚫 Ditolak'}: *${ok}/${targets.length}*`)
}

handler.help = ['reqlist', 'reqacc [all|nomor]', 'reqtolak [all|nomor]', 'joinnotif on|off']
handler.tags = ['group']
handler.command = /^(reqlist|reqacc|reqtolak|joinnotif)$/i
handler.group = handler.admin = handler.botAdmin = true

export default handler
