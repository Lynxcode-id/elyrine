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

const LINK = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/gi
const HOUR = 3600e3, DAY = 24 * HOUR
const cfg = () => ({
    perHour: 3, perDay: 10, userPerDay: 2, maxLinksOwner: 5,
    gapMin: 60e3, gapMax: 150e3, infoGap: [1500, 3500],
    blockDays: 7, dupHours: 6, defaultDays: 3,
    ...(global.joingc || {})
})

const sleep = ms => new Promise(r => setTimeout(r, ms))
const rand = (a, b) => Math.round(a + ((Math.random() + Math.random()) / 2) * (b - a))   // sebaran segitiga, lebih "manusiawi" dari uniform
const fmt = ms => { const s = Math.ceil(ms / 1000); return s < 90 ? `${s} detik` : s < 5400 ? `${Math.round(s / 60)} menit` : `${(s / 3600).toFixed(1)} jam` }
const nightMul = () => { const h = +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date()); return h < 5 ? 2 : 1 }

const state = () => {
    const s = (global.db.data.joingc ||= { hist: [], blocked: {}, tried: {}, byUser: {}, pausedUntil: 0, fails: 0, lastAt: 0 })
    const now = Date.now()
    s.hist = s.hist.filter(t => now - t < DAY)
    for (const k in s.blocked) if (s.blocked[k] < now) delete s.blocked[k]
    for (const k in s.tried) if (now - s.tried[k] > DAY) delete s.tried[k]
    for (const k in s.byUser) { s.byUser[k] = s.byUser[k].filter(t => now - t < DAY); if (!s.byUser[k].length) delete s.byUser[k] }
    return s
}
const used = (s, win) => s.hist.filter(t => Date.now() - t < win).length

const queue = []
let running = false
let infoChain = Promise.resolve()

function cancelAll(why) {
    while (queue.length) { const j = queue.shift(); j.m.reply(`❌ Join dibatalkan: ${why}`).catch(() => { }) }
}

function guardedInfo(conn, code) {
    const run = async () => {
        const [a, b] = cfg().infoGap
        await sleep(rand(a, b))
        return conn.groupGetInviteInfo(code)
    }
    const p = infoChain.then(run, run)
    infoChain = p.catch(() => { })
    return p
}

function overQuota(s, extra = 0) {
    const c = cfg()
    const h = used(s, HOUR) + queue.length + extra, d = used(s, DAY) + queue.length + extra
    if (h >= c.perHour) { const first = s.hist.filter(t => Date.now() - t < HOUR).sort((a, b) => a - b)[0]; return first ? `kuota per jam penuh (${c.perHour}/jam). Coba lagi ±${fmt(first + HOUR - Date.now())} lagi.` : `antrean join sedang penuh (${c.perHour}/jam). Tunggu beberapa menit lalu coba lagi.` }
    if (d >= c.perDay) return `kuota harian penuh (${c.perDay}/hari). Coba lagi besok.`
    return null
}

async function runQueue() {
    if (running) return
    running = true
    try {
        while (queue.length) {
            const s = state(), c = cfg()
            if (s.pausedUntil > Date.now()) return cancelAll(`bot lagi istirahat ${fmt(s.pausedUntil - Date.now())} demi keamanan.`)
            if (used(s, HOUR) >= c.perHour || used(s, DAY) >= c.perDay) return cancelAll('kuota join penuh (anti-limit), coba lagi nanti.')
            const wait = Math.max(rand(2000, 6000), s.lastAt + rand(c.gapMin, c.gapMax) * nightMul() - Date.now())
            await sleep(wait)
            await doJoin(queue.shift())
        }
    } finally { running = false }
}

async function doJoin(job) {
    const { conn, m, code, id, subject, days } = job
    const s = state(), c = cfg()
    if (s.blocked[id]) return m.reply(`❌ ${subject}: grup diblokir sementara (pernah mengeluarkan bot).`).catch(() => { })
    s.hist.push(Date.now()); s.lastAt = Date.now(); s.tried[code] = Date.now()
    ;(s.byUser[job.sender] ||= []).push(Date.now())

    let res
    try {
        res = await conn.groupAcceptInvite(code)
    } catch (e) {
        const msg = String(e?.message || e?.data || e)
        if (/not-authorized|forbidden|403/i.test(msg)) {
            s.blocked[id] = Date.now() + c.blockDays * DAY
            return m.reply(`❌ *${subject}*\nBot pernah dikeluarkan dari grup ini, jadi tidak dicoba lagi selama ${c.blockDays} hari.`).catch(() => { })
        }
        if (/gone|not-found|invalid|expired|revoked|401|404/i.test(msg)) return m.reply(`❌ *${subject}*\nLink sudah tidak valid / direset admin.`).catch(() => { })
        if (/conflict|already/i.test(msg)) return m.reply(`ℹ️ Bot sudah ada di *${subject}*.`).catch(() => { })
        if (/resource-limit|full|limit-exceeded/i.test(msg)) return m.reply(`❌ *${subject}* sudah penuh.`).catch(() => { })
        if (/approval|request|pending/i.test(msg)) return approvalDone(job, id)
        if (/rate|429|too-many|overlimit|temporar|spam/i.test(msg)) {
            s.pausedUntil = Date.now() + rand(60, 90) * 60e3
            m.reply(`⚠️ WhatsApp menahan aktivitas join. Bot istirahat ${fmt(s.pausedUntil - Date.now())}.`).catch(() => { })
            return cancelAll('terkena batas WhatsApp, bot istirahat dulu.')
        }
        if (++s.fails >= 3) {
            s.pausedUntil = Date.now() + rand(30, 45) * 60e3
            s.fails = 0
            m.reply(`⚠️ Gagal beruntun, join dijeda ${fmt(s.pausedUntil - Date.now())}.`).catch(() => { })
            return cancelAll('gagal beruntun, bot istirahat dulu.')
        }
        console.error('[JOINGC]', msg)
        return m.reply(`❌ Gagal join *${subject}*: ${msg}`).catch(() => { })
    }

    s.fails = 0
    const jid = res || id
    setExpiry(jid, days)
    if (!res || job.approval) return approvalDone(job, jid)
    m.reply(`✅ Berhasil join *${subject}*${days ? ` selama ${days} hari` : ' (permanen)'}.`).catch(() => { })
}

