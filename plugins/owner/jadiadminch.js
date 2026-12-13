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

import { detectChannel, parseChannelInput, upsertSaluran, labelSaluran, saveDb, findSaluran } from '../../lib/saluran.js'

const ACCEPT_FNS = ['newsletterAcceptAdminInvite', 'newsletterAdminInviteAccept', 'acceptNewsletterAdminInvite', 'newsletterAcceptAdmin', 'acceptAdminInvite']
const seen = new Map()          // key undangan -> waktu (dedupe)
const last = { raw: null, at: 0 }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const num = v => Number(v && typeof v === 'object' && 'toNumber' in v ? v.toNumber() : v) || 0

function getInvite(m) {
    const msg = m.message?.newsletterAdminInviteMessage
        || m.message?.viewOnceMessage?.message?.newsletterAdminInviteMessage
        || m.message?.ephemeralMessage?.message?.newsletterAdminInviteMessage
        || (m.mtype === 'newsletterAdminInviteMessage' ? m.msg : null)
    if (!msg) return null
    const jid = String(msg.newsletterJid || msg.jid || '')
    if (!/@newsletter$/.test(jid)) return null
    return { jid, name: msg.newsletterName || msg.name || '', exp: num(msg.inviteExpiration || msg.expiration), caption: msg.caption || '' }
}

const DEFAULT_MEX = { queryId: '9580828702035549', vars: jid => ({ newsletter_id: jid }) }

async function acceptViaMex(conn, jid, mex) {
    const node = await conn.query({
        tag: 'iq', attrs: { type: 'get', xmlns: 'w:mex', to: 's.whatsapp.net' },
        content: [{ tag: 'query', attrs: { query_id: String(mex.queryId) }, content: Buffer.from(JSON.stringify({ variables: mex.vars(jid) }), 'utf-8') }]
    })
    const result = Array.isArray(node?.content) ? node.content.find(c => c.tag === 'result') : null
    const txt = result?.content ? Buffer.from(result.content).toString('utf8') : ''
    const i = txt.indexOf('{')
    let json = null
    if (i >= 0) { try { json = JSON.parse(txt.slice(i)) } catch { } }
    if (json?.errors?.length) {
        const e = json.errors[0]
        throw new Error(`mex ${mex.queryId}: ${e?.message || e?.extensions?.error_code || 'ditolak server'}`)
    }
    return json
}

async function acceptInvite(conn, jid) {
    for (const fn of ACCEPT_FNS) {
        if (typeof conn[fn] === 'function') { await conn[fn](jid); return { via: fn } }
    }
    const mex = { ...DEFAULT_MEX, ...(global.adminchMex || {}) }
    if (typeof mex.vars !== 'function') mex.vars = DEFAULT_MEX.vars
    await acceptViaMex(conn, jid, mex)
    return { via: 'mex:' + mex.queryId }
}

async function verify(conn, jid, tries = 4) {
    let info
    for (let i = 0; i < tries; i++) {
        info = await detectChannel(conn, { jid }).catch(e => ({ status: 'unverified', error: e?.message }))
        if (info.status === 'ok') return info
        await sleep(2000 * (i + 1))
    }
    return info
}

async function process(conn, jid, name, reply) {
    let res
    try { res = await acceptInvite(conn, jid) }
    catch (e) { return reply(`❌ Gagal menerima undangan admin: ${e?.message || e}\n\nKalau pesannya soal query/ID tidak dikenal, ID mex mungkin sudah berubah di update WhatsApp — kirim log [JADIADMINCH] ke developer, atau terima manual di WhatsApp lalu ketik *.jadiadminch ${jid}*.`) }

    if (!res) {
        const info = await verify(conn, jid, 1)
        if (info?.status === 'ok') return done(info, reply)
        return reply([
            `⚠️ Undangan admin untuk *${name || jid}* terdeteksi, tapi engine bot belum punya fungsi *terima undangan admin*.`,
            '',
            'Terima manual sekali: buka WhatsApp nomor bot → tab Pembaruan/Saluran → notifikasi undangan admin → Terima.',
            `Lalu ketik *.jadiadminch ${jid}* supaya bot memverifikasi & mendaftarkan salurannya.`,
            '',
            'Cek fungsi engine yang ada: *.cekadminch*'
        ].join('\n'))
    }

    const info = await verify(conn, jid)
    if (info?.status === 'ok') return done(info, reply, res.via)
    return reply(`⚠️ Undangan dikirim ke server (${res.via}) tapi peran bot belum terbaca ADMIN${info?.role ? ' (peran: ' + info.role + ')' : ''}. Coba *.jadiadminch ${jid}* beberapa saat lagi.`)
}

