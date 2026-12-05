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

import { randomUUID } from 'node:crypto'
import * as wallet from '../../database/otp_db.js'

export { wallet }

export function storeConfig() {
  const cfg = global.elyraStore || {}
  const baseUrl = String(cfg.baseUrl || 'https://www.elyrastore.web.id').replace(/\/+$/, '')
  const apiKey = String(cfg.apiKey || '').trim()
  if (!apiKey) throw new Error('API key ELYRA STORE belum diisi. Ambil API key sendiri di dashboard https://www.elyrastore.web.id (daftar/login lalu buat API key), kemudian isi global.elyraStore.apiKey di config.js.')
  return { ...cfg, baseUrl, apiKey, footer: cfg.footer || '© 2026 ELYRA STORE · Elyrine' }
}

export function idr(value) {
  const n = Number(value) || 0
  return 'Rp' + Math.round(n).toLocaleString('id-ID')
}

export function enc(value) {
  return Buffer.from(String(value ?? ''), 'utf8').toString('base64url') || '_'
}

export function dec(value) {
  if (!value || value === '_') return ''
  try { return Buffer.from(String(value), 'base64url').toString('utf8') } catch { return '' }
}

export function makeKey() {
  return randomUUID()
}

export async function apiRequest(method, endpoint, { query, body, idempotencyKey } = {}) {
  const cfg = storeConfig()
  const url = new URL(cfg.baseUrl + (endpoint.startsWith('/') ? endpoint : `/${endpoint}`))
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }
  }

  const verb = String(method || 'GET').toUpperCase()
  const headers = { Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey)
  const serializedBody = body === undefined ? undefined : JSON.stringify(body)
  let lastError

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: verb,
        headers,
        body: serializedBody,
        signal: AbortSignal.timeout(Number(cfg.timeoutMs) || 25000)
      })
      const text = await response.text()
      let payload
      try { payload = text ? JSON.parse(text) : {} }
      catch { throw new Error(`Respons Elyra Store bukan JSON (HTTP ${response.status}).`) }

      if (!response.ok || payload?.success === false) {
        const detail = payload?.error?.message || payload?.message || `HTTP ${response.status}`
        const code = payload?.error?.code ? ` [${payload.error.code}]` : ''
        const error = new Error(`${detail}${code}`)
        if (attempt === 0 && idempotencyKey && response.status >= 500) {
          lastError = error
          await new Promise(resolve => setTimeout(resolve, 650))
          continue
        }
        throw error
      }
      return payload?.data !== undefined ? payload.data : payload
    } catch (error) {
      lastError = error
      const retryable = /fetch failed|timeout|network|socket|ECONN|ETIMEDOUT|EAI_AGAIN/i.test(String(error?.message || error))
      if (attempt === 0 && idempotencyKey && retryable) {
        await new Promise(resolve => setTimeout(resolve, 650))
        continue
      }
      break
    }
  }
  throw new Error(`Tidak dapat menyelesaikan request ke Elyra Store: ${lastError?.message || 'network error'}`)
}

export function getPrefix(usedPrefix) {
  if (typeof usedPrefix === 'string' && usedPrefix) return usedPrefix
  return '.'
}

export function maskPhone(value) {
  const original = String(value ?? '').trim()
  const digits = original.replace(/\D/g, '')
  if (digits.length < 8) return original || '-'

  const visibleTail = digits.length >= 4 ? digits.slice(-4, -2) : digits.slice(-2)
  return `${digits.slice(0, 5)}----${visibleTail}--`
}

export function maskOtp(value) {
  const raw = String(value ?? '').trim()
  if (!/^\d{3,12}$/.test(raw)) return raw || '-'
  return `${'•'.repeat(Math.max(2, raw.length - 2))}${raw.slice(-2)}`
}

export function maskName(value) {
  const raw = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!raw || raw === 'Customer') return 'Customer'
  return `${[...raw].slice(0, 2).join('')}••••`
}

export function maskId(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw === '-') return '-'
  if (raw.length <= 8) return `${raw.slice(0, 1)}••••`
  return `${raw.slice(0, 4)}••••••${raw.slice(-3)}`
}

export function maskItem(value) {
  const raw = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!raw || raw === '-') return '-'
  const first = raw.split(' ')[0]
  return `${first.slice(0, 12)} ••••`
}

export function maskDetail(value) {
  return String(value ?? '')
    .replace(/Rp\s?[\d.,]+/gi, 'Rp•••')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{20,}\b/gi, '••••')
}

/** Redact personal phone numbers and OTP codes before any group/channel output. */
export function maskSensitiveText(value) {
  let text = String(value ?? '')

  text = text.replace(
    /((?:OTP|Kode(?:\s+(?:verifikasi|OTP))?|Code|Verification\s+code)\s*[:=]\s*\*?)(\d{3,12})(\*?)/gi,
    (_match, prefix, code, suffix) => `${prefix}${maskOtp(code)}${suffix}`
  )

  text = text.replace(/(?<![\dA-Za-z])(?:\+?62|0)\d{8,13}(?!\d)/g, match => maskPhone(match))

  if (!global.elyraStore?.allowPasswordInGroup) {
    text = text.replace(
      /(\b(?:password|passwd|kata\s+sandi)\s*[:=]\s*\*?)([^\n*]+)(\*?)/gi,
      (_match, prefix, _secret, suffix) => `${prefix}[disembunyikan di grup]${suffix}`
    )
  }
  return text
}

