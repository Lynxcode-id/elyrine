/*
  ERINE-AI • ELYRINE
  WhatsApp Bot Multi-Device · Node.js ESM

  Developer   Arman Maulana (Lynx decode)
  Versi       2.0.7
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
  wallet, storeConfig, apiRequest, idr, enc, dec, makeKey,
  sendButtons, groupOnly, isStoreAdmin, notifyStoreLog, maskPhone, maskSensitiveText,
  assertPositiveAmount, statusIcon, formatTime
} from './_elyrastore.js'

const PAGESIZE = 7
const inFlightTransactions = new Set()
const pfx = p => p || '.'
const button = (p, label, route, icon = 'default') => ({ text: label, id: `${p}store ${route || 'home'}`, icon })
const num = value => Math.max(0, Math.trunc(Number(value) || 0))
const short = (value, max = 48) => String(value ?? '').replace(/[\r\n]+/g, ' ').slice(0, max)
const pickData = value => Array.isArray(value) ? value : (Array.isArray(value?.data) ? value.data : [])
const getId = value => String(value?.id || value?.order_id || value?.orderId || '')
const getStatus = value => String(value?.status || 'pending')
const getOtpProvider = item => String(item?.provider ?? item?.variant ?? '')

function replySafe(m, value) {
  return m.reply(maskSensitiveText(value))
}

function getUser(m) {
  return wallet.ensureUser(m.sender, m.pushName || '')
}

function checkOwner(isOwner, m) {
  groupOnly(m)
  if (!isStoreAdmin(m, isOwner)) throw new Error('Perintah ini khusus owner/admin Elyra Store.')
}

function requireId(value, label = 'ID') {
  const id = String(value || '').trim()
  if (!id || id.length > 180) throw new Error(`${label} tidak valid.`)
  return id
}

function parsePage(value) {
  const page = Math.trunc(Number(value) || 1)
  return Math.max(1, Math.min(1000, page))
}

function pageSlice(items, page, size = PAGESIZE) {
  const start = (page - 1) * size
  return items.slice(start, start + size)
}

async function panel(conn, m, p, title, body, buttons = []) {
  return sendButtons(conn, m, { title, body, buttons, footer: storeConfig().footer })
}

function safeUserName(m) {
  return short(m.pushName || m.sender?.split('@')[0] || 'Customer', 48)
}

function walletSummary(m) {
  const user = getUser(m)
  return `👤 Nama: *${safeUserName(m)}*\n💳 Saldo: *${idr(user.balance)}*\n🧾 Total order: *${num(user.total_orders)}*\n💸 Total transaksi: *${idr(user.total_spent)}*`
}

function createWalletRef(prefix = 'tx') {
  return `${prefix}:${makeKey()}`
}

function acquireTransactionLock(jid) {
  const key = String(jid || '')
  if (!key) throw new Error('Identitas pengguna tidak terbaca.')
  if (inFlightTransactions.has(key)) {
    throw new Error('Transaksi sebelumnya masih diproses. Tunggu statusnya selesai sebelum mengirim transaksi baru.')
  }
  inFlightTransactions.add(key)
  return () => inFlightTransactions.delete(key)
}

function sanitizeForDatabase(value) {
  if (Array.isArray(value)) return value.map(sanitizeForDatabase)
  if (!value || typeof value !== 'object') return value
  const output = {}
  for (const [key, item] of Object.entries(value)) {
    if (/password|passwd|secret|api.?key|token|otp|(^|_)code($|_)/i.test(key)) continue
    output[key] = sanitizeForDatabase(item)
  }
  return output
}

function debitWallet(m, amount, description, reference) {
  const result = wallet.adjustBalance(m.sender, -Math.trunc(amount), {
    type: 'purchase', description, reference, allowNegative: false
  })
  if (!result.ok) {
    if (result.duplicate) throw new Error('Transaksi ini sudah pernah diproses.')
    throw new Error(`Saldo lokal tidak cukup. Saldo kamu ${idr(result.balance)}, sedangkan biaya ${idr(amount)}.`)
  }
  return result.balance
}

function refundWallet(m, amount, description, reference) {
  if (!amount || amount <= 0) return wallet.getUser(m.sender)?.balance || 0
  const result = wallet.adjustBalance(m.sender, Math.trunc(amount), {
    type: 'refund', description, reference, allowNegative: true
  })
  return result.balance
}

function adjustActualCharge(m, estimated, actual, reference) {
  const difference = Math.trunc(actual) - Math.trunc(estimated)
  if (!difference) return wallet.getUser(m.sender)?.balance || 0
  const result = wallet.adjustBalance(m.sender, -difference, {
    type: difference > 0 ? 'price_adjustment' : 'price_refund',
    description: `Penyesuaian harga transaksi ${reference}`,
    reference: `adjust:${reference}`,
    allowNegative: true
  })
  return result.balance
}

async function performPaidRequest(m, {
  category, label, estimate, endpoint, method = 'POST', body,
  query, idempotency = true, dataId, number, status = 'success', rawResponse,
  allowDebtAdjustment = true
}) {
  const amount = Math.max(0, Math.trunc(Number(estimate) || 0))
  if (!amount) throw new Error('Harga produk tidak valid; transaksi dihentikan.')
  const releaseLock = acquireTransactionLock(m.sender)
  try {
    const requestKey = makeKey()
    const reference = `purchase:${requestKey}`
    debitWallet(m, amount, `${category}: ${label}`, reference)

    let result
    try {
      result = await apiRequest(method, endpoint, {
        body, query,
        idempotencyKey: idempotency ? requestKey : undefined
      })
    } catch (error) {
      refundWallet(m, amount, `Refund otomatis karena request gagal: ${label}`, `refund:${reference}`)
      throw error
    }

    const actual = Math.max(0, Math.trunc(Number(result?.price ?? result?.total ?? amount) || amount))
    let balance = wallet.getUser(m.sender)?.balance || 0
    if (actual !== amount) {
      if (!allowDebtAdjustment && actual > amount) {
        refundWallet(m, amount, `Refund karena harga berubah: ${label}`, `refund:${reference}`)
        throw new Error(`Harga provider berubah dari ${idr(amount)} menjadi ${idr(actual)}. Transaksi tidak dilanjutkan.`)
      }
      balance = adjustActualCharge(m, amount, actual, requestKey)
    }

    const id = String(dataId || getId(result) || `local_${requestKey}`)
    const finalStatus = String(result?.status || status || getStatus(result))
    const terminalRefund = ['failed', 'refunded', 'cancelled', 'canceled'].includes(finalStatus.toLowerCase())
    if (terminalRefund) {
      balance = refundWallet(m, actual, `Refund otomatis dari provider: ${label}`, `refund:${category}:${id}`)
    }

    const row = wallet.recordOrder({
      id, jid: m.sender, category, label,
      number: number || result?.number || result?.email || '',
      otp: result?.otp || result?.code || '',
      status: finalStatus,
      price: actual,
      raw: rawResponse || sanitizeForDatabase(result)
    })
    wallet.appendLog({
      jid: m.sender, event: terminalRefund ? 'purchase_refunded' : 'purchase', detail: `${category} · ${label}`,
      amount: actual, reference: id,
      raw: { status: row?.status || finalStatus, category }
    })
    return { result, id, price: actual, balance, row, requestKey, status: finalStatus }
  } finally {
    releaseLock()
  }
}

async function sendPurchaseLog(conn, m, info) {
  await notifyStoreLog(conn, {
    buyer: m.sender?.split('@')[0], buyerName: safeUserName(m),
    type: info.category, item: info.label, price: info.price,
    orderId: info.id, status: info.status || 'success'
  })
}

function actionButtons(p, pairs) {
  return pairs.map(([label, route, icon]) => button(p, label, route, icon))
}

async function showHome(conn, m, p) {
  groupOnly(m)
  getUser(m)
  const body = [
    'Layanan digital Elyra Store melalui API resmi website.',
    '',
    walletSummary(m),
    '',
    'Pilih kategori di bawah untuk membuka katalog dan transaksi.',
    'Semua pembelian memakai saldo wallet WhatsApp dan tersimpan didatabase.'
  ].join('\n')
  return panel(conn, m, p, '୨ৎ ELYRINE STORE', body, actionButtons(p, [
    ['Akun & Saldo', 'account', 'default'],
    ['Deposit QRIS', 'deposit', 'default'],
    ['OTP Nomor', 'otp', 'default'],
    ['Email & Gmail', 'mail', 'default'],
    ['Suntik Sosmed', 'smm', 'default'],
    ['Telegram / WhatsApp', 'ready', 'default'],
    ['Shopee Siap Pakai', 'shopee', 'default'],
    ['OTP via WhatsApp', 'otpwa', 'default'],
    ['Topup Game', 'game', 'default'],
    ['Panel Pterodactyl', 'panel', 'default']
  ]))
}

async function showAccount(conn, m, p) {
  groupOnly(m)
  const user = getUser(m)
  const otpCount = wallet.countSuccessfulOtp(m.sender)
  const body = [
    `👤 *${safeUserName(m)}*`,
    `🆔 ${maskPhone(m.sender.split('@')[0])}`,
    '',
    `💳 Saldo: *${idr(user.balance)}*`,
    `🧾 Total pembelian: *${user.total_orders}*`,
    `💸 Total pengeluaran: *${idr(user.total_spent)}*`,
    `📱 OTP sukses: *${otpCount}*`,
    `📅 Terdaftar: ${formatTime(user.created_at)}`,
    '',
    'Saldo ini merupakan wallet khusus akun WhatsApp kamu..'
  ].join('\n')
  return panel(conn, m, p, 'AKUN & WALLET', body, actionButtons(p, [
    ['Deposit QRIS', 'deposit', 'default'],
    ['Riwayat Transaksi', 'history', 'default'],
    ['Leaderboard', 'leaderboard', 'default'],
    ['Kembali', '', 'default']
  ]))
}

async function showMembership(conn, m, p, isOwner) {
  checkOwner(isOwner, m)
  const [account, membership] = await Promise.all([
    apiRequest('GET', '/api/v1/account'),
    apiRequest('GET', '/api/v1/account/membership')
  ])
  return panel(conn, m, p, 'API ACCOUNT · ADMIN', [
    `Nama API: *${account?.name || account?.username || '-' }*`,
    `Saldo provider: *${idr(account?.balance)}*`,
    `Rank provider: *${membership?.rank || membership?.name || '-'}*`,
    `Diskon: *${membership?.discount ?? '-'}*`,
    `Total OTP sukses: *${membership?.successfulOtp ?? '-'}*`,
    `Progres berikutnya: *${membership?.progress ?? membership?.next?.progress ?? '-'}*`,
    '',
    'Informasi ini milik API key yang dikonfigurasi di server, bukan akun WhatsApp pembeli.'
  ].join('\n'), actionButtons(p, [['Kembali', '', 'default']]))
}

async function showLeaderboard(conn, m, p, period = 'all') {
  groupOnly(m)
  const data = await apiRequest('GET', '/api/v1/leaderboard', { query: { period } })
  const rows = pickData(data)
  if (!rows.length) return replySafe(m, 'Leaderboard belum memiliki data.')
  const body = rows.slice(0, 20).map(item =>
    `${item.position || '-'} · *${short(item.name || 'Customer', 32)}*\n   OTP sukses: ${num(item.successfulOtp)} · Belanja: ${idr(item.spending)}`
  ).join('\n\n')
  return panel(conn, m, p, `LEADERBOARD · ${period.toUpperCase()}`, body,
    actionButtons(p, [['Bulan ini', 'leaderboard month', 'default'], ['Semua waktu', 'leaderboard all', 'default'], ['Kembali', '', 'default']]))
}

async function showDeposit(conn, m, p, amountText) {
  groupOnly(m)
  getUser(m)
  if (!amountText) {
    return panel(conn, m, p, 'DEPOSIT QRIS', [
      'Isi saldo wallet Elyra Store melalui QRIS.',
      '',
      'Kirim nominal dengan format:',
      `*${p}store deposit 10000*`,
      '',
      'Contoh nominal: Rp10.000. Status pembayaran diverifikasi melalui API Elyra Store; wallet lokal dikreditkan satu kali setelah status berhasil.'
    ].join('\n'), actionButtons(p, [['Rp10.000', 'depositcreate 10000', 'default'], ['Rp20.000', 'depositcreate 20000', 'default'], ['Riwayat Deposit', 'deposithistory', 'default'], ['Kembali', '', 'default']]))
  }
  const amount = assertPositiveAmount(amountText, 'Nominal deposit')
  const data = await apiRequest('POST', '/api/v1/deposit/create', {
    body: { nominal: String(amount) }, idempotencyKey: makeKey()
  })
  if (!data?.id) throw new Error('Provider tidak mengembalikan ID deposit.')
  wallet.recordDeposit({
    id: data.id, jid: m.sender, nominal: data.nominal ?? amount,
    total_bayar: data.total_bayar, total_diterima: data.total_diterima,
    status: data.status || 'pending', qr_link: data.qr_link, raw: data
  })
  wallet.appendLog({ jid: m.sender, event: 'deposit_created', detail: 'Deposit QRIS dibuat', amount, reference: data.id, raw: { status: data.status } })
  await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'Deposit QRIS', item: `Deposit ${data.id}`, price: data.nominal ?? amount, orderId: data.id, status: data.status || 'pending', detail: 'Menunggu pembayaran QRIS.' })
  const body = [
    `🧾 ID Deposit: *${data.id}*`,
    `Nominal: *${idr(data.nominal ?? amount)}*`,
    `Total bayar: *${idr(data.total_bayar)}*`,
    `Saldo diterima: *${idr(data.total_diterima ?? data.nominal ?? amount)}*`,
    `${statusIcon(data.status)} Status: *${data.status || 'pending'}*`,
    data.expires_at_ms ? `Kedaluwarsa: ${formatTime(data.expires_at_ms)}` : '',
    '',
    'Selesaikan pembayaran QRIS. Setelah itu tekan tombol *Cek Status* untuk verifikasi dan pengisian wallet.'
  ].filter(Boolean).join('\n')
  let qrSent = false
  if (data.qr_link) {
    try {
      await conn.sendMessage(m.chat, { image: { url: data.qr_link } }, { quoted: m })
      qrSent = true
    } catch (error) {
      console.error('[ELYRA STORE] kirim gambar QRIS via URL gagal:', error?.message || error)
      try {
        const res = await fetch(data.qr_link)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        await conn.sendMessage(m.chat, { image: Buffer.from(await res.arrayBuffer()) }, { quoted: m })
        qrSent = true
      } catch (err) {
        console.error('[ELYRA STORE] kirim gambar QRIS via buffer gagal:', err?.message || err)
      }
    }
  }
  const intro = qrSent
    ? 'Silakan scan QRIS di atas untuk menyelesaikan pembayaran dan top up saldo wallet kamu.'
    : 'QRIS gagal dikirim sebagai gambar. Buka link QRIS di bawah untuk menyelesaikan pembayaran.'
  const note = 'Setelah membayar, tekan tombol *Cek Status* untuk verifikasi dan pengisian saldo.'
  const full = [intro, '', body.replace(/\n\nSelesaikan pembayaran QRIS\..*$/s, ''), '', note].join('\n') + (!qrSent && data.qr_link ? `\n\nQRIS: ${data.qr_link}` : '')
  return panel(conn, m, p, 'QRIS DEPOSIT DIBUAT', full, actionButtons(p, [
    ['Cek Status', `depositstatus ${enc(data.id)}`, 'default'],
    ['Batalkan', `depositcancel ${enc(data.id)}`, 'default'],
    ['Riwayat Deposit', 'deposithistory', 'default'],
    ['Kembali', '', 'default']
  ]))
}

async function updateDepositStatus(m, id) {
  const local = wallet.getDeposit(id)
  if (!local || local.jid !== m.sender) throw new Error('Deposit tidak ditemukan atau bukan milik kamu.')
  const data = await apiRequest('GET', '/api/v1/deposit/status', { query: { id } })
  wallet.updateDeposit(id, {
    nominal: data.nominal, total_bayar: data.total_bayar,
    total_diterima: data.total_diterima, status: data.status,
    qr_link: data.qr_link, raw: data
  })
  const normalized = String(data.status || '').toLowerCase()
  if (['berhasil', 'success', 'paid'].includes(normalized)) {
    const credited = wallet.creditDepositOnce(id, { total_diterima: data.total_diterima ?? data.nominal, status: data.status, raw: data })
    if (credited.credited) {
      wallet.appendLog({ jid: local.jid, event: 'deposit_success', detail: 'Deposit QRIS terverifikasi', amount: credited.amount, reference: id })
      return { data, credited }
    }
    return { data, credited }
  }
  return { data, credited: { credited: false } }
}

async function depositStatus(conn, m, p, id) {
  groupOnly(m)
  id = requireId(dec(id), 'ID deposit')
  const { data, credited } = await updateDepositStatus(m, id)
  if (credited.credited) {
    await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'Deposit QRIS', item: `Deposit ${id}`, price: credited.amount, orderId: id, status: 'berhasil' })
  }
  let message = `${statusIcon(data.status)} Status: *${data.status}*\nID: ${data.id || id}\nNominal: ${idr(data.nominal)}\nTotal bayar: ${idr(data.total_bayar)}`
  if (credited.credited) message += `\n\n✅ Wallet berhasil ditambah *${idr(credited.amount)}*.\nSaldo sekarang: *${idr(credited.balance)}*`
  else if (credited.duplicate) message += '\n\nDeposit ini sudah pernah dikreditkan. Tidak ada saldo ganda.'
  else if (String(data.status).toLowerCase() === 'pending') message += '\n\nPembayaran belum terdeteksi. Cek kembali setelah membayar.'
  return panel(conn, m, p, 'STATUS DEPOSIT', message, actionButtons(p, [
    ['Refresh Status', `depositstatus ${enc(id)}`, 'default'],
    ['Riwayat Deposit', 'deposithistory', 'default'],
    ['Kembali', '', 'default']
  ]))
}

async function cancelDeposit(conn, m, p, id) {
  groupOnly(m)
  id = requireId(dec(id), 'ID deposit')
  const local = wallet.getDeposit(id)
  if (!local || local.jid !== m.sender) throw new Error('Deposit tidak ditemukan atau bukan milik kamu.')
  if (local.credited) throw new Error('Deposit sudah masuk wallet dan tidak dapat dibatalkan.')
  const data = await apiRequest('POST', '/api/v1/deposit/cancel', { body: { id } })
  wallet.updateDeposit(id, { status: data.status || 'batal', raw: data })
  wallet.appendLog({ jid: m.sender, event: 'deposit_cancel', detail: 'Deposit QRIS dibatalkan', amount: 0, reference: id })
  await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'Deposit QRIS', item: 'Pembatalan deposit', price: local.nominal, orderId: id, status: data.status || 'batal' })
  return panel(conn, m, p, 'DEPOSIT DIBATALKAN', `ID: ${id}\nStatus: *${data.status || 'batal'}*`, actionButtons(p, [['Deposit Lagi', 'deposit', 'default'], ['Kembali', '', 'default']]))
}

async function depositHistory(conn, m, p) {
  groupOnly(m)
  const rows = wallet.listDeposits(m.sender, 15)
  if (!rows.length) return replySafe(m, 'Belum ada riwayat deposit.')
  const buttons = rows.slice(0, 7).map(row => button(p,
    `${statusIcon(row.status)} ${idr(row.nominal)} · ${String(row.status).toUpperCase()}`,
    `depositstatus ${enc(row.provider_id)}`))
  const text = rows.map((row, i) => `${i + 1}. ${statusIcon(row.status)} *${idr(row.nominal)}* — ${row.status}\n   ID: ${row.provider_id}\n   ${formatTime(row.created_at)}`).join('\n\n')
  buttons.push(button(p, 'Kembali', 'deposit'))
  return panel(conn, m, p, 'RIWAYAT DEPOSIT', text, buttons)
}

async function showOtpServers(conn, m, p) {
  groupOnly(m)
  return panel(conn, m, p, 'NOMOR OTP', 'Pilih server OTP. Ketersediaan negara, layanan, dan harga diambil langsung dari API Elyra Store.',
    actionButtons(p, [
      ['Server 1', 'countries 1 1', 'default'], ['Server 2', 'countries 2 1', 'default'],
      ['Server 3', 'countries 3 1', 'default'], ['Server 4', 'countries 4 1', 'default'],
      ['Server 5', 'countries 5 1', 'default'], ['Server 6', 'countries 6 1', 'default'],
      ['Server 7', 'countries 7 1', 'default'], ['Riwayat OTP', 'history otp', 'default'],
      ['Multi layanan · Server 9', 'multihint', 'default'], ['Kembali', '', 'default']
    ]))
}

async function showCountries(conn, m, p, server, page = 1) {
  groupOnly(m)
  server = Number(server)
  if (!Number.isInteger(server) || server < 1 || server > 7) throw new Error('Server negara harus 1–7 sesuai API docs.')
  const rows = pickData(await apiRequest('GET', '/api/v1/countries', { query: { server } }))
  if (!rows.length) return replySafe(m, `Tidak ada negara tersedia untuk Server ${server}.`)
  const current = parsePage(page)
  const items = pageSlice(rows, current)
  const buttons = items.map(country => button(p,
    `${country.flag || '🌐'} ${short(country.name, 28)} (${country.code})`,
    `services ${server} ${enc(country.code)} 1`))
  if (current > 1) buttons.push(button(p, '‹ Sebelumnya', `countries ${server} ${current - 1}`))
  if (current * PAGESIZE < rows.length) buttons.push(button(p, 'Berikutnya ›', `countries ${server} ${current + 1}`))
  buttons.push(button(p, 'Pilih Server', 'otp'))
  return panel(conn, m, p, `SERVER ${server} · NEGARA`, `Tersedia ${rows.length} negara. Halaman ${current}/${Math.max(1, Math.ceil(rows.length / PAGESIZE))}.\nTekan negara untuk melihat layanan dan harga.`, buttons)
}

async function showServices(conn, m, p, server, countryEncoded, page = 1) {
  groupOnly(m)
  server = Number(server)
  const country = dec(countryEncoded)
  if (!country) throw new Error('Kode negara kosong.')
  const rows = pickData(await apiRequest('GET', '/api/v1/services', { query: { server, country } }))
  if (!rows.length) return replySafe(m, 'Layanan tidak tersedia untuk negara/server ini.')
  const current = parsePage(page)
  const items = pageSlice(rows, current)
  const buttons = items.map(item => button(p,
    `${short(item.name || item.id, 28)} · ${idr(item.price)}`,
    `otpconfirm ${server} ${enc(country)} ${enc(item.id)} ${enc(getOtpProvider(item))}`))
  if (current > 1) buttons.push(button(p, '‹ Sebelumnya', `services ${server} ${enc(country)} ${current - 1}`))
  if (current * PAGESIZE < rows.length) buttons.push(button(p, 'Berikutnya ›', `services ${server} ${enc(country)} ${current + 1}`))
  buttons.push(button(p, 'Ganti Negara', `countries ${server} 1`))
  const lines = items.map((item, i) => `${i + 1}. *${short(item.name || item.id, 40)}*\n   ID: ${item.id} · Stok: ${item.stock ?? '-'} · Harga: ${idr(item.price)}${getOtpProvider(item) ? ` · Provider: ${getOtpProvider(item)}` : ''}`).join('\n\n')
  return panel(conn, m, p, `KATALOG OTP · SERVER ${server}`, `Negara: *${country}*\nHalaman ${current}/${Math.max(1, Math.ceil(rows.length / PAGESIZE))}\n\n${lines}\n\nPilih produk untuk melihat konfirmasi pembelian.`, buttons)
}

async function getOtpService(server, country, product, variant) {
  const rows = pickData(await apiRequest('GET', '/api/v1/services', { query: { server, country } }))
  return rows.find(item => String(item.id) === String(product) && getOtpProvider(item) === String(variant || '')) || null
}

async function confirmOtp(conn, m, p, args) {
  groupOnly(m)
  const server = Number(args[0])
  const country = dec(args[1])
  const product = dec(args[2])
  const variant = dec(args[3])
  const operator = dec(args[4]) || 'any'
  const item = await getOtpService(server, country, product, variant)
  if (!item) throw new Error('Produk sudah tidak tersedia atau harga berubah. Buka katalog kembali.')
  const price = num(item.price)
  const balance = getUser(m).balance
  const body = [
    `Server: *${server}*`, `Negara: *${country}*`,
    `Layanan: *${item.name || item.id}*`, `Stok: *${item.stock ?? '-'}*`,
    `Operator: *${operator}*`, `Harga: *${idr(price)}*`, `Saldo kamu: *${idr(balance)}*`, '',
    'Saldo lokal akan dipotong saat kamu menekan tombol konfirmasi. Jika provider gagal, saldo otomatis dikembalikan.'
  ].join('\n')
  return panel(conn, m, p, 'KONFIRMASI NOMOR OTP', body, actionButtons(p, [
    ['Ya, Beli Nomor', `otpbuy ${server} ${enc(country)} ${enc(product)} ${enc(variant)} ${enc(operator)}`, 'default'],
    ...([1, 4, 6].includes(server) ? [['Pilih Operator', `operators ${server} ${enc(country)} ${enc(product)} ${enc(variant)}`, 'default']] : []),
    ['Kembali ke Layanan', `services ${server} ${enc(country)} 1`, 'default'],
    ['Batal', 'otp', 'default']
  ]))
}

async function buyOtp(conn, m, p, args) {
  groupOnly(m)
  const server = Number(args[0])
  const country = dec(args[1])
  const product = dec(args[2])
  const variant = dec(args[3])
  const operator = dec(args[4]) || 'any'
  const item = await getOtpService(server, country, product, variant)
  if (!item) throw new Error('Produk tidak tersedia lagi. Tidak ada saldo yang dipotong.')
  const body = { server, country, produk: String(item.id) }
  if (variant) body.provider = variant
  if ([1, 4, 6].includes(server)) body.operator = operator
  const purchase = await performPaidRequest(m, {
    category: 'otp', label: `${item.name || item.id} · ${country}`,
    estimate: item.price, endpoint: '/api/v1/orders', body,
    status: 'processing',
    rawResponse: { server, country, product, variant, provider: variant }
  })
  const order = purchase.result
  const message = [
    `🧾 Order ID: *${purchase.id}*`,
    `📱 Nomor: *${maskPhone(order.number || '-')}*`,
    `🌐 Layanan: *${item.name || item.id}*`,
    `🌍 Negara: *${country}*`,
    `${statusIcon(order.status)} Status: *${order.status || 'processing'}*`,
    `💸 Harga: *${idr(purchase.price)}*`,
    order.otp ? `🔑 OTP: *${order.otp}*` : '🔑 OTP: _menunggu SMS masuk..._',
    `💳 Sisa saldo: *${idr(purchase.balance)}*`,
    order.expires_at ? `⏳ Kedaluwarsa: ${formatTime(order.expires_at)}` : ''
  ].filter(Boolean).join('\n')
  await sendPurchaseLog(conn, m, { category: 'OTP', label: item.name || item.id, price: purchase.price, id: purchase.id, status: order.status })
  return panel(conn, m, p, 'NOMOR OTP BERHASIL DIPESAN', message, actionButtons(p, [
    ['Refresh OTP', `otpdetail ${enc(purchase.id)}`, 'default'],
    ['Resend OTP', `otpresend ${enc(purchase.id)}`, 'default'],
    ['Batalkan Order', `otpcancel ${enc(purchase.id)}`, 'default'],
    ['Riwayat OTP', 'history otp', 'default'],
    ['Kembali ke OTP', 'otp', 'default']
  ]))
}

async function otpDetail(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender) throw new Error('Order tidak ditemukan atau bukan milik kamu.')
  let data
  if (Number(local.raw?.server) === 9) {
    const rows = pickData(await apiRequest('GET', '/api/v1/history', { query: { limit: 100 } }))
    data = rows.find(row => String(row.id) === id)
    if (!data) throw new Error('Order multi Server 9 belum muncul pada riwayat provider.')
  } else {
    data = await apiRequest('GET', `/api/v1/orders/${encodeURIComponent(id)}`)
  }
  wallet.updateOrder(id, { number: data.number, otp: data.otp, status: data.status, price: data.price ?? local.price, raw: { ...local.raw, ...sanitizeForDatabase(data) } })
  const normalizedStatus = String(data.status || '').toLowerCase()
  if (data.status === 'success' && data.otp && local.status !== 'success') {
    wallet.appendLog({ jid: m.sender, event: 'otp_received', detail: `${local.label} OTP diterima`, amount: 0, reference: id })
    await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'OTP diterima', item: local.label, price: 0, orderId: id, status: 'success' })
  }
  if (['failed', 'refunded', 'cancelled', 'canceled'].includes(normalizedStatus)) {
    refundWallet(m, num(data.refunded) || local.price, `Refund provider untuk OTP ${id}`, `refund:otp:${id}`)
    if (local.status !== data.status) wallet.appendLog({ jid: m.sender, event: 'otp_refund', detail: `Refund OTP ${id}`, amount: num(data.refunded) || local.price, reference: id })
    if (local.status !== data.status) await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'OTP Nomor', item: `Refund ${local.label}`, price: num(data.refunded) || local.price, orderId: id, status: data.status })
  }
  const body = [
    `ID: *${id}*`, `Nomor: *${maskPhone(data.number || local.number || '-')}*`,
    `Layanan: *${data.service || local.label}*`, `${statusIcon(data.status)} Status: *${data.status}*`,
    `OTP: *${data.otp || 'Menunggu...'}*`, `Harga: *${idr(data.price ?? local.price)}*`,
    data.expires_at ? `Berakhir: ${formatTime(data.expires_at)}` : ''
  ].filter(Boolean).join('\n')
  const actions = [['Refresh Status', `otpdetail ${enc(id)}`, 'default']]
  if (Number(local.raw?.server) !== 9) actions.push(['Resend OTP', `otpresend ${enc(id)}`, 'default'])
  if (Number(local.raw?.server) === 8) actions.push(['Minta Kode Server 8', `otpcode ${enc(id)}`, 'default'])
  if (data.status === 'success' && [1, 6, 7].includes(Number(local.raw?.server))) {
    actions.push(['Beli Ulang Nomor', `otpreactivate ${enc(id)}`, 'default'])
  }
  if (Number(local.raw?.server) !== 9 && ['pending', 'processing'].includes(String(data.status || '').toLowerCase())) actions.push(['Batalkan', `otpcancel ${enc(id)}`, 'default'])
  actions.push(['Riwayat OTP', 'history otp', 'default'])
  return panel(conn, m, p, 'DETAIL ORDER OTP', body, actionButtons(p, actions))
}

async function cancelOtp(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender) throw new Error('Order tidak ditemukan atau bukan milik kamu.')
  const data = await apiRequest('POST', `/api/v1/orders/${encodeURIComponent(id)}/cancel`)
  wallet.updateOrder(id, { status: data.status || 'cancelled', number: data.number, otp: data.otp, raw: { ...local.raw, ...sanitizeForDatabase(data) } })
  const status = String(data.status || '').toLowerCase()
  if (['cancelled', 'canceled', 'refunded', 'failed'].includes(status)) {
    refundWallet(m, local.price, `Refund pembatalan order OTP ${id}`, `refund:otp:${id}`)
  }
  wallet.appendLog({ jid: m.sender, event: 'otp_cancel', detail: `Pembatalan OTP ${id}`, amount: local.price, reference: id })
  await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'OTP Nomor', item: `Pembatalan ${local.label}`, price: local.price, orderId: id, status: data.status || 'cancelled' })
  return panel(conn, m, p, 'ORDER OTP DIPROSES', `${statusIcon(data.status)} Status: *${data.status}*\nID: ${id}\nSaldo akan dikembalikan jika provider mengonfirmasi pembatalan.\nSaldo saat ini: *${idr(wallet.getUser(m.sender).balance)}*`, actionButtons(p, [['Lihat Order', `otpdetail ${enc(id)}`, 'default'], ['Riwayat', 'history otp', 'default']]))
}

async function resendOtp(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender) throw new Error('Order tidak ditemukan atau bukan milik kamu.')
  const data = await apiRequest('POST', '/api/v1/resend', { body: { id } })
  wallet.updateOrder(id, { number: data.number, otp: data.otp, status: data.status, raw: { ...local.raw, ...sanitizeForDatabase(data) } })
  const body = `ID: *${id}*\nNomor: *${maskPhone(data.number || local.number)}*\nOTP: *${data.otp || 'Menunggu kode baru'}*\nStatus: *${data.status}*\nResend count: *${data.resend_count ?? '-'}*\nBisa resend lagi: *${data.can_resend ? 'Ya' : 'Belum'}*`
  return panel(conn, m, p, 'RESEND OTP', body, actionButtons(p, [['Refresh Order', `otpdetail ${enc(id)}`, 'default'], ['Riwayat', 'history otp', 'default']]))
}

async function reactivateOtp(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'otp') throw new Error('Order OTP tidak ditemukan.')
  const purchase = await performPaidRequest(m, {
    category: 'otp', label: `Reactivate ${local.label}`,
    estimate: local.price, endpoint: '/api/v1/reactivate', body: { id },
    status: 'pending', rawResponse: { server: local.raw?.server || '', original_order: id }
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: 'OTP Reactivate', label: local.label, price: purchase.price, id: purchase.id, status: data.status })
  return panel(conn, m, p, 'REACTIVATE BERHASIL', `Order baru: *${purchase.id}*\nNomor: *${maskPhone(data.number || local.number)}*\nStatus: *${data.status}*\nHarga: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*`, actionButtons(p, [['Cek Order', `otpdetail ${enc(purchase.id)}`, 'default'], ['Riwayat OTP', 'history otp', 'default']]))
}

async function requestServer8Code(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender) throw new Error('Order tidak ditemukan atau bukan milik kamu.')
  const data = await apiRequest('POST', '/api/v1/request-code', { body: { id } })
  wallet.updateOrder(id, { number: data.number, otp: data.otp, status: data.status, raw: { ...local.raw, ...sanitizeForDatabase(data) } })
  return panel(conn, m, p, 'REQUEST CODE · SERVER 8', `ID: *${id}*\nNomor: *${maskPhone(data.number || local.number)}*\nOTP: *${data.otp || 'Waiting'}*\nStatus: *${data.status}*\nWA ready: *${data.wa_ready ? 'Ya' : 'Belum'}*`, actionButtons(p, [['Refresh Detail', `otpdetail ${enc(id)}`, 'default'], ['Riwayat OTP', 'history otp', 'default']]))
}

async function showOperators(conn, m, p, server, countryEncoded, productEncoded = '', variantEncoded = '') {
  groupOnly(m)
  const serverNumber = Number(server)
  const country = dec(countryEncoded)
  if (![1, 4, 6].includes(serverNumber)) throw new Error('Pilihan operator tersedia untuk Server 1, 4, dan 6.')
  const data = await apiRequest('GET', '/api/v1/operators', { query: { server: serverNumber, country } })
  const operators = Array.isArray(data?.operators) ? data.operators : []
  if (!operators.length) return replySafe(m, 'Daftar operator tidak tersedia untuk pilihan tersebut.')
  if (!productEncoded) {
    return panel(conn, m, p, 'OPERATOR SELULER', `Server: ${serverNumber}
Negara: ${country}

${operators.map((x, i) => `${i + 1}. ${x}`).join('\n')}`, actionButtons(p, [['Kembali', 'otp', 'default']]))
  }
  const buttons = operators.slice(0, 8).map(operator => button(p, operator === 'any' ? 'Random Operator' : operator,
    `otpconfirm ${serverNumber} ${countryEncoded} ${productEncoded} ${variantEncoded || enc('')} ${enc(operator)}`))
  buttons.push(button(p, 'Kembali ke Konfirmasi', `otpconfirm ${serverNumber} ${countryEncoded} ${productEncoded} ${variantEncoded || enc('')} ${enc('any')}`))
  return panel(conn, m, p, 'PILIH OPERATOR', `Server: *${serverNumber}*\nNegara: *${country}*\nPilih operator untuk nomor OTP. Pilihan *any* akan memilih operator secara acak.`, buttons)
}

async function showMultiHint(conn, m, p) {
  groupOnly(m)
  const rows = pickData(await apiRequest('GET', '/api/v1/services', { query: { server: 9 } }))
  if (!rows.length) return panel(conn, m, p, 'SERVER 9 · MULTI ORDER', `Format: *${p}store multibuy ID1,ID2*\n\nKatalog Server 9 belum mengembalikan produk. Coba lagi nanti atau cek API Docs Elyra Store.`, actionButtons(p, [['Kembali', 'otp', 'default']]))
  const list = rows.slice(0, 35).map(row => `• *${row.name || row.id}* — ID \`${row.id}\` · ${idr(row.price)}`).join('\n')
  return panel(conn, m, p, 'SERVER 9 · MULTI ORDER', `${list}\n\nPilih 2–5 ID dari katalog, lalu kirim:\n*${p}store multibuy ID1,ID2*\n\nHarga total dihitung dari katalog sebelum order.`, actionButtons(p, [['Kembali', 'otp', 'default']]))
}

async function multiBuy(conn, m, p, productIds) {
  groupOnly(m)
  const releaseLock = acquireTransactionLock(m.sender)
  try {
  const products = String(productIds || '').split(',').map(x => x.trim()).filter(Boolean)
  if (products.length < 2 || products.length > 5) throw new Error('Server 9 membutuhkan 2–5 ID produk dipisah koma.')
  const rows = pickData(await apiRequest('GET', '/api/v1/services', { query: { server: 9 } }))
  const selected = products.map(id => rows.find(row => String(row.id) === id))
  if (selected.some(item => !item)) throw new Error('Satu atau lebih ID produk tidak ditemukan di katalog Server 9.')
  const estimate = selected.reduce((sum, item) => sum + num(item.price), 0)
  const requestKey = makeKey()
  const reference = `purchase:${requestKey}`
  debitWallet(m, estimate, `Server 9 multi order: ${products.join(',')}`, reference)
  let data
  try {
    data = await apiRequest('POST', '/api/v1/order-multi', { body: { produk: products.join(',') }, idempotencyKey: requestKey })
  } catch (error) {
    refundWallet(m, estimate, 'Refund Server 9 karena request gagal', `refund:${reference}`)
    throw error
  }
  const actual = num(data.total) || estimate
  if (actual !== estimate) adjustActualCharge(m, estimate, actual, requestKey)
  const orders = Array.isArray(data.orders) ? data.orders : []
  for (const order of orders) {
    wallet.recordOrder({ id: order.id || `${data.number}-${order.service_name}`, jid: m.sender, category: 'otp', label: `Server 9 · ${order.service_name}`, number: data.number, otp: order.otp, status: order.status, price: order.price, raw: sanitizeForDatabase({ ...order, number: data.number, server: 9 }) })
  }
  wallet.appendLog({ jid: m.sender, event: 'multi_order', detail: `Server 9 · ${products.join(',')}`, amount: actual, reference: data.number || requestKey, raw: { status: 'processing', orders: orders.length } })
  await sendPurchaseLog(conn, m, { category: 'Server 9 Multi', label: selected.map(x => x.name || x.id).join(', '), price: actual, id: data.number, status: 'processing' })
  return panel(conn, m, p, 'ORDER MULTI SERVER 9', `Nomor: *${maskPhone(data.number || '-')}*\nTotal: *${idr(actual)}*\nSaldo: *${idr(wallet.getUser(m.sender).balance)}*\n\n${orders.map(o => `${statusIcon(o.status)} ${o.service_name} · ${o.status} · ${idr(o.price)} · OTP: ${o.otp || 'Waiting'}`).join('\n')}`, actionButtons(p, [['Riwayat OTP', 'history otp', 'default'], ['Kembali', 'otp', 'default']]))
  } finally {
    releaseLock()
  }
}

async function showMail(conn, m, p) {
  groupOnly(m)
  return panel(conn, m, p, 'EMAIL & GMAIL', 'Sewa email untuk kode verifikasi atau beli akun Gmail yang tersedia.', actionButtons(p, [
    ['Sewa Email', 'maildomainhint', 'default'],
    ['Stok Gmail', 'gmailstock', 'default'],
    ['Riwayat Email/Gmail', 'mailhistory', 'default'],
    ['Kembali', '', 'default']
  ]))
}

async function mailDomainHint(conn, m, p, site) {
  groupOnly(m)
  if (!site) return panel(conn, m, p, 'SEWA EMAIL', `Masukkan domain situs tujuan.\nContoh: *${p}store maildomains tiktok.com*`, actionButtons(p, [['TikTok', 'maildomains tiktok.com', 'default'], ['Instagram', 'maildomains instagram.com', 'default'], ['Kembali', 'mail', 'default']]))
  const data = await apiRequest('GET', '/api/v1/mail-domains', { query: { site } })
  const rows = pickData(data)
  if (!rows.length) return replySafe(m, 'Tidak ada domain email tersedia untuk situs tersebut.')
  const buttons = rows.slice(0, 7).map(row => button(p,
    `${row.domain} · ${idr(row.price)} · stok ${row.stock ?? '-'}`,
    `mailbuy ${enc(site)} ${enc(row.domain)} ${num(row.price)}`))
  buttons.push(button(p, 'Ganti Situs', 'maildomainhint'))
  return panel(conn, m, p, 'PILIH DOMAIN EMAIL', `Situs: *${site}*\n${rows.slice(0, 30).map(r => `• ${r.domain} — ${idr(r.price)} · stok ${r.stock}`).join('\n')}\n\nPilih domain untuk menyewa email.`, buttons)
}

async function buyMail(conn, m, p, args) {
  groupOnly(m)
  const site = dec(args[0])
  const domain = dec(args[1])
  const quotedPrice = num(args[2])
  if (!site || !domain || !quotedPrice) throw new Error('Data domain tidak lengkap. Buka katalog domain ulang.')
  const catalog = pickData(await apiRequest('GET', '/api/v1/mail-domains', { query: { site } }))
  const domainRow = catalog.find(row => String(row.domain) === domain)
  if (!domainRow) throw new Error('Domain email sudah tidak tersedia.')
  const price = num(domainRow.price)
  const purchase = await performPaidRequest(m, {
    category: 'mail-rent', label: `Email ${domain} untuk ${site}`,
    estimate: price, endpoint: '/api/v1/mail-rent',
    body: { site, domain }, status: 'pending'
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: 'Sewa Email', label: `${domain} · ${site}`, price: purchase.price, id: purchase.id, status: data.status })
  return panel(conn, m, p, 'EMAIL BERHASIL DISEWA', `ID: *${purchase.id}*\nEmail: *${data.email || '-'}*\nKode: *${data.code || 'Menunggu...'}*\nStatus: *${data.status}*\nHarga: *${idr(purchase.price)}*\nBerlaku sampai: ${formatTime(data.expires_at_ms)}\n\nCek kode melalui riwayat Email/Gmail.`, actionButtons(p, [['Riwayat Email', 'mailhistory', 'default'], ['Kembali', 'mail', 'default']]))
}

async function gmailStock(conn, m, p) {
  groupOnly(m)
  const data = await apiRequest('GET', '/api/v1/gmail-stock')
  if (data?.open === false) return replySafe(m, 'Pembelian Gmail sedang ditutup/maintenance.')
  const body = `Stok: *${num(data.stock)}*\nHarga per akun: *${idr(data.price)}*\nMaksimal per order: *${num(data.max_qty) || 10}*\n\nPilih jumlah pembelian.`
  const buttons = [1, 2, 3, 5, 10].filter(q => q <= (num(data.max_qty) || 10)).map(q => button(p, `${q} akun · ${idr(q * num(data.price))}`, `gmailbuy ${q} ${num(data.price)}`))
  buttons.push(button(p, 'Riwayat Gmail', 'mailhistory'))
  return panel(conn, m, p, 'STOK & HARGA GMAIL', body, buttons)
}

async function gmailBuy(conn, m, p, qtyText, priceText) {
  groupOnly(m)
  const qty = Math.max(1, Math.min(10, Number(qtyText) || 0))
  const stock = await apiRequest('GET', '/api/v1/gmail-stock')
  if (stock?.open === false) throw new Error('Pembelian Gmail sedang ditutup.')
  if (qty > num(stock.max_qty) || qty > num(stock.stock)) throw new Error('Jumlah melebihi stok atau max_qty.')
  const price = num(stock.price) * qty
  const purchase = await performPaidRequest(m, {
    category: 'gmail', label: `Akun Gmail ×${qty}`, estimate: price,
    endpoint: '/api/v1/gmail-order', body: { qty: String(qty) }, status: 'success'
  })
  const rows = Array.isArray(purchase.result) ? purchase.result : (Array.isArray(purchase.result?.accounts) ? purchase.result.accounts : [purchase.result])
  for (const item of rows) {
    if (!item?.id) continue
    wallet.recordOrder({
      id: String(item.id), jid: m.sender, category: 'gmail', label: `Akun Gmail ${item.email || ''}`,
      number: item.email || '', status: item.status || 'success', price: num(item.price) || num(stock.price),
      raw: { type: 'gmail', email: item.email || '', status: item.status || 'success', warranty_until: item.warranty_until },
      _skipCount: true
    })
  }
  const body = rows.map((item, index) => [
    `*Akun ${index + 1}*`, `Email: *${item.email || '-'}*`,
    `Password: *${item.password || '-'}*`, `Status: ${item.status || 'success'}`,
    item.warranty_until ? `Garansi sampai: ${formatTime(item.warranty_until)}` : ''
  ].filter(Boolean).join('\n')).join('\n\n')
  await sendPurchaseLog(conn, m, { category: 'Gmail', label: `Akun Gmail ×${qty}`, price: purchase.price, id: purchase.id })
  return panel(conn, m, p, 'AKUN GMAIL BERHASIL DIBELI', `${body}\n\nTotal: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*\n\nSimpan kredensial dengan aman. Pesan ini hanya dikirim ke chat pribadi kamu.`, actionButtons(p, [['Riwayat Email/Gmail', 'mailhistory', 'default'], ['Kembali', 'mail', 'default']]))
}

async function mailHistory(conn, m, p) {
  groupOnly(m)
  const local = wallet.listOrders(m.sender, 100).filter(row => ['mail-rent', 'gmail'].includes(row.category))
  if (!local.length) return replySafe(m, 'Belum ada riwayat sewa email atau Gmail.')
  const localIds = new Set(local.map(row => row.provider_id))
  const providerRows = pickData(await apiRequest('GET', '/api/v1/mail-orders', { query: { limit: 50 } }).catch(() => []))
  const owned = providerRows.filter(row => localIds.has(String(row.id)))
  const data = owned.length ? owned : local
  const body = data.slice(0, 20).map((row, i) => {
    const email = row.email || row.number || row.label || '-'
    const passwordLine = row.password ? `\n   Password: *${row.password}*` : ''
    return `${i + 1}. ${statusIcon(row.status)} *${email}*\n   Tipe: ${row.type || row.category || '-'} · ${idr(row.price)}\n   Kode: *${row.code || row.otp || '—'}*${passwordLine}\n   ID: ${row.id || row.provider_id}`
  }).join('\n\n')
  return panel(conn, m, p, 'RIWAYAT EMAIL & GMAIL', body, actionButtons(p, [['Refresh', 'mailhistory', 'default'], ['Kembali', 'mail', 'default']]))
}

async function showSmm(conn, m, p) {
  groupOnly(m)
  const data = await apiRequest('GET', '/api/v1/smm-platforms')
  const platforms = data?.platforms || []
  if (!platforms.length) return replySafe(m, 'Layanan SMM sedang tidak tersedia.')
  const buttons = platforms.slice(0, 7).map(item => button(p,
    `${item.label} · ${num(item.total)} layanan`, `smmservices ${enc(item.key)} ${enc('')}`))
  buttons.push(button(p, 'Riwayat SMM', 'smmhistory'))
  buttons.push(button(p, 'Kembali', ''))
  const text = platforms.slice(0, 25).map(item => `• *${item.label}* — ${num(item.total)} layanan\n  Jenis: ${(item.types || []).join(', ')}`).join('\n\n')
  return panel(conn, m, p, 'SUNTIK SOSMED · PLATFORM', text, buttons)
}

async function smmServices(conn, m, p, platformEncoded, typeEncoded, page = 1) {
  groupOnly(m)
  const platform = dec(platformEncoded)
  const type = dec(typeEncoded)
  if (!platform) throw new Error('Platform tidak ditemukan.')
  if (!type) {
    const catalog = await apiRequest('GET', '/api/v1/smm-platforms')
    const item = (catalog?.platforms || []).find(x => x.key === platform)
    const types = item?.types || []
    const buttons = types.slice(0, 7).map(t => button(p, t, `smmservices ${enc(platform)} ${enc(t)} 1`))
    buttons.push(button(p, 'Kembali', 'smm'))
    return panel(conn, m, p, `JENIS LAYANAN · ${platform}`, 'Pilih jenis layanan.', buttons)
  }
  const rows = pickData(await apiRequest('GET', '/api/v1/smm-services', { query: { platform, type } }))
  if (!rows.length) return replySafe(m, 'Jenis layanan ini belum memiliki produk.')
  const current = parsePage(page)
  const items = pageSlice(rows, current)
  const buttons = items.map(item => button(p,
    `${short(item.name, 24)} · ${idr(item.per_1000)}/1k`,
    `smmprompt ${item.id} ${enc(platform)} ${enc(type)} ${num(item.per_1000)} ${num(item.min)} ${num(item.max)} ${item.is_custom ? 1 : 0}`))
  if (current > 1) buttons.push(button(p, '‹ Sebelumnya', `smmservices ${enc(platform)} ${enc(type)} ${current - 1}`))
  if (current * PAGESIZE < rows.length) buttons.push(button(p, 'Berikutnya ›', `smmservices ${enc(platform)} ${enc(type)} ${current + 1}`))
  buttons.push(button(p, 'Ganti Platform', 'smm'))
  const listing = items.map(item => `${item.id}. *${short(item.name, 44)}*\n   ${idr(item.per_1000)} / 1.000 · min ${item.min} · max ${item.max}${item.refill ? ' · refill' : ''}${item.is_custom ? ' · custom' : ''}`).join('\n\n')
  return panel(conn, m, p, `${platform.toUpperCase()} · ${type.toUpperCase()}`, `${listing}\n\nPilih produk untuk melihat format pesanan.`, buttons)
}

async function smmPrompt(conn, m, p, args) {
  groupOnly(m)
  const [serviceId, platformEncoded, typeEncoded, perText, minText, maxText, customText] = args
  const platform = dec(platformEncoded)
  const type = dec(typeEncoded)
  const data = await apiRequest('GET', '/api/v1/smm-services', { query: { platform, type } })
  const item = pickData(data).find(row => String(row.id) === String(serviceId))
  if (!item) throw new Error('Layanan SMM tidak ditemukan lagi. Buka katalog ulang.')
  const usage = item.is_custom
    ? `Format: *${p}store smmorder ${item.id} ${enc(platform)} ${enc(type)} TARGET 1 | komentar satu per baris*\nSatu baris = satu komentar.`
    : `Format: *${p}store smmorder ${item.id} ${enc(platform)} ${enc(type)} TARGET JUMLAH*\nJumlah harus ${item.min}–${item.max}.`
  return panel(conn, m, p, 'DETAIL LAYANAN SMM', [
    `Layanan: *${item.name}*`, `Platform: ${platform} · ${type}`,
    `Harga per 1.000: *${idr(item.per_1000)}*`, `Min/Max: *${item.min} / ${item.max}*`,
    `Refill: *${item.refill ? 'Ya' : 'Tidak'}*`, `Custom comments: *${item.is_custom ? 'Ya' : 'Tidak'}*`,
    '', usage,
    '', 'Harga ditampilkan sebagai estimasi; harga final diambil dari respons order provider dan disesuaikan ke wallet.'
  ].join('\n'), actionButtons(p, [['Kembali ke layanan', `smmservices ${platformEncoded} ${typeEncoded} 1`, 'default'], ['Riwayat SMM', 'smmhistory', 'default']]))
}

async function smmBuy(conn, m, p, args, fullText) {
  groupOnly(m)
  const [serviceId, platformEncoded, typeEncoded, target, qtyText] = args
  const platform = dec(platformEncoded)
  const type = dec(typeEncoded)
  if (!serviceId || !platform || !type || !target) throw new Error(`Format: ${p}store smmorder <service_id> <platform64> <type64> <target> <quantity>`)
  const item = pickData(await apiRequest('GET', '/api/v1/smm-services', { query: { platform, type } }))
    .find(row => String(row.id) === String(serviceId))
  if (!item) throw new Error('Produk SMM tidak ditemukan.')
  const custom = !!item.is_custom
  let quantity = Math.trunc(Number(qtyText) || 0)
  let comments = ''
  if (custom) {
    const raw = String(fullText || '')
    const divider = raw.indexOf('|')
    comments = divider >= 0 ? raw.slice(divider + 1).trim() : ''
    quantity = comments ? comments.split(/\r?\n/).filter(Boolean).length : 0
    if (!quantity) throw new Error('Layanan custom membutuhkan komentar setelah tanda |, satu baris untuk satu komentar.')
  } else if (quantity < num(item.min) || quantity > num(item.max)) {
    throw new Error(`Jumlah harus antara ${item.min} dan ${item.max}.`)
  }
  const estimate = Math.ceil(num(item.per_1000) * quantity / 1000)
  if (!estimate) throw new Error('Harga estimasi tidak valid.')
  const balance = getUser(m).balance
  if (balance < estimate) throw new Error(`Saldo tidak cukup. Estimasi ${idr(estimate)}, saldo ${idr(balance)}.`)
  const body = { service_id: String(item.id), platform, type, target, quantity: String(quantity) }
  if (custom) body.comments = comments
  const purchase = await performPaidRequest(m, {
    category: 'smm', label: item.name, estimate, endpoint: '/api/v1/smm-order', body,
    status: 'pending', allowDebtAdjustment: true
  })
  await sendPurchaseLog(conn, m, { category: 'SMM', label: item.name, price: purchase.price, id: purchase.id, status: purchase.result.status })
  return panel(conn, m, p, 'ORDER SMM BERHASIL', `ID: *${purchase.id}*\nLayanan: *${item.name}*\nTarget: ${target}\nJumlah: *${quantity}*\nStatus: *${purchase.result.status || 'pending'}*\nHarga final: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*`, actionButtons(p, [['Riwayat SMM', 'smmhistory', 'default'], ['Kembali', 'smm', 'default']]))
}

async function smmHistory(conn, m, p) {
  groupOnly(m)
  const rows = wallet.listOrders(m.sender, 20, 'smm')
  if (!rows.length) return replySafe(m, 'Belum ada order SMM.')
  const body = rows.map((row, i) => `${i + 1}. ${statusIcon(row.status)} *${row.label}*\n   ID: ${row.provider_id}\n   Harga: ${idr(row.price)} · ${row.status}`).join('\n\n')
  const buttons = rows.slice(0, 7).map(row => button(p, `${statusIcon(row.status)} ${short(row.label, 28)}`, `smmstatus ${enc(row.provider_id)}`))
  buttons.push(button(p, 'Kembali', 'smm'))
  return panel(conn, m, p, 'RIWAYAT ORDER SMM', body, buttons)
}

async function smmStatus(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'smm') throw new Error('Order SMM tidak ditemukan.')
  const data = pickData(await apiRequest('GET', '/api/v1/smm-orders', { query: { limit: 100 } }))
  const order = data.find(x => String(x.id) === id)
  if (!order) throw new Error('Status order tidak ditemukan pada riwayat provider.')
  wallet.updateOrder(id, { status: order.status, price: order.price ?? local.price, raw: sanitizeForDatabase(order) })
  const smmStatusValue = String(order.status || '').toLowerCase()
  const smmRefund = num(order.refunded) || (smmStatusValue === 'refunded' ? local.price : 0)
  if (smmRefund > 0) {
    refundWallet(m, smmRefund, `Refund SMM ${id}`, `refund:smm:${id}`)
    if (local.status !== order.status) wallet.appendLog({ jid: m.sender, event: 'smm_refund', detail: `Refund SMM ${id}`, amount: smmRefund, reference: id })
  }
  return panel(conn, m, p, 'STATUS ORDER SMM', `ID: *${id}*\nStatus: *${order.status}*\nJumlah: ${order.quantity ?? '-'}\nStart count: ${order.start_count ?? '-'}\nRemains: ${order.remains ?? '-'}\nHarga: ${idr(order.price ?? local.price)}\nRefunded: ${idr(order.refunded)}`, actionButtons(p, [['Refresh', `smmstatus ${enc(id)}`, 'default'], ['Riwayat', 'smmhistory', 'default']]))
}

async function showReadyCountries(conn, m, p, app) {
  groupOnly(m)
  app = String(app || 'telegram').toLowerCase()
  if (!['telegram', 'whatsapp'].includes(app)) throw new Error('Aplikasi harus telegram atau whatsapp.')
  const data = await apiRequest('GET', '/api/v1/tg-countries', { query: { app } })
  if (data?.on === false) return replySafe(m, `${app} siap pakai sedang maintenance.`)
  const rows = data?.countries || []
  if (!rows.length) return replySafe(m, `Stok ${app} siap pakai sedang kosong.`)
  const buttons = rows.slice(0, 7).map(row => button(p,
    `${row.name} · ${idr(row.price)} · stok ${row.stock}`,
    `readybuy ${app} ${enc(row.country)} ${num(row.price)}`))
  buttons.push(button(p, 'Ganti Aplikasi', 'ready'))
  return panel(conn, m, p, `${app.toUpperCase()} SIAP PAKAI`, rows.map(r => `• ${r.name} (${r.country}) · stok ${r.stock} · ${idr(r.price)}`).join('\n'), buttons)
}

async function showReady(conn, m, p) {
  groupOnly(m)
  return panel(conn, m, p, 'TELEGRAM & WHATSAPP SIAP PAKAI', 'Pilih aplikasi dan negara. Nomor serta kode verifikasi akan dikirim ke chat pribadi.', actionButtons(p, [
    ['Telegram', 'readycountries telegram', 'default'],
    ['WhatsApp', 'readycountries whatsapp', 'default'],
    ['Riwayat Order', 'history ready', 'default'],
    ['Kembali', '', 'default']
  ]))
}

async function readyBuy(conn, m, p, app, countryEncoded, priceText) {
  groupOnly(m)
  const country = dec(countryEncoded)
  const catalog = await apiRequest('GET', '/api/v1/tg-countries', { query: { app } })
  const countryRow = (catalog?.countries || []).find(row => String(row.country) === country)
  if (!countryRow) throw new Error('Negara tidak tersedia lagi.')
  const price = num(countryRow.price)
  const purchase = await performPaidRequest(m, {
    category: 'ready', label: `${app} ${country}`,
    estimate: price, endpoint: '/api/v1/tg-buy', body: { app, country },
    status: 'pending'
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: `${app} ready`, label: `${app} ${country}`, price: purchase.price, id: purchase.id, status: data.status })
  return panel(conn, m, p, `${app.toUpperCase()} SIAP PAKAI`, `ID: *${purchase.id}*\nNomor: *${maskPhone(data.number || '-')}*\nOTP: *${data.otp || 'Waiting'}*\nStatus: *${data.status}*\nHarga: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*`, actionButtons(p, [['Cek Kode', `readystatus ${enc(purchase.id)}`, 'default'], ['Riwayat', 'history ready', 'default']]))
}

async function readyStatus(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender) throw new Error('Order tidak ditemukan atau bukan milik kamu.')
  const data = await apiRequest('GET', '/api/v1/status', { query: { id } })
  wallet.updateOrder(id, { number: data.number, otp: data.otp, status: data.status, raw: { ...local.raw, ...sanitizeForDatabase(data) } })
  return panel(conn, m, p, 'STATUS NOMOR SIAP PAKAI', `ID: *${id}*\nNomor: *${maskPhone(data.number || local.number)}*\nKode: *${data.otp || 'Belum masuk'}*\nStatus: *${data.status}*`, actionButtons(p, [['Refresh Kode', `readystatus ${enc(id)}`, 'default'], ['Riwayat', 'history ready', 'default']]))
}

async function showShopee(conn, m, p) {
  groupOnly(m)
  const data = await apiRequest('GET', '/api/v1/shopee-countries')
  if (data?.on === false) return replySafe(m, 'Layanan akun Shopee sedang maintenance.')
  const rows = data?.countries || []
  if (!rows.length) return replySafe(m, 'Stok akun Shopee sedang kosong.')
  const buttons = rows.slice(0, 7).map(row => button(p,
    `${row.name} · ${idr(row.price)} · stok ${row.stock}`,
    `shoebuy ${enc(row.country)} ${num(row.price)}`))
  buttons.push(button(p, 'Riwayat Shopee', 'shoehistory'))
  buttons.push(button(p, 'Kembali', ''))
  return panel(conn, m, p, 'SHOPEE SIAP PAKAI', rows.map(r => `• ${r.name} (${r.country}) · stok ${r.stock} · ${idr(r.price)}`).join('\n'), buttons)
}

async function buyShopee(conn, m, p, countryEncoded, priceText) {
  groupOnly(m)
  const country = dec(countryEncoded)
  const catalog = await apiRequest('GET', '/api/v1/shopee-countries')
  const countryRow = (catalog?.countries || []).find(row => String(row.country) === country)
  if (!countryRow) throw new Error('Stok akun untuk negara ini sudah tidak tersedia.')
  const purchase = await performPaidRequest(m, {
    category: 'shopee', label: `Akun Shopee ${country}`,
    estimate: num(countryRow.price), endpoint: '/api/v1/shopee-buy', body: { country },
    status: 'success'
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: 'Shopee', label: `Akun Shopee ${country}`, price: purchase.price, id: purchase.id })
  return panel(conn, m, p, 'AKUN SHOPEE BERHASIL DIBELI', `Order ID: *${purchase.id}*\nNomor: *${maskPhone(data.number || '-')}*\nPassword: *${data.password || '-'}*\nHarga: *${idr(purchase.price)}*\nStatus: *${data.status || 'success'}*\n\nSimpan data akun ini. Password disembunyikan pada grup demi keamanan. Simpan kredensial melalui halaman pesanan website.`, actionButtons(p, [
    ['Cek Kode Email', `shoecode ${enc(purchase.id)}`, 'default'],
    ['Riwayat Shopee', 'shoehistory', 'default'],
    ['Kembali', 'shopee', 'default']
  ]))
}

async function shopeeCode(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'shopee') throw new Error('Order Shopee tidak ditemukan.')
  const data = await apiRequest('GET', '/api/v1/shopee-code', { query: { id } })
  return panel(conn, m, p, 'KODE VERIFIKASI SHOPEE', `Order: *${id}*\nKode: *${data.code || 'Belum ada'}*\nPesan: ${data.message || '-'}\nDiterima: ${formatTime(data.received_ms)}`, actionButtons(p, [['Riwayat Shopee', 'shoehistory', 'default'], ['Komplain', `shoecomplainhint ${enc(id)}`, 'default']]))
}

async function shopeeHistory(conn, m, p) {
  groupOnly(m)
  const local = wallet.listOrders(m.sender, 100, 'shopee')
  if (!local.length) return replySafe(m, 'Belum ada pembelian akun Shopee.')
  const localIds = new Set(local.map(row => row.provider_id))
  const providerRows = pickData(await apiRequest('GET', '/api/v1/shopee-orders', { query: { limit: 50 } }).catch(() => []))
  const rows = providerRows.filter(row => localIds.has(String(row.id)))
  const data = rows.length ? rows : local
  const buttons = data.slice(0, 7).map(row => button(p, `${statusIcon(row.status)} ${maskPhone(row.number || row.label || '-')}`, `shoecode ${enc(row.id || row.provider_id)}`))
  buttons.push(button(p, 'Kembali', 'shopee'))
  const text = data.slice(0, 20).map((row, i) => `${i + 1}. ${statusIcon(row.status)} *${maskPhone(row.number || row.label || '-')}*\n   Password: *${row.password || 'Tersimpan pada pesan pembelian'}*\n   ${idr(row.price)} · ${row.status}\n   ID: ${row.id || row.provider_id}`).join('\n\n')
  return panel(conn, m, p, 'RIWAYAT SHOPEE', text, buttons)
}

async function shopeeComplainHint(conn, m, p, encodedId) {
  groupOnly(m)
  const id = dec(encodedId)
  return panel(conn, m, p, 'KOMPLAIN AKUN SHOPEE', `Kirim komplain dengan format:\n*${p}store shoecomplain ${enc(id)} | Akun tidak bisa login*\n\nPesan komplain 5–1000 karakter.`, actionButtons(p, [['Riwayat Shopee', 'shoehistory', 'default']]))
}

async function shopeeComplain(conn, m, p, encodedId, fullText) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'shopee') throw new Error('Order Shopee tidak ditemukan.')
  const message = String(fullText || '').split('|').slice(1).join('|').trim()
  if (message.length < 5 || message.length > 1000) throw new Error('Isi komplain harus 5–1000 karakter setelah tanda |.')
  const data = await apiRequest('POST', '/api/v1/shopee-complain', { body: { id, message } })
  wallet.appendLog({ jid: m.sender, event: 'shopee_complain', detail: `Komplain Shopee ${id}`, reference: id, raw: data })
  return panel(conn, m, p, 'KOMPLAIN TERKIRIM', data?.message || 'Komplain terkirim, admin akan membalas di sini.', actionButtons(p, [['Riwayat Shopee', 'shoehistory', 'default'], ['Kembali', 'shopee', 'default']]))
}

async function showOtpwa(conn, m, p) {
  groupOnly(m)
  const data = await apiRequest('GET', '/api/v1/otpwa-services')
  if (data?.on === false) return replySafe(m, 'Layanan OTP via WhatsApp sedang maintenance.')
  const services = data?.services || []
  if (!services.length) return replySafe(m, 'Tidak ada layanan OTP WhatsApp yang tersedia.')
  const buttons = []
  for (const service of services.slice(0, 5)) {
    for (const offer of (service.offers || []).slice(0, 2)) {
      buttons.push(button(p, `${short(service.name, 18)} · ${idr(offer.price)} · stok ${offer.stock}`, `otpwabuy ${service.id} ${num(offer.price)}`))
      if (buttons.length >= 7) break
    }
    if (buttons.length >= 7) break
  }
  buttons.push(button(p, 'Refresh Katalog', 'otpwa'))
  buttons.push(button(p, 'Riwayat Order', 'otpwahistory'))
  buttons.push(button(p, 'Kembali', ''))
  const lines = services.slice(0, 30).map(s => `${s.id}. *${s.name}* · stok ${s.stock}\n   ${ (s.offers || []).map(o => `${idr(o.price)} (${o.stock})`).join(' / ')}`).join('\n\n')
  return panel(conn, m, p, 'OTP VIA WHATSAPP', `${lines}\n\nPilih salah satu penawaran harga.`, buttons)
}

async function buyOtpwa(conn, m, p, serviceId, priceText) {
  groupOnly(m)
  const service = String(serviceId || '')
  const price = num(priceText)
  if (!service || !price) throw new Error('Layanan/harga tidak valid.')
  const catalog = await apiRequest('GET', '/api/v1/otpwa-services')
  const found = (catalog?.services || []).find(s => String(s.id) === service)
  const offer = found?.offers?.find(o => num(o.price) === price)
  if (!found || !offer) throw new Error('Penawaran sudah berubah. Buka katalog ulang.')
  const purchase = await performPaidRequest(m, {
    category: 'otpwa', label: `OTP WhatsApp ${found.name}`,
    estimate: price, endpoint: '/api/v1/otpwa-buy',
    body: { service_id: service, price: String(price) },
    status: 'finding'
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: 'OTP WhatsApp', label: found.name, price: purchase.price, id: purchase.id, status: data.status })
  return panel(conn, m, p, 'ORDER OTP WHATSAPP', `ID: *${purchase.id}*\nAplikasi: *${data.app || found.name}*\nNomor: *${maskPhone(data.number || 'Sedang mencari nomor')}*\nStatus: *${data.status}*\nHarga: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*`, actionButtons(p, [
    ['Daftar Order', 'otpwahistory', 'default'],
    ['Minta Kode', `otpwacode ${enc(purchase.id)}`, 'default'],
    ['Batalkan', `otpwacancel ${enc(purchase.id)} changed_mind`, 'default']
  ]))
}

async function otpwaHistory(conn, m, p) {
  groupOnly(m)
  const rows = pickData(await apiRequest('GET', '/api/v1/otpwa-orders'))
  const ownIds = new Set(wallet.listOrders(m.sender, 100, 'otpwa').map(row => row.provider_id))
  const own = rows.filter(row => ownIds.has(String(row.id)))
  if (!own.length) return replySafe(m, 'Belum ada order OTP via WhatsApp.')
  for (const row of own) {
    const local = wallet.getOrder(row.id)
    if (!local) continue
    wallet.updateOrder(row.id, { number: row.number, otp: row.code, status: row.status, raw: sanitizeForDatabase(row) })
    if (['canceled', 'cancelled', 'refunded'].includes(String(row.status || '').toLowerCase())) {
      const amount = num(row.refunded) || local.price
      refundWallet(m, amount, `Refund OTPWA ${row.id}`, `refund:otpwa:${row.id}`)
    }
  }
  const buttons = own.slice(0, 7).map(row => button(p, `${statusIcon(row.status)} ${short(row.app, 24)} · ${maskPhone(row.number || '-')}`, `otpwacode ${enc(row.id)}`))
  buttons.push(button(p, 'Refresh', 'otpwa'))
  const text = own.map(row => `${statusIcon(row.status)} *${row.app}*\n   ID: ${row.id}\n   Nomor: ${maskPhone(row.number || '-')} · Kode: ${row.code || '—'}\n   Status: ${row.status}`).join('\n\n')
  return panel(conn, m, p, 'RIWAYAT OTP WHATSAPP', text, buttons)
}

async function otpwaCode(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'otpwa') throw new Error('Order OTP WhatsApp tidak ditemukan.')
  const data = await apiRequest('POST', '/api/v1/otpwa-code', { body: { id } })
  wallet.updateOrder(id, { number: data.number, otp: data.code, status: data.status, raw: sanitizeForDatabase(data) })
  return panel(conn, m, p, 'PERMINTAAN KODE OTPWA', `ID: *${id}*\nStatus: *${data.status}*\nRequest diterima: *${data.requested ? 'Ya' : 'Tidak'}*\nCek daftar order untuk kode yang masuk.`, actionButtons(p, [['Daftar Order', 'otpwahistory', 'default'], ['Batalkan', `otpwacancel ${enc(id)} changed_mind`, 'default']]))
}

async function otpwaCancel(conn, m, p, encodedId, reason) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'otpwa') throw new Error('Order OTP WhatsApp tidak ditemukan.')
  const allowed = ['registered', 'no_wa_option', 'changed_mind']
  if (!allowed.includes(reason)) reason = 'changed_mind'
  const data = await apiRequest('POST', '/api/v1/otpwa-cancel', { body: { id, reason } })
  wallet.updateOrder(id, { status: data.status || 'canceled', raw: data })
  if (['canceled', 'cancelled', 'refunded'].includes(String(data.status).toLowerCase())) {
    refundWallet(m, local.price, `Refund OTPWA ${id}`, `refund:otpwa:${id}`)
  }
  await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'OTP via WhatsApp', item: `Pembatalan ${local.label}`, price: local.price, orderId: id, status: data.status || 'canceled' })
  return panel(conn, m, p, 'ORDER OTPWA DIBATALKAN', `ID: *${id}*\nStatus: *${data.status}*\nSaldo lokal: *${idr(wallet.getUser(m.sender).balance)}*`, actionButtons(p, [['Riwayat OTPWA', 'otpwahistory', 'default'], ['Kembali', 'otpwa', 'default']]))
}

async function otpwaConfirm(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'otpwa') throw new Error('Order OTP WhatsApp tidak ditemukan.')
  const data = await apiRequest('POST', '/api/v1/otpwa-confirm', { body: { id } })
  wallet.updateOrder(id, { status: data.status || 'success', raw: data })
  return panel(conn, m, p, 'KODE DIKONFIRMASI', `ID: *${id}*\nStatus: *${data.status}*\nBisa konfirmasi ulang: *${data.can_confirm ? 'Ya' : 'Tidak'}*`, actionButtons(p, [['Riwayat', 'otpwahistory', 'default'], ['Kembali', 'otpwa', 'default']]))
}

async function showGames(conn, m, p) {
  groupOnly(m)
  const rows = pickData(await apiRequest('GET', '/api/v1/tp-games'))
  if (!rows.length) return replySafe(m, 'Katalog game sedang kosong.')
  const buttons = rows.slice(0, 7).map(item => button(p, `${short(item.game, 28)} · ${item.products} produk`, `gameproducts ${enc(item.game)} 1`))
  buttons.push(button(p, 'Riwayat Topup', 'gamehistory'))
  buttons.push(button(p, 'Kembali', ''))
  return panel(conn, m, p, 'TOPUP GAME', rows.slice(0, 30).map(item => `• *${item.game}* · ${item.products} produk${item.need_zone ? ' · perlu Zone ID' : ''}`).join('\n'), buttons)
}

async function gameProducts(conn, m, p, gameEncoded, page = 1) {
  groupOnly(m)
  const game = dec(gameEncoded)
  const rows = pickData(await apiRequest('GET', '/api/v1/tp-products', { query: { game } }))
  if (!rows.length) return replySafe(m, 'Produk game tidak ditemukan.')
  const current = parsePage(page)
  const items = pageSlice(rows, current)
  const buttons = items.map(item => button(p, `${short(item.name, 24)} · ${idr(item.price)}`, `gameprompt ${enc(item.code)} ${enc(item.name)} ${num(item.price)} ${item.need_zone ? 1 : 0} ${item.check_name ? 1 : 0} ${enc(game)}`))
  if (current > 1) buttons.push(button(p, '‹ Sebelumnya', `gameproducts ${gameEncoded} ${current - 1}`))
  if (current * PAGESIZE < rows.length) buttons.push(button(p, 'Berikutnya ›', `gameproducts ${gameEncoded} ${current + 1}`))
  buttons.push(button(p, 'Ganti Game', 'game'))
  const body = items.map(item => `${item.code}. *${item.name}*\n   ${idr(item.price)} · cek nama: ${item.check_name ? 'Ya' : 'Tidak'} · zone: ${item.need_zone ? 'Wajib' : 'Tidak'}`).join('\n\n')
  return panel(conn, m, p, `${game.toUpperCase()} · PRODUK`, body, buttons)
}

async function gamePrompt(conn, m, p, args) {
  groupOnly(m)
  const [code, name, price, needZone, checkName, gameEncoded] = args
  const game = dec(gameEncoded)
  const command = checkName === '1'
    ? `*${p}store gamecheck ${code} ID_PLAYER ${needZone === '1' ? 'ZONE_ID' : ''}*`
    : `*${p}store gameconfirm ${code} ID_PLAYER ${needZone === '1' ? 'ZONE_ID' : '-'} ${price} ${enc(name)}*`
  return panel(conn, m, p, 'DETAIL PRODUK GAME', `Game: *${game}*\nProduk: *${dec(name)}*\nHarga: *${idr(price)}*\nPerlu Zone ID: *${needZone === '1' ? 'Ya' : 'Tidak'}*\n\n${checkName === '1' ? 'Cek nama akun terlebih dahulu:' : 'Untuk konfirmasi pembelian:'}\n${command}\n\nGanti ID_PLAYER dan ZONE_ID dengan data akun kamu.`, actionButtons(p, [['Kembali ke produk', `gameproducts ${gameEncoded} 1`, 'default'], ['Riwayat Topup', 'gamehistory', 'default']]))
}

async function gameCheck(conn, m, p, args) {
  groupOnly(m)
  const [code, target, zone] = args
  if (!code || !target) throw new Error(`Format: ${p}store gamecheck <code> <target> [zone]`)
  const query = { code, target }
  if (zone && zone !== '-') query.zone = zone
  const data = await apiRequest('GET', '/api/v1/tp-check', { query })
  return panel(conn, m, p, 'CEK NAMA AKUN GAME', `ID tujuan: *${target}*\nNama akun: *${data.name || '-'}*\n\nPastikan nama akun sudah benar sebelum melakukan topup.`, actionButtons(p, [['Konfirmasi Topup', `gameconfirm ${code} ${target} ${zone || '-'} 0 ${enc(data.name || '')}`, 'default'], ['Kembali', 'game', 'default']]))
}

async function gameConfirm(conn, m, p, args) {
  groupOnly(m)
  const [code, target, zone, priceText, nameEncoded] = args
  const products = pickData(await apiRequest('GET', '/api/v1/tp-products'))
  const item = products.find(row => String(row.code) === String(code))
  if (!item) throw new Error('Kode produk game tidak tersedia lagi.')
  const finalZone = zone && zone !== '-' ? zone : ''
  const body = `Produk: *${item.game} · ${item.name}*\nTarget: *${target}*\nZone: *${finalZone || '-'}*\nNama akun: *${dec(nameEncoded) || 'Belum dicek'}*\nHarga: *${idr(item.price)}*\nSaldo: *${idr(getUser(m).balance)}*`
  return panel(conn, m, p, 'KONFIRMASI TOPUP GAME', body, actionButtons(p, [
    ['Ya, Topup Sekarang', `gamebuy ${enc(code)} ${enc(target)} ${enc(finalZone)} ${num(item.price)} ${enc(item.name)}`, 'default'],
    ['Batal', 'game', 'default']
  ]))
}

async function gameBuy(conn, m, p, args) {
  groupOnly(m)
  const code = dec(args[0])
  const target = dec(args[1])
  const zone = dec(args[2])
  const quote = num(args[3])
  const name = dec(args[4])
  const catalog = pickData(await apiRequest('GET', '/api/v1/tp-products'))
  const product = catalog.find(row => String(row.code) === String(code))
  if (!product) throw new Error('Produk topup sudah tidak tersedia.')
  const currentPrice = num(product.price)
  const body = { code, target }
  if (zone) body.zone = zone
  const purchase = await performPaidRequest(m, {
    category: 'game', label: product.name || name || code, estimate: currentPrice,
    endpoint: '/api/v1/tp-order', body, status: 'processing'
  })
  await sendPurchaseLog(conn, m, { category: 'Topup Game', label: name || code, price: purchase.price, id: purchase.id, status: purchase.result.status })
  return panel(conn, m, p, 'TOPUP GAME DIPROSES', `ID: *${purchase.id}*\nProduk: *${purchase.result.service || name || code}*\nStatus: *${purchase.result.status}*\nHarga: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*\n\nStatus final dan serial number dapat dicek di riwayat topup.`, actionButtons(p, [['Riwayat Topup', 'gamehistory', 'default'], ['Kembali', 'game', 'default']]))
}

async function gameHistory(conn, m, p) {
  groupOnly(m)
  const rows = wallet.listOrders(m.sender, 20, 'game')
  if (!rows.length) return replySafe(m, 'Belum ada riwayat topup game.')
  const body = rows.map((row, i) => `${i + 1}. ${statusIcon(row.status)} *${row.label}*\n   ID: ${row.provider_id} · ${idr(row.price)} · ${row.status}`).join('\n\n')
  const buttons = rows.slice(0, 7).map(row => button(p, `${statusIcon(row.status)} ${short(row.label, 30)}`, `gamestatus ${enc(row.provider_id)}`))
  buttons.push(button(p, 'Kembali', 'game'))
  return panel(conn, m, p, 'RIWAYAT TOPUP GAME', body, buttons)
}

async function gameStatus(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'game') throw new Error('Order game tidak ditemukan.')
  const rows = pickData(await apiRequest('GET', '/api/v1/tp-orders', { query: { limit: 100 } }))
  const data = rows.find(row => String(row.id) === id)
  if (!data) throw new Error('Order tidak ditemukan pada status provider.')
  wallet.updateOrder(id, { status: data.status, price: data.price ?? local.price, raw: sanitizeForDatabase(data) })
  if (String(data.status).toLowerCase() === 'refunded') {
    refundWallet(m, num(data.refunded) || local.price, `Refund topup game ${id}`, `refund:game:${id}`)
    if (local.status !== data.status) wallet.appendLog({ jid: m.sender, event: 'game_refund', detail: `Refund topup game ${id}`, amount: num(data.refunded) || local.price, reference: id })
    if (local.status !== data.status) await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'Topup Game', item: `Refund ${local.label}`, price: num(data.refunded) || local.price, orderId: id, status: data.status })
  }
  return panel(conn, m, p, 'STATUS TOPUP GAME', `ID: *${id}*\nStatus: *${data.status}*\nHarga: *${idr(data.price ?? local.price)}*\nRefund: *${idr(data.refunded)}*\nSerial number/data: *${data.data || 'Belum tersedia'}*\nPesan: ${data.message || '-'}`, actionButtons(p, [['Refresh', `gamestatus ${enc(id)}`, 'default'], ['Riwayat', 'gamehistory', 'default']]))
}

async function showPanelProducts(conn, m, p) {
  groupOnly(m)
  const rows = pickData(await apiRequest('GET', '/api/v1/panel-products'))
  if (!rows.length) return replySafe(m, 'Paket panel sedang tidak tersedia.')
  const buttons = rows.slice(0, 7).map(item => button(p,
    `${item.name} · ${idr(item.price)}`,
    `panelprompt ${enc(item.productId)} ${enc(item.name)} ${num(item.price)}`))
  buttons.push(button(p, 'Riwayat Panel', 'panelhistory'))
  buttons.push(button(p, 'Kembali', ''))
  const body = rows.slice(0, 30).map(item => `• *${item.name}* · RAM ${item.memory} MB · Disk ${item.disk} MB · CPU ${item.cpu}%\n  Beli ${idr(item.price)} · perpanjang ${idr(item.renew_price)}`).join('\n\n')
  return panel(conn, m, p, 'PAKET PANEL PTERODACTYL', body, buttons)
}

async function panelPrompt(conn, m, p, productEncoded, nameEncoded, priceText) {
  groupOnly(m)
  const product = dec(productEncoded)
  const name = dec(nameEncoded)
  const price = num(priceText)
  return panel(conn, m, p, 'FORM PEMBELIAN PANEL', [
    `Paket: *${name}*`, `Harga: *${idr(price)}*`, `Saldo: *${idr(getUser(m).balance)}*`,
    '', 'Isi username, email, dan password khusus untuk panel ini. Perintah dikirim di grup dan dapat terbaca anggota lain:',
    `*${p}store panelcreate ${enc(product)} USERNAME EMAIL PASSWORD*`,
    '', 'Username 3–20 karakter (huruf, angka, underscore). Password minimal 8 karakter. Gunakan password unik, jangan pernah memakai password akun penting. Pesan command termasuk password akan terlihat di grup.'
  ].join('\n'), actionButtons(p, [['Kembali ke paket', 'panel', 'default'], ['Riwayat Panel', 'panelhistory', 'default']]))
}

async function panelCreate(conn, m, p, args) {
  groupOnly(m)
  const [productEncoded, username, email, password] = args
  const product_id = dec(productEncoded)
  if (!product_id || !username || !email || !password) throw new Error(`Format: ${p}store panelcreate <product64> <username> <email> <password>`)
  if (!/^[a-z0-9_]{3,20}$/i.test(username)) throw new Error('Username harus 3–20 karakter: huruf, angka, underscore.')
  if (password.length < 8) throw new Error('Password minimal 8 karakter.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email tidak valid.')
  const products = pickData(await apiRequest('GET', '/api/v1/panel-products'))
  const item = products.find(row => String(row.productId) === product_id)
  if (!item) throw new Error('Paket panel tidak ditemukan. Buka daftar paket ulang.')
  const purchase = await performPaidRequest(m, {
    category: 'panel', label: `Panel ${item.name}`,
    estimate: item.price, endpoint: '/api/v1/panel-order',
    body: { product_id, username, email, password }, status: 'success'
  })
  const data = purchase.result
  await sendPurchaseLog(conn, m, { category: 'Panel', label: `Panel ${item.name}`, price: purchase.price, id: purchase.id, status: data.status })
  const server = data.server || {}
  return panel(conn, m, p, 'PANEL BERHASIL DIBUAT', [
    `Order ID: *${purchase.id}*`, `Paket: *${data.product || item.name}*`,
    `Username: *${server.username || data.username || username}*`,
    `Password: *${server.password || password}*`,
    `Login URL: ${server.login_url || server.panel_url || '-'}`,
    `Garansi: ${data.warranty_link || '-'}`, `Harga: *${idr(purchase.price)}*`,
    `Saldo: *${idr(purchase.balance)}*`, '',
    'Simpan detail panel. Jangan bagikan kredensial kepada orang lain.'
  ].join('\n'), actionButtons(p, [['Riwayat Panel', 'panelhistory', 'default'], ['Kembali', 'panel', 'default']]))
}

async function panelHistory(conn, m, p) {
  groupOnly(m)
  const rows = wallet.listOrders(m.sender, 50).filter(row => ['panel', 'panel-renew'].includes(row.category)).slice(0, 20)
  if (!rows.length) return replySafe(m, 'Belum ada pembelian panel.')
  const localIds = new Set(rows.filter(row => row.category === 'panel').map(row => row.provider_id))
  const providerRows = pickData(await apiRequest('GET', '/api/v1/panel-orders', { query: { limit: 50 } }).catch(() => []))
  const statusById = new Map(providerRows.filter(row => localIds.has(String(row.id))).map(row => [String(row.id), row]))
  for (const row of rows) {
    const update = statusById.get(row.provider_id)
    if (update) wallet.updateOrder(row.provider_id, { status: update.status, raw: { status: update.status, product: update.product, renewable: update.renewable } })
  }
  const buttons = rows.filter(row => row.category === 'panel').slice(0, 6).map(row => button(p, `${statusIcon(statusById.get(row.provider_id)?.status || row.status)} ${short(row.label, 24)} · ${idr(row.price)}`, `paneldetail ${enc(row.provider_id)}`))
  buttons.push(button(p, 'Kembali', 'panel'))
  return panel(conn, m, p, 'RIWAYAT PANEL', rows.map((r, i) => {
    const live = statusById.get(r.provider_id)
    return `${i + 1}. ${r.label}\n   ID: ${r.provider_id} · ${live?.status || r.status} · ${idr(live?.price ?? r.price)}`
  }).join('\n\n'), buttons)
}

async function panelDetail(conn, m, p, encodedId) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'panel') throw new Error('Order panel tidak ditemukan.')
  const data = await apiRequest('GET', '/api/v1/panel-order', { query: { id } })
  wallet.updateOrder(id, { status: data.status, price: data.price ?? local.price, raw: sanitizeForDatabase({ id: data.id, status: data.status, product: data.product, username: data.username }) })
  if (String(data.status || '').toLowerCase() === 'refunded') {
    refundWallet(m, num(data.refunded) || local.price, `Refund panel ${id}`, `refund:panel:${id}`)
    if (local.status !== data.status) wallet.appendLog({ jid: m.sender, event: 'panel_refund', detail: `Refund panel ${id}`, amount: num(data.refunded) || local.price, reference: id })
    if (local.status !== data.status) await notifyStoreLog(conn, { buyer: m.sender.split('@')[0], buyerName: safeUserName(m), type: 'Panel Pterodactyl', item: `Refund ${local.label}`, price: num(data.refunded) || local.price, orderId: id, status: data.status })
  }
  return panel(conn, m, p, 'DETAIL ORDER PANEL', `ID: *${id}*\nStatus: *${data.status}*\nProduk: *${data.product || local.label}*\nUsername: *${data.server?.username || data.username || '-'}*\nPassword: *${data.server?.password || 'Tidak tersedia'}*\nEmail: *${data.email || '-'}*\nLogin URL: ${data.server?.login_url || data.server?.panel_url || '-'}\nHarga: *${idr(data.price ?? local.price)}*\nRenewable: *${data.renewable ? 'Ya' : 'Tidak'}*\n\nJangan bagikan kredensial panel kepada pihak lain.`, actionButtons(p, [
    ['Perpanjang Panel', `panelrenewhint ${enc(id)}`, 'default'],
    ['Riwayat Panel', 'panelhistory', 'default']
  ]))
}

async function panelRenewHint(conn, m, p, encodedId) {
  groupOnly(m)
  const id = dec(encodedId)
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'panel') throw new Error('Order panel tidak ditemukan.')
  const [detail, rows] = await Promise.all([
    apiRequest('GET', '/api/v1/panel-order', { query: { id } }),
    apiRequest('GET', '/api/v1/panel-products')
  ])
  if (!detail.renewable) throw new Error('Panel ini tidak dapat diperpanjang.')
  const products = pickData(rows)
  const productName = String(detail.product || local.label || '')
  const item = products.find(row => productName.toLowerCase().includes(String(row.name).toLowerCase()))
  if (!item) throw new Error('Harga renewal paket ini tidak dapat dipetakan dari katalog. Hubungi admin sebelum perpanjang.')
  const price = num(item.renew_price)
  return panel(conn, m, p, 'KONFIRMASI PERPANJANG PANEL', [
    `Panel: *${productName}*`, `Order ID: *${id}*`,
    `Harga renewal: *${idr(price)}*`, `Saldo kamu: *${idr(getUser(m).balance)}*`,
    '', 'Harga dihitung dari paket pada katalog provider. Tekan konfirmasi untuk memperpanjang.'
  ].join('\n'), actionButtons(p, [
    ['Konfirmasi Perpanjang', `panelrenew ${enc(id)} ${price}`, 'default'],
    ['Kembali ke Detail', `paneldetail ${enc(id)}`, 'default']
  ]))
}

async function panelRenew(conn, m, p, encodedId, priceText) {
  groupOnly(m)
  const id = requireId(dec(encodedId), 'ID order')
  const local = wallet.getOrder(id)
  if (!local || local.jid !== m.sender || local.category !== 'panel') throw new Error('Order panel tidak ditemukan.')
  const [detail, rows] = await Promise.all([
    apiRequest('GET', '/api/v1/panel-order', { query: { id } }),
    apiRequest('GET', '/api/v1/panel-products')
  ])
  if (!detail.renewable) throw new Error('Panel ini tidak dapat diperpanjang.')
  const productName = String(detail.product || local.label || '')
  const item = pickData(rows).find(row => productName.toLowerCase().includes(String(row.name).toLowerCase()))
  if (!item) throw new Error('Harga renewal paket tidak ditemukan.')
  const price = num(item.renew_price)
  if (num(priceText) !== price) throw new Error('Harga berubah. Buka konfirmasi perpanjang lagi.')
  const purchase = await performPaidRequest(m, {
    category: 'panel-renew', label: `Perpanjang ${local.label}`,
    estimate: price, endpoint: '/api/v1/panel-renew', body: { id }, status: 'success'
  })
  await sendPurchaseLog(conn, m, { category: 'Panel Renewal', label: local.label, price: purchase.price, id: purchase.id })
  return panel(conn, m, p, 'PANEL BERHASIL DIPERPANJANG', `Renewal ID: *${purchase.id}*\nPanel ID: *${id}*\nHarga: *${idr(purchase.price)}*\nSaldo: *${idr(purchase.balance)}*`, actionButtons(p, [['Detail Panel', `paneldetail ${enc(id)}`, 'default'], ['Riwayat Panel', 'panelhistory', 'default']]))
}

async function showHistory(conn, m, p, category = '') {
  groupOnly(m)
  let rows = wallet.listOrders(m.sender, 100, category)
  if (category === 'otp' && rows.length) {
    const ownedIds = new Set(rows.map(row => row.provider_id))
    const remote = pickData(await apiRequest('GET', '/api/v1/history', { query: { limit: 100 } }).catch(() => []))
    for (const item of remote) {
      const id = String(item.id || '')
      if (!ownedIds.has(id)) continue
      const local = wallet.getOrder(id)
      if (!local || local.jid !== m.sender) continue
      wallet.updateOrder(id, { number: item.number, otp: item.otp, status: item.status, price: item.price ?? local.price, raw: { ...local.raw, ...sanitizeForDatabase(item) } })
      if (['failed', 'refunded', 'cancelled', 'canceled'].includes(String(item.status || '').toLowerCase())) {
        refundWallet(m, num(item.refunded) || local.price, `Refund OTP ${id}`, `refund:otp:${id}`)
      }
    }
    rows = wallet.listOrders(m.sender, 25, category)
  } else {
    rows = rows.slice(0, 25)
  }
  if (!rows.length) return replySafe(m, 'Belum ada riwayat transaksi pada kategori ini.')
  const body = rows.map((row, i) => `${i + 1}. ${statusIcon(row.status)} *${short(row.label, 48)}*\n   Kategori: ${row.category} · ${row.status}\n   Harga: ${idr(row.price)} · ${formatTime(row.created_at)}\n   ID: ${row.provider_id}`).join('\n\n')
  const buttons = [
    ['Semua', 'history', 'default'], ['OTP', 'history otp', 'default'],
    ['SMM', 'history smm', 'default'], ['Shopee', 'history shopee', 'default'],
    ['Game', 'history game', 'default'], ['Panel', 'history panel', 'default'],
    ['Kembali', '', 'default']
  ].map(([label, route, icon]) => button(p, label, route, icon))
  return panel(conn, m, p, 'RIWAYAT TRANSAKSI', body, buttons)
}

async function showOwnerLogs(conn, m, p, isOwner, amount = 30) {
  checkOwner(isOwner, m)
  const rows = wallet.getLogs(Math.min(100, Number(amount) || 30))
  if (!rows.length) return replySafe(m, 'Log transaksi masih kosong.')
  const body = rows.map((row, i) => `${i + 1}. *${row.event}* · ${idr(row.amount)}\n   User: ${row.jid ? `${maskPhone(String(row.jid).split('@')[0])}@masked` : '-'}\n   ${row.detail}\n   Ref: ${row.reference || '-'}\n   ${formatTime(row.created_at)}`).join('\n\n')
  return panel(conn, m, p, 'ELYRA STORE · LIVE LOG', body, actionButtons(p, [['Refresh Log', 'logs 30', 'default'], ['Statistik', 'stats', 'default'], ['Export JSON', 'logfile', 'default']]))
}

async function showOwnerStats(conn, m, p, isOwner) {
  checkOwner(isOwner, m)
  const stats = wallet.getWalletStats()
  const balance = await apiRequest('GET', '/api/v1/account').catch(error => ({ error: error.message }))
  return panel(conn, m, p, 'STORE DASHBOARD · ADMIN', [
    `Total customer: *${stats.users}*`, `Saldo wallet customer: *${idr(stats.wallet_balance)}*`,
    `Total transaksi berhasil: *${stats.total_orders}*`, `Total pengeluaran lokal: *${idr(stats.total_spent)}*`,
    '', `Saldo API provider: *${balance.error ? balance.error : idr(balance.balance)}*`,
    '', 'Saldo API provider merupakan saldo akun API key yang dipakai bersama oleh semua order.'
  ].join('\n'), actionButtons(p, [
    ['Live Log', 'logs 30', 'default'], ['Provider Orders', 'providerorders', 'default'],
    ['Provider History', 'providerhistory', 'default'], ['Provider Deposits', 'providerdeposits', 'default'],
    ['Membership API', 'membership', 'default'], ['Leaderboard', 'leaderboard all', 'default'], ['Kembali', 'home', 'default']
  ]))
}

async function exportLogs(conn, m, p, isOwner) {
  checkOwner(isOwner, m)
  const logs = wallet.getLogs(200).map(row => ({ ...row, jid: row.jid ? `${maskPhone(String(row.jid).split('@')[0])}@masked` : '' }))
  const buffer = Buffer.from(maskSensitiveText(JSON.stringify(logs, null, 2)))
  return conn.sendMessage(m.chat, { document: buffer, mimetype: 'application/json', fileName: 'elyra-store-logs.json', caption: 'ELYRA STORE · Log transaksi lokal' }, { quoted: m })
}

async function ownerCredit(conn, m, p, text, isOwner) {
  checkOwner(isOwner, m)
  const mentions = conn.parseMention?.(text) || []
  const beforeReason = String(text || '').split('|')[0].trim()
  const target = mentions[0] || (beforeReason.match(/\d{8,16}/)?.[0] ? `${beforeReason.match(/\d{8,16}/)[0]}@s.whatsapp.net` : '')
  const amountMatch = beforeReason.match(/(?:^|\s)(\d{1,12})\s*$/)
  const amount = amountMatch ? Number(amountMatch[1]) : 0
  if (!target || !amount) throw new Error(`Format: ${p}store credit @user 10000 | alasan`)
  wallet.ensureUser(target, '')
  const reason = text.split('|').slice(1).join('|').trim() || 'Penyesuaian saldo oleh admin'
  const result = wallet.adjustBalance(target, amount, {
    type: 'admin_credit', description: reason, reference: createWalletRef('admin-credit'), allowNegative: true
  })
  wallet.appendLog({ jid: target, event: 'admin_credit', detail: reason, amount, reference: target })
  await notifyStoreLog(conn, {
    buyer: target.split('@')[0], buyerName: 'Customer', type: 'Wallet Credit',
    item: reason || 'Kredit manual oleh admin', price: amount,
    orderId: `wallet:${maskPhone(target.split('@')[0])}`, status: 'berhasil',
    detail: `Saldo lokal diperbarui menjadi ${idr(result.balance)}`
  })
  return replySafe(m, `Saldo ${maskPhone(target.split('@')[0])} berhasil ditambah ${idr(amount)}. Saldo baru ${idr(result.balance)}.`)
}

async function providerOrders(conn, m, p, isOwner, endpoint = 'orders') {
  checkOwner(isOwner, m)
  let rows = []
  if (endpoint === 'orders') rows = pickData(await apiRequest('GET', '/api/v1/orders'))
  else if (endpoint === 'history') rows = pickData(await apiRequest('GET', '/api/v1/history', { query: { limit: 50 } }))
  else if (endpoint === 'deposits') rows = pickData(await apiRequest('GET', '/api/v1/deposit/history', { query: { limit: 50 } }))
  else if (endpoint === 'panels') rows = pickData(await apiRequest('GET', '/api/v1/panel-orders', { query: { limit: 50 } }))
  if (!rows.length) return replySafe(m, 'Tidak ada data provider untuk endpoint tersebut.')
  const body = rows.slice(0, 25).map((row, i) => {
    const id = row.id || row.order_id || '-'
    const label = row.service || row.service_name || row.type || row.nominal || 'Order'
    return `${i + 1}. ${statusIcon(row.status)} *${short(label, 36)}*\n   ID: ${id}\n   ${row.number ? `Nomor: ${maskPhone(row.number)} · ` : ''}${row.otp ? `OTP: ${row.otp} · ` : ''}${idr(row.price ?? row.nominal)} · ${row.status || '-'}\n   ${formatTime(row.created_at)}`
  }).join('\n\n')
  return panel(conn, m, p, `PROVIDER ${endpoint.toUpperCase()} · ADMIN`, body, actionButtons(p, [
    ['Refresh', `provider${endpoint}`, 'default'], ['Live Log Lokal', 'logs 30', 'default'], ['Kembali', 'stats', 'default']
  ]))
}

async function showRules(conn, m, p) {
  return panel(conn, m, p, 'ATURAN TRANSAKSI', [
    '1. Gunakan layanan hanya untuk akun dan nomor yang kamu miliki atau berhak kelola.',
    '2. Seluruh transaksi dilakukan melalui API Elyra Store dengan API key server.',
    '3. Wallet WhatsApp disimpan lokal di database/otp.sqlite.',
    '4. Deposit dikreditkan setelah status provider terverifikasi berhasil dan hanya satu kali.',
    '5. Jika request provider gagal, sistem mencoba mengembalikan saldo lokal.',
    '6. Nomor dan OTP selalu disamarkan pada grup; password akun tidak ditampilkan di grup.',
    '7. Jangan membagikan API key atau kredensial akun kepada pihak lain.',
    '8. Status transaksi provider tetap menjadi acuan hasil akhir.'
  ].join('\n'), actionButtons(p, [['Kembali ke Store', '', 'default']]))
}

const handler = async (m, { conn, args = [], text = '', usedPrefix, isOwner }) => {
  const p = pfx(usedPrefix)
  m._storePrefix = p
  if (!(m?.isGroup || String(m?.chat || '').endsWith('@g.us'))) return
  try {
    groupOnly(m)
    storeConfig()
    const action = String(args[0] || 'home').toLowerCase()
    const rest = args.slice(1)
    const restText = rest.join(' ').trim()

    switch (action) {
      case 'home': case 'menu': case '':
        return showHome(conn, m, p)
      case 'account': case 'akun': case 'saldo':
        return showAccount(conn, m, p)
      case 'membership':
        return showMembership(conn, m, p, isOwner)
      case 'leaderboard':
        return showLeaderboard(conn, m, p, rest[0] || 'all')
      case 'deposit':
        return showDeposit(conn, m, p, rest[0])
      case 'depositcreate':
        return showDeposit(conn, m, p, rest[0])
      case 'depositstatus':
        return depositStatus(conn, m, p, rest[0])
      case 'depositcancel':
        return cancelDeposit(conn, m, p, rest[0])
      case 'deposithistory':
        return depositHistory(conn, m, p)
      case 'otp': case 'otpserver':
        return showOtpServers(conn, m, p)
      case 'countries':
        return showCountries(conn, m, p, rest[0], rest[1])
      case 'services':
        return showServices(conn, m, p, rest[0], rest[1], rest[2])
      case 'otpconfirm':
        return confirmOtp(conn, m, p, rest)
      case 'otpbuy':
        return buyOtp(conn, m, p, rest)
      case 'otpdetail': case 'otpstatus':
        return otpDetail(conn, m, p, rest[0])
      case 'otpcancel':
        return cancelOtp(conn, m, p, rest[0])
      case 'otpresend':
        return resendOtp(conn, m, p, rest[0])
      case 'otpreactivate':
        return reactivateOtp(conn, m, p, rest[0])
      case 'otpcode':
        return requestServer8Code(conn, m, p, rest[0])
      case 'operators':
        return showOperators(conn, m, p, rest[0], rest[1], rest[2], rest[3])
      case 'multihint':
      case 'multi':
        return showMultiHint(conn, m, p)
      case 'multibuy':
        return multiBuy(conn, m, p, rest[0])
      case 'mail':
        return showMail(conn, m, p)
      case 'maildomainhint':
        return mailDomainHint(conn, m, p, rest[0])
      case 'maildomains':
        return mailDomainHint(conn, m, p, rest[0])
      case 'mailbuy':
        return buyMail(conn, m, p, rest)
      case 'gmailstock':
        return gmailStock(conn, m, p)
      case 'gmailbuy':
        return gmailBuy(conn, m, p, rest[0], rest[1])
      case 'mailhistory':
        return mailHistory(conn, m, p)
      case 'smm':
        return showSmm(conn, m, p)
      case 'smmservices':
        return smmServices(conn, m, p, rest[0], rest[1], rest[2])
      case 'smmprompt':
        return smmPrompt(conn, m, p, rest)
      case 'smmorder':
        return smmBuy(conn, m, p, rest, text)
      case 'smmhistory':
        return smmHistory(conn, m, p)
      case 'smmstatus':
        return smmStatus(conn, m, p, rest[0])
      case 'ready':
        return showReady(conn, m, p)
      case 'readycountries':
        return showReadyCountries(conn, m, p, rest[0])
      case 'readybuy':
        return readyBuy(conn, m, p, rest[0], rest[1], rest[2])
      case 'readystatus':
        return readyStatus(conn, m, p, rest[0])
      case 'shopee':
        return showShopee(conn, m, p)
      case 'shoebuy':
        return buyShopee(conn, m, p, rest[0], rest[1])
      case 'shoecode':
        return shopeeCode(conn, m, p, rest[0])
      case 'shoehistory':
        return shopeeHistory(conn, m, p)
      case 'shoecomplainhint':
        return shopeeComplainHint(conn, m, p, rest[0])
      case 'shoecomplain':
        return shopeeComplain(conn, m, p, rest[0], text)
      case 'otpwa':
        return showOtpwa(conn, m, p)
      case 'otpwabuy':
        return buyOtpwa(conn, m, p, rest[0], rest[1])
      case 'otpwahistory':
        return otpwaHistory(conn, m, p)
      case 'otpwacode':
        return otpwaCode(conn, m, p, rest[0])
      case 'otpwacancel':
        return otpwaCancel(conn, m, p, rest[0], rest[1])
      case 'otpwaconfirm':
        return otpwaConfirm(conn, m, p, rest[0])
      case 'game':
        return showGames(conn, m, p)
      case 'gameproducts':
        return gameProducts(conn, m, p, rest[0], rest[1])
      case 'gameprompt':
        return gamePrompt(conn, m, p, rest)
      case 'gamecheck':
        return gameCheck(conn, m, p, rest)
      case 'gameconfirm':
        return gameConfirm(conn, m, p, rest)
      case 'gamebuy':
        return gameBuy(conn, m, p, rest)
      case 'gamehistory':
        return gameHistory(conn, m, p)
      case 'gamestatus':
        return gameStatus(conn, m, p, rest[0])
      case 'panel':
        return showPanelProducts(conn, m, p)
      case 'panelprompt':
        return panelPrompt(conn, m, p, rest[0], rest[1], rest[2])
      case 'panelcreate':
        return panelCreate(conn, m, p, rest)
      case 'panelhistory':
        return panelHistory(conn, m, p)
      case 'paneldetail':
        return panelDetail(conn, m, p, rest[0])
      case 'panelrenewhint':
        return panelRenewHint(conn, m, p, rest[0])
      case 'panelrenew':
        return panelRenew(conn, m, p, rest[0], rest[1])
      case 'history':
        return showHistory(conn, m, p, rest[0] || '')
      case 'providerorders':
        return providerOrders(conn, m, p, isOwner, 'orders')
      case 'providerhistory':
        return providerOrders(conn, m, p, isOwner, 'history')
      case 'providerdeposits':
        return providerOrders(conn, m, p, isOwner, 'deposits')
      case 'providerpanels':
        return providerOrders(conn, m, p, isOwner, 'panels')
      case 'logs':
        return showOwnerLogs(conn, m, p, isOwner, rest[0])
      case 'stats':
        return showOwnerStats(conn, m, p, isOwner)
      case 'logfile':
        return exportLogs(conn, m, p, isOwner)
      case 'credit':
        return ownerCredit(conn, m, p, text, isOwner)
      case 'rules':
        return showRules(conn, m, p)
      case 'help':
        return replySafe(m, [
          '*ELYRA STORE COMMANDS*',
          `${p}store — menu utama`,
          `${p}store account — akun dan saldo`,
          `${p}store deposit 10000 — buat QRIS`,
          `${p}store otp — katalog nomor OTP`,
          `${p}store mail — email & Gmail`,
          `${p}store smm — layanan sosial media`,
          `${p}store ready — Telegram/WhatsApp siap pakai`,
          `${p}store shopee — akun Shopee`,
          `${p}store otpwa — OTP via WhatsApp`,
          `${p}store game — topup game`,
          `${p}store panel — panel Pterodactyl`,
          `${p}store history — riwayat transaksi`,
          `${p}store rules — aturan transaksi`,
          '', 'Admin: store logs | store stats | store credit @user 10000 | store membership | store providerorders | store providerhistory | store providerdeposits | store providerpanels'
        ].join('\n'))
      default:
        return replySafe(m, `Submenu tidak dikenal. Gunakan *${p}store* untuk membuka menu atau *${p}store help* untuk daftar command.`)
    }
  } catch (error) {
    console.error('[ELYRA STORE]', error?.stack || error)
    return replySafe(m, `⚠️ *ELYRA STORE*\n${error?.message || 'Terjadi kesalahan saat memproses permintaan.'}`)
  }
}

handler.help = ['store', 'nokos']
handler.tags = ['store']
handler.command = /^(store|nokos)$/i
handler.limit = false
handler.exp = 0

export default handler