async function done(info, reply, via = 'manual') {
    const existed = findSaluran(info.id)
    const { entry } = upsertSaluran({ id: info.id, name: info.name, owner: existed?.owner || false })
    await saveDb()
    return reply(`✅ Bot sekarang *${info.role}* di saluran *${labelSaluran(entry)}*\n🆔 \`${entry.id}\`\n📌 ${existed ? 'Data saluran diperbarui' : 'Ditambahkan ke daftar saluran bot'} (${via}).`)
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (/^cekadminch$/i.test(command)) {
        const fns = Object.keys(conn).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(conn) || {}))
            .filter(k => /newsletter|channel/i.test(k) && typeof conn[k] === 'function')
        const have = ACCEPT_FNS.filter(f => typeof conn[f] === 'function')
        return m.reply([
            '*CEK ADMIN SALURAN*',
            `Fungsi terima undangan: ${have.length ? have.join(', ') : 'TIDAK ADA'}`,
            `Jalur mex: query ${(global.adminchMex?.queryId) || DEFAULT_MEX.queryId}${global.adminchMex?.queryId ? ' (custom)' : ' (bawaan)'}`,
            `Undangan terakhir: ${last.raw ? Math.round((Date.now() - last.at) / 1000) + ' dtk lalu' : 'belum ada'}`,
            '',
            `Fungsi newsletter di engine (${fns.length}):`,
            [...new Set(fns)].sort().join(', ') || '-'
        ].join('\n'))
    }

    const target = parseChannelInput(text)
    if (!target?.jid) throw `Pakai: ${usedPrefix}${command} 120363xxxxxxxxxx@newsletter\n\nAtau cukup kirim undangan admin saluran ke bot — otomatis diterima.`
    await m.react('⏳').catch(() => { })
    await process(conn, target.jid, '', t => m.reply(t))
}

handler.before = async function (m, { conn, isOwner, isROwner }) {
    const inv = getInvite(m)
    if (!inv || m.fromMe) return false
    last.raw = JSON.stringify({ ...inv, from: m.sender }); last.at = Date.now()
    console.log('[JADIADMINCH] undangan', last.raw)

    if (!(isOwner || isROwner)) return false   // hanya undangan dari owner yang diterima
    if (inv.exp && inv.exp * 1000 < Date.now()) return m.reply(`⌛ Undangan admin *${inv.name || inv.jid}* sudah kedaluwarsa. Kirim ulang undangannya.`).then(() => true)
    const key = inv.jid + ':' + inv.exp
    if (seen.has(key)) return true
    seen.set(key, Date.now())
    for (const [k, t] of seen) if (Date.now() - t > 6 * 3600e3) seen.delete(k)

    await m.reply(`📩 Undangan admin saluran *${inv.name || inv.jid}* diterima, memproses...`).catch(() => { })
    await sleep(1500 + Math.random() * 2500)   // jeda singkat ala manusia
    await process(conn, inv.jid, inv.name, t => m.reply(t)).catch(e => m.reply('❌ ' + (e?.message || e)))
    return true
}

handler.help = ['jadiadminch <id saluran>', 'cekadminch']
handler.tags = ['owner']
handler.command = /^(jadiadminch|cekadminch)$/i
handler.owner = true

global.erineEvents ||= {}
global.erineEvents.newsletterRole = async (sock, u) => {
    for (const ev of [].concat(u || [])) {
        const jid = ev?.id || ev?.newsletter_id
        const role = String(ev?.new_role || ev?.role || '').toUpperCase()
        const who = String(ev?.user || ev?.participant || '')
        const myNum = String(sock.user?.id || sock.user?.jid || '').split(/[:@]/)[0]
        if (!jid || !/ADMIN|OWNER/.test(role)) continue
        if (who && myNum && !who.includes(myNum) && !String(ev?.userPn || '').includes(myNum)) {
            const lidNum = String(sock.user?.lid || '').split(/[:@]/)[0]
            if (!lidNum || !who.includes(lidNum)) continue
        }
        const info = await verify(sock, jid, 2).catch(() => null)
        if (info?.status !== 'ok') continue
        const existed = findSaluran(info.id)
        if (existed) continue
        const { entry } = upsertSaluran({ id: info.id, name: info.name, owner: false })
        await saveDb()
        for (const o of global.owner || []) {
            const num = String(Array.isArray(o) ? o[0] : o).replace(/\D/g, '')
            if (num) await sock.sendMessage(num + '@s.whatsapp.net', { text: `✅ Bot jadi *${info.role}* di saluran *${labelSaluran(entry)}* dan otomatis didaftarkan.` }).catch(() => { })
        }
    }
}

export default handler