export async function sendButtons(conn, m, { title = 'ELYRA STORE', body = '', buttons = [], footer } = {}) {
  const p = getPrefix(m._storePrefix)
  const safeTitle = maskSensitiveText(title)
  const safeBody = maskSensitiveText(body)
  const safeFooter = maskSensitiveText(footer || storeConfig().footer)
  const valid = buttons.filter(b => b && b.text && b.id).slice(0, 10)
  const content = [`*${safeTitle}*`, '', safeBody].filter(Boolean).join('\n')
  if (!valid.length) return conn.sendMessage(m.chat, { text: `${content}\n\n${safeFooter}` }, { quoted: m })

  try {
    return await conn.sendMessage(m.chat, {
      text: content,
      footer: safeFooter,
      optionText: 'Pilih tindakan',
      optionTitle: 'ELYRA STORE',
      nativeFlow: valid.map(button => ({
        text: maskSensitiveText(String(button.text).slice(0, 40)),
        id: button.id.startsWith(p) ? button.id : `${p}${button.id}`,
        icon: button.icon || 'default'
      }))
    }, { quoted: m })
  } catch (error) {
    console.error('[ELYRA STORE] nativeFlow gagal:', error?.message || error)
    const fallback = valid.map((button, index) => `${index + 1}. ${maskSensitiveText(button.text)}\n   ${button.id}`).join('\n')
    return conn.sendMessage(m.chat, {
      text: `${content}\n\n${fallback}\n\n${safeFooter}`
    }, { quoted: m })
  }
}

export function groupOnly(m) {
  if (!(m?.isGroup || String(m?.chat || '').endsWith('@g.us'))) {
    throw new Error('ELYRA STORE hanya dapat digunakan di grup. Tambahkan bot ke grup lalu jalankan perintah di sana.')
  }
}

export function isStoreAdmin(m, isOwner = false) {
  if (isOwner || m.fromMe) return true
  const digits = String(m.sender || '').replace(/\D/g, '')
  return (global.elyraStore?.adminNumbers || []).some(number => String(number).replace(/\D/g, '') === digits)
}

function normalizeJid(value, suffix) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (raw.includes('@')) return raw
  const digits = raw.replace(/\D/g, '')
  return digits ? `${digits}${suffix}` : ''
}

export async function notifyStoreLog(conn, { buyer, buyerName, type, item, price, orderId, status = 'success', detail = '' }) {
  const cfg = global.elyraStore || {}
  const text = maskSensitiveText([
    '୨ৎ *ELYRA STORE · LIVE TRANSACTION*',
    '',
    `Pembeli : ${maskName(buyerName)}`,
    `WhatsApp : ${maskPhone(buyer || '')}`,
    `Kategori : ${type || '-'}`,
    `Produk : ${maskItem(item)}`,
    `Total : ${idr(price)}`,
    `Status : ${status}`,
    `Order ID : ${maskId(orderId)}`,
    detail ? `Info : ${maskDetail(detail)}` : '',
    `Waktu : ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA`,
    '',
    'Log transaksi tersimpan pada database ELYRINE.'
  ].filter(Boolean).join('\n'))

  const targets = []
  const channelJid = normalizeJid(cfg.logChannelJid || cfg.channelJid, '@newsletter')
  const groupJid = normalizeJid(cfg.logJid, '@g.us')
  if (channelJid) targets.push(channelJid)
  if (groupJid) targets.push(groupJid)

  if (!targets.length) {
    console.info('[ELYRA STORE] logChannelJid/logJid belum diatur; event tersimpan di database saja.')
    return
  }

  const unique = [...new Set(targets)].filter(Boolean)
  for (const jid of unique) {
    try {
      await conn.sendMessage(jid, { text })
    } catch (error) {
      console.error(`[ELYRA STORE] gagal mengirim live log ke ${jid}:`, error?.message || error)
    }
  }
}

export function assertPositiveAmount(value, label = 'Nominal') {
  const amount = Math.trunc(Number(String(value || '').replace(/[^0-9-]/g, '')))
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error(`${label} harus berupa angka lebih dari 0.`)
  return amount
}

export function statusIcon(status) {
  const value = String(status || '').toLowerCase()
  if (['success', 'berhasil', 'completed', 'paid'].includes(value)) return '🟢'
  if (['processing', 'pending', 'finding', 'waiting_code', 'in_progress'].includes(value)) return '🟡'
  if (['cancelled', 'canceled', 'batal', 'failed', 'refunded', 'partial'].includes(value)) return '🔴'
  return '⚪'
}

export function formatTime(value) {
  if (!value) return '-'
  const date = typeof value === 'number' ? new Date(value) : new Date(String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) + ' WITA'
}

export function safeJSON(value) {
  try { return JSON.stringify(value, null, 2) } catch { return String(value) }
}
