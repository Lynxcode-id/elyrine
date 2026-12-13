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

const MB = 1024 * 1024

export function startHousekeeper({ everyMs = 120_000 } = {}) {
    if (global.__housekeeper) return
    let lastHeap = process.memoryUsage().heapUsed
    let lastGc = 0

    const sweep = () => {
        const now = Date.now()
        try {
            for (const [k, v] of global.__gmCache || []) if (now - v.at > 15 * 60e3) global.__gmCache.delete(k)
            for (const [k, v] of global.__retryCache || []) if (v.e < now) global.__retryCache.delete(k)

            for (const [k, v] of global.mediaCache || []) if (now - (v.t || 0) > 30 * 60e3) global.mediaCache.delete(k)

            const chats = global.conn?.chats || {}
            for (const c of Object.values(chats)) {
                const msgs = c?.messages
                if (!msgs) continue
                const ids = Object.keys(msgs)
                if (!ids.length) continue
                const lastTs = Number(msgs[ids[ids.length - 1]]?.messageTimestamp?.low ?? msgs[ids[ids.length - 1]]?.messageTimestamp) * 1000 || 0
                const idle = now - lastTs
                if (idle > 3 * 3600e3) { for (const id of ids) global.__msgIndex?.delete(id); c.messages = {} }
                else if (idle > 15 * 60e3 && ids.length > 5) {
                    const drop = ids.slice(0, ids.length - 5)
                    for (const id of drop) { delete msgs[id]; global.__msgIndex?.delete(id) }
                }
            }
        } catch (e) { console.error('[HOUSEKEEPER]', e?.message || e) }

        const heap = process.memoryUsage().heapUsed
        if (global.gc && !global.__inflight && (heap - lastHeap > 40 * MB || heap > 150 * MB) && now - lastGc > 5 * 60e3) {
            try { global.gc() } catch { }
            lastGc = now
            lastHeap = process.memoryUsage().heapUsed
        } else if (heap < lastHeap) lastHeap = heap
    }

    global.__housekeeper = setInterval(sweep, everyMs)
    global.__housekeeper.unref()
    global.housekeeperSweep = sweep
}
