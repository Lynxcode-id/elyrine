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

const norm = jid => {
    if (!jid || typeof jid !== 'string') return null
    const [user, server] = jid.split('/')[0].split('@')
    const u = user.split(':')[0]
    if (!u || !server) return null
    return `${u}@${server.split(':')[0].toLowerCase().replace('c.us', 's.whatsapp.net')}`
}
const isLid = j => /@lid$/.test(j || '')
const isPn = j => /@s\.whatsapp\.net$/.test(j || '')

function candidates(conn, m, text) {
    const set = new Set()
    const add = jid => {
        const n = norm(jid)
        if (!n) return
        set.add(n)
        const idn = conn.identity
        if (!idn) return
        if (isLid(n)) { const pn = idn.lookupPn(n); if (pn) set.add(pn) }
        else if (isPn(n)) { const lid = idn.lookupLid(n); if (lid) set.add(lid) }
    }
    add(m.quoted?.sender)
    add(m.quoted?.participant)
    add(m.quoted?.vM?.key?.participant)
    add(m.quoted?.vM?.key?.participantAlt)
    for (const j of m.mentionedJid || []) add(j)
    const digits = String(text || '').replace(/[^0-9]/g, '')
    if (digits.length >= 5) {
        add(`${digits}@s.whatsapp.net`)
        add(`${digits}@lid`)
    }
    return set
}

const idsOf = p => [p?.id, p?.lid, p?.jid, p?.phoneNumber, p?.participant].map(norm).filter(Boolean)

function findParticipant(list, cands) {
    return (list || []).find(p => idsOf(p).some(id => cands.has(id)))
}

var handler = async (m, { conn, text, groupMetadata }) => {
    const cands = candidates(conn, m, text)
    if (!cands.size) throw 'Reply / tag / ketik nomor yang ingin di kick'

    let list = groupMetadata?.participants || []
    let target = findParticipant(list, cands)

    if (!target) {
        const fresh = await conn.groupMetadata(m.chat).catch(() => null)
        if (fresh?.participants) {
            list = fresh.participants
            conn.identity?.learnGroup?.(fresh)
            for (const c of [...cands]) {
                if (isLid(c)) { const pn = conn.identity?.lookupPn(c); if (pn) cands.add(pn) }
                else if (isPn(c)) { const lid = conn.identity?.lookupLid(c); if (lid) cands.add(lid) }
            }
            target = findParticipant(list, cands)
        }
    }

    if (!target) {
        for (const c of [...cands].filter(isLid)) {
            const pn = await conn.identity?.resolve?.(c).catch(() => null)
            if (pn) cands.add(norm(pn))
        }
        target = findParticipant(list, cands)
    }

    if (!target) throw 'Target tidak berada dalam Grup !'

    const targetIds = new Set(idsOf(target))
    const hit = ids => ids.map(norm).filter(Boolean).some(id => targetIds.has(id))
    if (hit([conn.user?.jid, conn.user?.id, conn.user?.lid])) throw 'Bot tidak bisa mengeluarkan dirinya sendiri.'
    if (hit([m.sender, m.senderLid])) throw 'Tidak bisa kick diri sendiri.'
    if (target.admin === 'superadmin') throw 'Tidak bisa kick pembuat grup.'

    const removeJid = target.id || target.lid || target.jid || target.phoneNumber
    const res = await conn.groupParticipantsUpdate(m.chat, [removeJid], 'remove')
    const status = String(res?.[0]?.status ?? '200')
    if (status !== '200') {
        const reason = ({ 403: 'bot tidak punya izin', 404: 'target tidak ada di grup', 406: 'target adalah pembuat grup' })[status] || `kode ${status}`
        throw `Gagal kick: ${reason}.`
    }

    const pn = [...targetIds].find(isPn) || conn.identity?.toPn?.(removeJid)
    const mention = pn && isPn(pn) ? pn : removeJid
    await conn.sendMessage(m.chat, {
        text: `Success, @${mention.split('@')[0]} dikeluarkan dari grup.`,
        mentions: [mention]
    }, { quoted: m })
}

handler.help = ['kick'].map(v => v + ' @user')
handler.tags = ['group']
handler.command = /^(kick)$/i

handler.owner = false
handler.group = true
handler.botAdmin = true
handler.admin = true

export default handler
