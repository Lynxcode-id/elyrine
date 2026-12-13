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

const RATE = /rate-?overlimit|\b429\b|too.?many.?requests/i
const sleep = ms => new Promise(r => setTimeout(r, ms))

export const isRateLimit = e => RATE.test(String(e?.message || e?.data || e || ''))

export function createSendGuard({ maxRetry = 5, minStep = 250, maxStep = 4000 } = {}) {
    const st = { interval: 0, nextAt: 0, sent: 0, retried: 0, rateHits: 0, coalesced: 0, failed: 0, maxInterval: 0 }
    const tails = new Map()    // jid -> promise terakhir (urutan per chat)
    const edits = new Map()    // `${jid}|${id}` -> { running, pending }

    const onRate = () => {
        st.rateHits++
        st.interval = Math.min(maxStep, st.interval ? st.interval * 2 : minStep)
        st.maxInterval = Math.max(st.maxInterval, st.interval)
    }
    const onOk = () => { st.interval = st.interval < 15 ? 0 : st.interval * 0.9 }

    async function pace() {
        if (!st.interval && st.nextAt <= Date.now()) return
        const now = Date.now()
        const start = Math.max(now, st.nextAt)
        st.nextAt = start + st.interval
        if (start > now) await sleep(start - now)
    }

    async function attempt(fn) {
        for (let n = 0; ; n++) {
            await pace()
            try {
                const res = await fn()
                st.sent++; onOk()
                return res
            } catch (e) {
                if (!isRateLimit(e) || n >= maxRetry) { st.failed++; throw e }
                onRate(); st.retried++
                await sleep(Math.max(st.interval, 400 * 2 ** n) * (0.8 + Math.random() * 0.4))
            }
        }
    }

    function ordered(jid, task) {
        const prev = tails.get(jid) || Promise.resolve()
        const p = prev.then(task, task)
        const tail = p.catch(() => { })
        tails.set(jid, tail)
        tail.then(() => { if (tails.get(jid) === tail) tails.delete(jid) })
        return p
    }

    function editSend(jid, key, content, run) {
        const k = `${jid}|${key}`
        let e = edits.get(k)
        if (!e) { e = { running: false, pending: null }; edits.set(k, e) }
        if (e.running) {
            return new Promise((resolve, reject) => {
                if (e.pending) { st.coalesced += e.pending.waiters.length; e.pending.waiters.push({ resolve, reject }); e.pending.content = content }
                else e.pending = { content, waiters: [{ resolve, reject }] }
            })
        }
        e.running = true
        const loop = async (c, waiters) => {
            let res, err
            try { res = await ordered(jid, () => attempt(() => run(c))) } catch (x) { err = x }
            for (const w of waiters) err ? w.reject(err) : w.resolve(res)
            if (e.pending) { const p = e.pending; e.pending = null; return loop(p.content, p.waiters) }
            e.running = false; edits.delete(k)
        }
        return new Promise((resolve, reject) => loop(content, [{ resolve, reject }]))
    }

    return {
        stats: st,
        reset() { st.sent = st.retried = st.rateHits = st.coalesced = st.failed = st.maxInterval = 0 },
        send(jid, content, run, { raw = false } = {}) {
            if (raw) return run(content)
            const editKey = content?.edit?.id
            if (editKey) return editSend(jid, editKey, content, run)
            return ordered(jid, () => attempt(() => run(content)))
        }
    }
}
