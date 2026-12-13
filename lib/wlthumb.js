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

import { buildSquareLinkPreview } from './linkpreview.js'

export const KINDS = ['welcome', 'left']
const LP_URL = 'https://infapis.my.id'
const LP_TITLE = '୨ৎ ERINE-AI ~ 3ND PROJECT'
const cache = new Map()   // kind -> { url, lp }

export const normKind = s => {
    s = String(s || '').toLowerCase()
    return s === 'welcome' ? 'welcome' : ['left', 'out', 'bye'].includes(s) ? 'left' : null
}
const store = () => (global.db.data.wlthumb ||= {})
export const getThumbUrl = kind => store()[kind] || null
export function setThumbUrl(kind, url) { store()[kind] = url; cache.delete(kind) }
export function delThumbUrl(kind) { const had = !!store()[kind]; delete store()[kind]; cache.delete(kind); return had }

export async function getPreview(kind) {
    const url = getThumbUrl(kind)
    if (!url) return null
    const c = cache.get(kind)
    if (c && c.url === url) return c.lp
    const lp = await buildSquareLinkPreview({ url: LP_URL, title: LP_TITLE, description: '', image: url })
    cache.set(kind, { url, lp })
    return lp
}

export async function sendWithThumb(conn, jid, kind, text, mentions) {
    const lp = await getPreview(kind)
    if (!lp) return false
    await conn.sendMessage(jid, {
        text: `${LP_URL}${'⁣'.repeat(500)}\n\n${text}`,
        linkPreview: { ...lp, description: global.ucapan || global.namebot || '' },
        mentions
    })
    return true
}
