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

const TZ = 'Asia/Makassar'
const DAY = 24 * 60 * 60 * 1000

export const STORE_NAME = () => global.sewaStoreName || 'lynx store'
export const BOT_LABEL = () => global.sewaBotLabel || 'Elyrine-AI • Elyrine-Baileys'

export const isGroupJid = s => /^\d{5,}(-\d+)?@g\.us$/.test(String(s || ''))
export const inviteCode = s => String(s || '').match(/chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i)?.[1] || null
export const looksLikeTarget = s => !!inviteCode(s) || isGroupJid(s) || /^\d{10,}(-\d+)?$/.test(String(s || '').trim())

export function chatOf(jid) {
  const chats = global.db.data.chats
  if (typeof chats[jid] !== 'object' || !chats[jid]) chats[jid] = {}
  return chats[jid]
}

export function parseDuration(input) {
  const m = String(input || '').trim().toLowerCase().match(/^(\d{1,4})\s*(d|hari|h|w|minggu|b|bln|bulan|t|th|tahun|y)?$/)
  if (!m) return null
  const n = parseInt(m[1])
  const u = m[2] || 'd'
  const days = /^(d|hari|h)$/.test(u) ? n : /^(w|minggu)$/.test(u) ? n * 7 : /^(b|bln|bulan)$/.test(u) ? n * 30 : n * 365
  return days > 0 && days <= 3650 ? days : null
}

export function parsePrice(input) {
  let s = String(input ?? '').trim().toLowerCase().replace(/rp\.?/g, '').replace(/\s/g, '')
  if (!s) return null
  let mult = 1
  if (/(jt|juta)$/.test(s)) { mult = 1_000_000; s = s.replace(/(jt|juta)$/, '') }
  else if (/k$/.test(s)) { mult = 1000; s = s.replace(/k$/, '') }
  s = mult > 1 ? s.replace(',', '.') : s.replace(/[.,]/g, '')
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * mult) : null
}

export const rupiah = n => 'Rp' + Math.round(n).toLocaleString('id-ID')
export const rupiahShort = n => (n >= 1000 && n % 1000 === 0 ? ` (${n / 1000}K)` : '')

export const fmtDate = ts => new Date(ts).toLocaleDateString('id-ID', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' })
export const fmtTime = ts => new Date(ts).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }) + ' WITA'

export function durLabel(days) {
  if (days >= 365 && days % 365 === 0) return `${days / 365} Tahun (${days} Hari)`
  if (days >= 30 && days % 30 === 0) return `${days / 30} Bulan (${days} Hari)`
  if (days >= 7 && days % 7 === 0) return `${days / 7} Minggu (${days} Hari)`
  return `${days} Hari`
}

export function remaining(ms) {
  if (ms <= 0) return 'Habis'
  const d = Math.floor(ms / DAY)
  const h = Math.floor((ms % DAY) / 3600000)
  const mi = Math.floor((ms % 3600000) / 60000)
  return `${d} hari ${h} jam ${mi} menit`
}

export const statusOf = s => (s && s.expired > Date.now() ? 'AKTIF' : 'EXPIRED')

export function sewaEntries() {
  return Object.entries(global.db.data.chats || {})
    .filter(([jid, c]) => isGroupJid(jid) && c?.sewa?.expired)
    .map(([jid, c]) => ({ jid, sewa: c.sewa }))
    .sort((a, b) => a.sewa.expired - b.sewa.expired)
}

export async function resolveTarget(conn, m, token) {
  const t = String(token || '').trim()
  if (!t) return m.isGroup ? { jid: m.chat } : { error: 'Jalankan di dalam grup, atau sertakan link / ID grup / nomor dari listsewa.' }
  const code = inviteCode(t)
  if (code) {
    try {
      const info = await conn.groupGetInviteInfo(code)
      return { jid: info.id, code, subject: info.subject }
    } catch {
      return { error: 'Link undangan tidak valid atau sudah direset admin.' }
    }
  }
  if (isGroupJid(t)) return { jid: t }
  if (/^\d{10,}(-\d+)?$/.test(t)) return { jid: `${t}@g.us` }
  if (/^\d{1,4}$/.test(t)) {
    const hit = sewaEntries()[parseInt(t) - 1]
    return hit ? { jid: hit.jid } : { error: `Nomor ${t} tidak ada di listsewa.` }
  }
  return { error: 'Target tidak dikenali. Pakai link grup, ID grup (xxx@g.us), atau nomor dari listsewa.' }
}

