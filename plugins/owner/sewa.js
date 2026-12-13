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

import {
  chatOf, inviteCode, looksLikeTarget, parseDuration, parsePrice, rupiah, rupiahShort,
  durLabel, remaining, fmtDate, fmtTime, statusOf, sewaEntries, resolveTarget,
  transactionCard, statusCard, isGroupJid
} from '../../lib/sewa.js'

const DAY = 24 * 60 * 60 * 1000
const OWNER_ONLY = new Set(['addsewa', 'listsewa', 'delsewa', 'listmasasewa', 'renewsewa'])

const parts = text => String(text || '').split('|').map(v => v.trim())

async function groupName(conn, jid, fallback) {
  const meta = await conn.groupMetadata(jid).catch(() => null)
  return meta?.subject || fallback || '-'
}

async function notifyTarget(conn, m, jid, card) {
  if (jid === m.chat) return
  await conn.sendMessage(jid, { text: card }).catch(() => { })
}

let handler = async (m, { conn, text, usedPrefix, command, isOwner }) => {
  const p = usedPrefix || '.'
  const cmd = String(command || '').toLowerCase()
  if (OWNER_ONLY.has(cmd) && !isOwner) return m.reply('Perintah ini khusus owner.')
  const seg = parts(text)

  if (cmd === 'addsewa') {
    let targetTok = ''
    if (looksLikeTarget(seg[0])) targetTok = seg.shift()
    const [durTok, priceTok, buyer = ''] = seg
    const days = parseDuration(durTok)
    if (!days) {
      return m.reply([
        '♡ *ADD SEWA*',
        `♡ ${p}addsewa link/idgrup | durasi | harga | pembeli`,
        `♡ Di dalam grup : ${p}addsewa durasi | harga | pembeli`,
        '',
        '♡ Durasi : 30d / 30 (hari), 2w (minggu), 1b (bulan = 30 hari), 1t (tahun)',
        '♡ Harga  : 15000 / 15k / 15.000 / 1,5jt',
        `♡ Contoh : ${p}addsewa 1b | 15k | Budi`
      ].join('\n'))
    }
    const price = priceTok === undefined || priceTok === '' ? 0 : parsePrice(priceTok)
    if (price === null) return m.reply('Harga tidak valid. Contoh: 15000, 15k, 15.000')

    const target = await resolveTarget(conn, m, targetTok)
    if (target.error) return m.reply(target.error)
    const jid = target.jid

    let meta = await conn.groupMetadata(jid).catch(() => null)
    if (!meta && target.code) {
      try {
        await conn.groupAcceptInvite(target.code)
        meta = await conn.groupMetadata(jid).catch(() => null)
      } catch (e) {
        const msg = String(e?.message || e)
        if (/not-authorized/i.test(msg)) return m.reply('Bot tidak bisa masuk: sebelumnya pernah dikeluarkan dari grup itu. Tunggu beberapa hari atau masukkan manual.')
        if (/gone|invalid/i.test(msg)) return m.reply('Link grup tidak valid / sudah direset admin.')
        if (/approval|request/i.test(msg)) return m.reply('Grup memakai persetujuan admin. ACC nomor bot dulu, lalu jalankan ulang perintah ini.')
        throw e
      }
    }
    if (!meta) return m.reply('Bot belum ada di grup itu. Pakai link undangan supaya bot bisa join otomatis.')

    const chat = chatOf(jid)
    if (chat.sewa && statusOf(chat.sewa) === 'AKTIF') {
      return m.reply(`Grup ini masih punya sewa aktif (sisa ${remaining(chat.sewa.expired - Date.now())}).\nPakai ${p}renewsewa untuk memperpanjang.`)
    }

    const now = Date.now()
    chat.sewa = {
      groupName: meta.subject || target.subject || '-',
      buyer,
      startAt: now,
      expired: now + days * DAY,
      lastAt: now,
      lastDays: days,
      lastPrice: price,
      totalPaid: price,
      history: [{ type: 'add', at: now, days, price }]
    }
    chat.expired = chat.sewa.expired

    const card = transactionCard({ sewa: chat.sewa, jid })
    await m.reply(card)
    await notifyTarget(conn, m, jid, card)
    return
  }

  if (cmd === 'renewsewa') {
    const [durTok, priceTok, targetTok = '', buyer = ''] = seg
    const days = parseDuration(durTok)
    if (!days) {
      return m.reply([
        '♡ *RENEW SEWA*',
        `♡ ${p}renewsewa durasi | harga | nomor/idgrup/link`,
        `♡ Di dalam grup : ${p}renewsewa durasi | harga`,
        `♡ Contoh : ${p}renewsewa 1b | 15k`,
        `♡ Nomor lihat di ${p}listsewa`
      ].join('\n'))
    }
    const price = priceTok === undefined || priceTok === '' ? 0 : parsePrice(priceTok)
    if (price === null) return m.reply('Harga tidak valid. Contoh: 15000, 15k, 15.000')

    const target = await resolveTarget(conn, m, targetTok)
    if (target.error) return m.reply(target.error)
    const jid = target.jid
    const chat = chatOf(jid)
    if (!chat.sewa) return m.reply(`Grup ini belum pernah disewa. Pakai ${p}addsewa dulu.`)

    const now = Date.now()
    const base = Math.max(now, chat.sewa.expired)
    chat.sewa.expired = base + days * DAY
    chat.sewa.lastAt = now
    chat.sewa.lastDays = days
    chat.sewa.lastPrice = price
    chat.sewa.totalPaid = (chat.sewa.totalPaid || 0) + price
    if (buyer) chat.sewa.buyer = buyer
    chat.sewa.groupName = await groupName(conn, jid, chat.sewa.groupName)
    if (!Array.isArray(chat.sewa.history)) chat.sewa.history = []
    chat.sewa.history.push({ type: 'renew', at: now, days, price })
    chat.expired = chat.sewa.expired

    const card = transactionCard({ sewa: chat.sewa, jid, renew: true })
    await m.reply(card)
    await notifyTarget(conn, m, jid, card)
    return
  }

  if (cmd === 'delsewa') {
    const [targetTok = '', opt = ''] = seg
    const target = await resolveTarget(conn, m, targetTok)
    if (target.error) return m.reply(target.error)
    const jid = target.jid
    const chat = chatOf(jid)
    if (!chat.sewa && !chat.expired) return m.reply('Grup ini tidak punya data sewa.')
    const name = chat.sewa?.groupName || jid
    delete chat.sewa
    chat.expired = 0
    const leave = /^(leave|keluar|out)$/i.test(opt)
    if (leave) {
      await conn.sendMessage(jid, { text: 'Masa sewa dihentikan. Bot keluar dari grup. Terima kasih 🖐' }).catch(() => { })
      await conn.groupLeave(jid).catch(() => { })
    }
    return m.reply(`♡ Sewa *${name}* dihapus.${leave ? '\n♡ Bot sudah keluar dari grup.' : `\n♡ Bot tetap di grup (tambah | leave untuk sekalian keluar).`}`)
  }

  if (cmd === 'listsewa') {
    const list = sewaEntries()
    if (!list.length) return m.reply(`♡ Belum ada grup yang menyewa bot.\n♡ Tambah: ${p}addsewa`)
    const rows = list.map(({ jid, sewa }, i) => [
      `${i + 1}. *${sewa.groupName || '-'}* ${statusOf(sewa) === 'AKTIF' ? '✓' : '✗'}`,
      `   ID : ${jid}`,
      `   Durasi : ${durLabel(sewa.lastDays)} • ${rupiah(sewa.lastPrice)}${rupiahShort(sewa.lastPrice)}`,
      `   Sisa : ${remaining(sewa.expired - Date.now())}`,
      `   Expired : ${fmtDate(sewa.expired)}, ${fmtTime(sewa.expired)}`,
      ...(sewa.buyer ? [`   Pembeli : ${sewa.buyer}`] : [])
    ].join('\n'))
    const total = list.reduce((a, { sewa }) => a + (sewa.totalPaid || 0), 0)
    const aktif = list.filter(({ sewa }) => statusOf(sewa) === 'AKTIF').length
    return m.reply([
      `୨ৎ 𝐋𝐈𝐒𝐓 𝐒𝐄𝐖𝐀 (${list.length})`,
      `♡ Aktif : ${aktif} • Expired : ${list.length - aktif}`,
      `♡ Total pendapatan : ${rupiah(total)}`,
      '',
      rows.join('\n\n'),
      '',
      `♡ ${p}renewsewa durasi | harga | nomor`,
      `♡ ${p}delsewa nomor`
    ].join('\n'))
  }

  if (cmd === 'listmasasewa') {
    const list = sewaEntries()
    if (!list.length) return m.reply('♡ Belum ada grup yang menyewa bot.')
    const rows = list.map(({ sewa }, i) => {
      const left = sewa.expired - Date.now()
      const icon = left <= 0 ? '✗' : left <= 3 * DAY ? '⚠' : '✓'
      return `${i + 1}. ${icon} ${sewa.groupName || '-'}\n   ⏳ ${remaining(left)}`
    })
    const warn = list.filter(({ sewa }) => { const l = sewa.expired - Date.now(); return l > 0 && l <= 3 * DAY }).length
    return m.reply([
      `୨ৎ 𝐌𝐀𝐒𝐀 𝐒𝐄𝐖𝐀 (${list.length})`,
      `♡ ✓ aktif • ⚠ ≤3 hari${warn ? ` (${warn} grup)` : ''} • ✗ habis`,
      '',
      rows.join('\n'),
      '',
      `♡ Detail grup: ${p}cekmasasewa nomor`
    ].join('\n'))
  }

  if (cmd === 'cekmasasewa') {
    const tok = seg[0] || ''
    if (tok && !isOwner) return m.reply(`Cek grup lain hanya untuk owner. Jalankan ${p}${cmd} di dalam grup.`)
    const target = await resolveTarget(conn, m, tok)
    if (target.error) return m.reply(target.error)
    const sewa = chatOf(target.jid).sewa
    if (!sewa) return m.reply(`♡ Grup ini belum terdaftar sewa bot.${isOwner ? `\n♡ Tambah: ${p}addsewa` : ''}`)
    return m.reply(statusCard({ sewa, jid: target.jid }))
  }
}

handler.help = ['addsewa', 'listsewa', 'delsewa', 'cekmasasewa', 'listmasasewa', 'renewsewa']
handler.tags = ['owner']
handler.command = /^(addsewa|listsewa|delsewa|cekmasasewa|listmasasewa|renewsewa)$/i

export default handler
