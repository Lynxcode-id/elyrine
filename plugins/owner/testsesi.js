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

const MAX_EDIT = 1000
const isCriticalErr = (msg = '') => /closed|disconnect|conflict|stream|not.?connected/i.test(String(msg))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const num = s => { const n = parseFloat(String(s ?? '').replace(/ms$/i, '')); return Number.isFinite(n) ? n : NaN }
const pct = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0

const guardText = () => {
    const g = global.__sendGuard?.stats
    if (!g) return '-'
    return `kirim ${g.sent} • retry ${g.retried} • kena limit ${g.rateHits} • digabung ${g.coalesced} • jeda ${Math.round(g.interval)}ms (puncak ${Math.round(g.maxInterval)}ms)`
}

let handler = async (m, { conn, args }) => {
    const sub = (args[0] || '').toLowerCase()

    if (sub === 'status') {
        return m.reply((global.erineTestSesiRunning ? '⏳ testsesi sedang berjalan.' : '✅ Tidak ada testsesi berjalan.') + `\n🛡️ Guard: ${guardText()}`)
    }
    if (sub === 'stop') {
        if (!global.erineTestSesiRunning) return m.reply('✅ Tidak ada testsesi yang berjalan.')
        global.erineTestSesiStop = true
        return m.reply('🛑 Oke, testsesi dihentikan setelah edit yang sedang jalan.')
    }
    if (global.erineTestSesiRunning) return m.reply('⚠️ Masih ada testsesi yang berjalan. Tunggu / `.testsesi stop`.')

    const totalEdit = args[0] ? Math.floor(num(args[0])) : 20
    const delayMs = args[1] !== undefined ? num(args[1]) : 300
    const raw = args.slice(2).some(a => /^raw$/i.test(a)) || /^raw$/i.test(args[1] || '')
    const dly = Number.isFinite(delayMs) ? Math.max(0, delayMs) : 300

    if (!Number.isFinite(totalEdit) || totalEdit < 1) return m.reply('⚠️ Contoh: *.testsesi 100 1ms*')
    if (totalEdit > MAX_EDIT) return m.reply(`⚠️ Maks ${MAX_EDIT}x per run.`)

    global.erineTestSesiRunning = true
    global.erineTestSesiStop = false
    const opt = raw ? { noGuard: true } : {}
    const guard = global.__sendGuard
    const base = guard ? { ...guard.stats } : null
    const t0All = Date.now()
    const lat = []
    let success = 0, failed = 0, done = 0
    const failLog = []
    let sent

    try {
        sent = await conn.sendMessage(m.chat, { text: `🧪 Mulai testsesi (0/${totalEdit})` }, opt)

        for (let i = 1; i <= totalEdit; i++) {
            if (global.erineTestSesiStop) { failLog.push(`-> dihentikan manual di #${i}`); break }
            const t0 = Date.now()
            done = i
            try {
                await conn.sendMessage(m.chat, {
                    text: `🧪 testsesi ${i}/${totalEdit}\n⏱️ ${Date.now() - t0All}ms sejak mulai`,
                    edit: sent.key
                }, opt)
                success++
                lat.push(Date.now() - t0)
            } catch (err) {
                failed++
                failLog.push(`#${i}: ${err?.message || err}`)
                if (isCriticalErr(err?.message)) { failLog.push(`-> stop: sesi drop di #${i}`); break }
            }
            if (dly > 0) await sleep(dly)
        }

        const total = Date.now() - t0All
        lat.sort((a, b) => a - b)
        const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0
        const gs = guard ? guard.stats : null
        const diff = gs ? `kena limit ${gs.rateHits - base.rateHits} • retry ${gs.retried - base.retried} • jeda puncak ${Math.round(gs.maxInterval)}ms` : '-'
        const list = failLog.length ? failLog.slice(0, 10).join('\n') : '(tidak ada kegagalan 🎉)'

        await conn.sendMessage(m.chat, {
            text:
                `*– 乂 Hasil Testsesi* ${raw ? '(RAW, tanpa guard)' : ''}\n\n` +
                `Sukses : *${success}/${done}*\nGagal  : *${failed}/${done}*\n` +
                `Durasi : *${total}ms*\n` +
                `Latensi: avg *${avg}ms* • p50 *${pct(lat, .5)}ms* • p95 *${pct(lat, .95)}ms* • max *${lat[lat.length - 1] || 0}ms*\n` +
                `Guard  : ${diff}\n\n*Log:*\n${list}`
        }, { quoted: m, ...opt.noGuard ? {} : {} })
    } catch (e) {
        try { await conn.sendMessage(m.chat, { text: `⚠️ Gagal jalanin testsesi.\n_${e?.message || e}_` }) } catch {}
    } finally {
        global.erineTestSesiRunning = false
        global.erineTestSesiStop = false
    }
}

handler.command = ['testsesi', 'sessiontest', 'edittest']
handler.help = ['testsesi <jumlah> <delay>ms', 'testsesi status', 'testsesi stop']
handler.tags = ['owner']
handler.owner = true

export default handler