const bar = '│'
export function transactionCard({ sewa, jid, renew = false, buyer = '' }) {
  const lines = [
    `୨ৎ 𝐄𝐋𝐘𝐑𝐈𝐍𝐄 — 𝐑𝐄𝐍𝐓𝐀𝐋 𝐓𝐄𝐒𝐓𝐈𝐌𝐎𝐍𝐘`,
    renew
      ? `_Perpanjangan sewa berhasil diselesaikan! Terima kasih telah kembali mempercayakan layanan sewa bot kepada ${STORE_NAME()}._`
      : `_Satu transaksi berhasil diselesaikan! Terima kasih telah mempercayakan layanan sewa bot kepada ${STORE_NAME()}._`,
    '',
    `┌ ୨ৎ 𝐓𝐑𝐀𝐍𝐒𝐀𝐊𝐒𝐈 𝐈𝐍𝐅𝐎`,
    bar,
    `${bar} 𖹭 Layanan : ${renew ? 'Perpanjang Sewa Bot' : 'Sewa Bot'}`,
    `${bar} 𖹭 Bot : ${BOT_LABEL()}`,
    `${bar} 𖹭 Durasi : ${durLabel(sewa.lastDays)}`,
    `${bar} 𖹭 Total : ${rupiah(sewa.lastPrice)}${rupiahShort(sewa.lastPrice)}`,
    `${bar} 𖹭 Status : PAID ✓`,
    bar,
    `${bar} 𖹭 Pembelian : ${fmtDate(sewa.lastAt)}`,
    `${bar} 𖹭 Waktu Pembelian : ${fmtTime(sewa.lastAt)}`,
    `${bar} 𖹭 Expired : ${fmtDate(sewa.expired)}`,
    `${bar} 𖹭 Pukul : ${fmtTime(sewa.expired)}`,
    bar,
    `${bar} 𖹭 Grup : ${sewa.groupName || '-'}`,
    `${bar} 𖹭 ID Grup : ${jid}`,
    ...(buyer || sewa.buyer ? [`${bar} 𖹭 Pembeli : ${buyer || sewa.buyer}`] : []),
    ...(sewa.history?.length > 1 ? [`${bar} 𖹭 Total Perpanjang : ${sewa.history.length - 1}x`] : []),
    `└ ୨ৎ 𝐏𝐀𝐘𝐌𝐄𝐍𝐓 𝐕𝐄𝐑𝐈𝐅𝐈𝐄𝐃`,
    '',
    `Terima kasih atas kepercayaan dan dukungannya. Semoga layanan ${STORE_NAME()} memberikan pengalaman terbaik selama masa penyewaan.`,
    '',
    `> ୨ৎ 𝐄𝐋𝐘𝐑𝐈𝐍𝐄-𝐀𝐈 — Reliable Service, Seamless Experience.`
  ]
  return lines.join('\n')
}

export function statusCard({ sewa, jid }) {
  const left = sewa.expired - Date.now()
  return [
    `୨ৎ 𝐄𝐋𝐘𝐑𝐈𝐍𝐄 — 𝐌𝐀𝐒𝐀 𝐒𝐄𝐖𝐀`,
    '',
    `┌ ୨ৎ 𝐒𝐓𝐀𝐓𝐔𝐒 𝐒𝐄𝐖𝐀`,
    bar,
    `${bar} 𖹭 Grup : ${sewa.groupName || '-'}`,
    `${bar} 𖹭 ID Grup : ${jid}`,
    `${bar} 𖹭 Bot : ${BOT_LABEL()}`,
    `${bar} 𖹭 Status : ${left > 0 ? 'AKTIF ✓' : 'EXPIRED ✗'}`,
    `${bar} 𖹭 Sisa Waktu : ${remaining(left)}`,
    bar,
    `${bar} 𖹭 Mulai Sewa : ${fmtDate(sewa.startAt)}, ${fmtTime(sewa.startAt)}`,
    `${bar} 𖹭 Expired : ${fmtDate(sewa.expired)}`,
    `${bar} 𖹭 Pukul : ${fmtTime(sewa.expired)}`,
    bar,
    `${bar} 𖹭 Sewa Terakhir : ${durLabel(sewa.lastDays)} • ${rupiah(sewa.lastPrice)}`,
    `${bar} 𖹭 Total Dibayar : ${rupiah(sewa.totalPaid || 0)}`,
    `${bar} 𖹭 Perpanjang : ${Math.max(0, (sewa.history?.length || 1) - 1)}x`,
    ...(sewa.buyer ? [`${bar} 𖹭 Pembeli : ${sewa.buyer}`] : []),
    `└ ୨ৎ ${left > 0 ? '𝐒𝐄𝐖𝐀 𝐀𝐊𝐓𝐈𝐅' : '𝐒𝐄𝐖𝐀 𝐁𝐄𝐑𝐀𝐊𝐇𝐈𝐑'}`,
    '',
    `> ୨ৎ 𝐄𝐋𝐘𝐑𝐈𝐍𝐄-𝐀𝐈 — Reliable Service, Seamless Experience.`
  ].join('\n')
}