function approvalDone(job, jid) {
    setExpiry(jid, job.days)
    job.m.reply(`⏳ *${job.subject}* memakai persetujuan admin.\nPermintaan bergabung sudah dikirim — minta admin untuk ACC nomor bot.`).catch(() => { })
}
function setExpiry(jid, days) {
    const chat = (global.db.data.chats[jid] ||= {})
    if (days > 0) chat.expired = Date.now() + days * DAY
}

let handler = async (m, { conn, text, isOwner, usedPrefix, command }) => {
    const cmd = command.toLowerCase()
    const c = cfg(), s = state()

    if (cmd === 'joinstatus') {
        if (!isOwner) throw 'Khusus owner.'
        const p = s.pausedUntil > Date.now() ? `ISTIRAHAT ${fmt(s.pausedUntil - Date.now())}` : 'normal'
        return m.reply(`*JOIN STATUS*\nKondisi: ${p}\nAntrean: ${queue.length}\nJoin 1 jam: ${used(s, HOUR)}/${c.perHour}\nJoin 24 jam: ${used(s, DAY)}/${c.perDay}\nTerakhir join: ${s.lastAt ? fmt(Date.now() - s.lastAt) + ' lalu' : '-'}\nGrup diblokir: ${Object.keys(s.blocked).length}`)
    }
    if (cmd === 'joinreset') {
        if (!isOwner) throw 'Khusus owner.'
        s.pausedUntil = 0; s.fails = 0; s.blocked = {}; s.tried = {}
        return m.reply('Jeda, blokir, dan riwayat link direset. Kuota jam/hari tetap berjalan demi keamanan.')
    }

    const quotedText = m.quoted ? (m.quoted.text || m.quoted.caption || '') : ''
    const all = `${text || ''}\n${quotedText}`
    const codes = [...new Set([...all.matchAll(LINK)].map(x => x[1]))]
    if (!codes.length) throw `Link tidak ditemukan.\n\nContoh: ${usedPrefix}${command} https://chat.whatsapp.com/xxxxxxxx${isOwner ? ' 30' : ''}`
    const limitLinks = isOwner ? c.maxLinksOwner : 1
    if (codes.length > limitLinks) throw `Maksimal ${limitLinks} link per perintah.`

    const user = global.db.data.users[m.sender] || {}
    const reqDays = parseInt(String(text || '').replace(LINK, '').match(/\b\d{1,3}\b/)?.[0])
    let days
    if (isOwner) days = Number.isFinite(reqDays) ? reqDays : 0
    else {
        const left = Math.floor(((user.premiumTime || 0) - Date.now()) / DAY)
        if (left < 1) throw 'Fitur ini khusus premium.'
        days = Math.min(Number.isFinite(reqDays) ? Math.max(1, reqDays) : c.defaultDays, left)
    }

    if (!isOwner) {
        if (queue.some(j => j.sender === m.sender)) throw 'Kamu masih punya join yang sedang diantre, tunggu selesai dulu.'
        if ((s.byUser[m.sender] || []).length >= c.userPerDay) throw `Batas join per hari tercapai (${c.userPerDay}x/24 jam).`
    }
    if (s.pausedUntil > Date.now()) throw `Bot lagi istirahat ${fmt(s.pausedUntil - Date.now())} biar akun tetap aman. Coba lagi nanti.`

    const out = []
    for (const code of codes) {
        const q = overQuota(s)
        if (q) { out.push(`❌ ${q}`); break }
        if (s.tried[code] && Date.now() - s.tried[code] < c.dupHours * HOUR) { out.push(`⏭️ Link ...${code.slice(-4)} baru saja diproses.`); continue }
        let info
        try { info = await guardedInfo(conn, code) }
        catch { out.push(`❌ Link ...${code.slice(-4)} tidak valid / sudah direset.`); continue }

        const id = info.id, subject = info.subject || id
        if (s.blocked[id]) { out.push(`⛔ ${subject}: grup diblokir sementara (pernah mengeluarkan bot).`); continue }
        if (conn.chats?.[id]?.metadata || queue.some(j => j.id === id)) { out.push(`ℹ️ ${subject}: sudah ada di grup / sudah diantre.`); continue }

        queue.push({ conn, m, code, id, subject, days, sender: m.sender, approval: !!info.joinApprovalMode })
        const eta = Math.max(0, queue.length - 1) * ((c.gapMin + c.gapMax) / 2) + Math.max(0, s.lastAt + c.gapMin - Date.now())
        out.push(`✅ ${subject} (${info.size || '?'} member) masuk antrean #${queue.length}, perkiraan ±${fmt(Math.max(eta, 5000))}.`)
    }
    await m.reply(out.join('\n') || 'Tidak ada link yang diproses.')
    runQueue().catch(e => console.error('[JOINGC] queue', e))
}

handler.help = ['joingc <link>', 'joinstatus', 'joinreset']
handler.tags = ['owner']
handler.command = /^(joingc|join|joinstatus|joinreset)$/i

export default handler
