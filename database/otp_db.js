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

import Database from 'better-sqlite3'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_FILE = path.join(__dirname, 'otp.sqlite')
fs.mkdirSync(__dirname, { recursive: true })

const db = new Database(DB_FILE)
db.pragma('journal_mode = WAL')
db.pragma('synchronous = NORMAL')
db.pragma('busy_timeout = 8000')
db.pragma('foreign_keys = ON')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  jid TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  balance INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0,
  otp_success INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jid TEXT NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  FOREIGN KEY(jid) REFERENCES users(jid)
);
CREATE INDEX IF NOT EXISTS idx_ledger_jid_created ON ledger(jid, created_at DESC);

CREATE TABLE IF NOT EXISTS deposits (
  provider_id TEXT PRIMARY KEY,
  jid TEXT NOT NULL,
  nominal INTEGER NOT NULL DEFAULT 0,
  total_bayar INTEGER NOT NULL DEFAULT 0,
  total_diterima INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  qr_link TEXT NOT NULL DEFAULT '',
  credited INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(jid) REFERENCES users(jid)
);
CREATE INDEX IF NOT EXISTS idx_deposits_jid_created ON deposits(jid, created_at DESC);

CREATE TABLE IF NOT EXISTS orders (
  provider_id TEXT PRIMARY KEY,
  jid TEXT NOT NULL,
  category TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  number TEXT NOT NULL DEFAULT '',
  otp TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  price INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(jid) REFERENCES users(jid)
);
CREATE INDEX IF NOT EXISTS idx_orders_jid_created ON orders(jid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_category ON orders(category, created_at DESC);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jid TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  reference TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC);
`)

const now = () => Date.now()
const parseJSON = value => {
  try { return JSON.parse(value || '{}') } catch { return {} }
}

export function ensureUser(jid, displayName = '') {
  const time = now()
  db.prepare(`INSERT INTO users (jid, display_name, created_at, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(jid) DO UPDATE SET
      display_name = CASE WHEN excluded.display_name <> '' THEN excluded.display_name ELSE users.display_name END,
      updated_at = excluded.updated_at`).run(jid, String(displayName || '').slice(0, 100), time, time)
  return getUser(jid)
}

export function getUser(jid) {
  return db.prepare('SELECT * FROM users WHERE jid = ?').get(jid) || null
}

export function adjustBalance(jid, amount, {
  type = 'adjustment',
  description = '',
  reference,
  allowNegative = false
} = {}) {
  amount = Math.trunc(Number(amount))
  if (!Number.isFinite(amount) || amount === 0) throw new Error('Nominal saldo tidak valid.')
  if (!reference) throw new Error('Reference saldo wajib unik.')

  return db.transaction(() => {
    const user = getUser(jid)
    if (!user) throw new Error('User wallet belum dibuat.')
    const exists = db.prepare('SELECT id FROM ledger WHERE reference = ?').get(reference)
    if (exists) return { ok: false, duplicate: true, balance: user.balance }

    const next = user.balance + amount
    if (!allowNegative && next < 0) return { ok: false, insufficient: true, balance: user.balance }

    const time = now()
    db.prepare(`UPDATE users SET balance = ?,
      total_spent = MAX(0, total_spent + ?), updated_at = ? WHERE jid = ?`)
      .run(next, amount < 0 ? -amount : 0, time, jid)
    db.prepare(`INSERT INTO ledger (jid, type, amount, balance_after, reference, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(jid, type, amount, next, reference, String(description || '').slice(0, 500), time)
    return { ok: true, balance: next }
  })()
}

export function recordDeposit(data) {
  const time = now()
  const raw = JSON.stringify(data.raw || data)
  db.prepare(`INSERT INTO deposits
    (provider_id, jid, nominal, total_bayar, total_diterima, status, qr_link, raw_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider_id) DO UPDATE SET
      nominal = excluded.nominal,
      total_bayar = excluded.total_bayar,
      total_diterima = excluded.total_diterima,
      status = excluded.status,
      qr_link = excluded.qr_link,
      raw_json = excluded.raw_json,
      updated_at = excluded.updated_at`)
    .run(String(data.id), data.jid, Number(data.nominal) || 0,
      Number(data.total_bayar) || 0, Number(data.total_diterima) || 0,
      String(data.status || 'pending'), String(data.qr_link || ''), raw, time, time)
  return getDeposit(String(data.id))
}

export function getDeposit(id) {
  const row = db.prepare('SELECT * FROM deposits WHERE provider_id = ?').get(String(id))
  if (!row) return null
  return { ...row, raw: parseJSON(row.raw_json) }
}

export function listDeposits(jid, limit = 10) {
  return db.prepare('SELECT * FROM deposits WHERE jid = ? ORDER BY created_at DESC LIMIT ?')
    .all(jid, Math.max(1, Math.min(100, Number(limit) || 10)))
}

export function updateDeposit(id, data = {}) {
  const current = getDeposit(id)
  if (!current) return null
  const next = {
    ...current,
    nominal: data.nominal ?? current.nominal,
    total_bayar: data.total_bayar ?? current.total_bayar,
    total_diterima: data.total_diterima ?? current.total_diterima,
    status: data.status ?? current.status,
    qr_link: data.qr_link ?? current.qr_link,
    raw: data.raw ?? current.raw
  }
  recordDeposit({ ...next, id: String(id), jid: current.jid })
  return getDeposit(id)
}

export function creditDepositOnce(id, verifiedData = {}) {
  return db.transaction(() => {
    const deposit = getDeposit(id)
    if (!deposit) throw new Error('Deposit tidak ditemukan di database lokal.')
    if (deposit.credited) return { credited: false, duplicate: true, user: getUser(deposit.jid) }

    const amount = Math.max(0, Math.trunc(Number(verifiedData.total_diterima ?? deposit.total_diterima ?? deposit.nominal)))
    if (!amount) throw new Error('Nominal deposit terverifikasi tidak valid.')
    const user = getUser(deposit.jid)
    if (!user) throw new Error('Wallet user tidak ditemukan.')
    const next = user.balance + amount
    const time = now()

    const updated = db.prepare(`UPDATE deposits SET status = ?, total_diterima = ?, credited = 1,
      raw_json = ?, updated_at = ? WHERE provider_id = ? AND credited = 0`)
      .run(String(verifiedData.status || 'berhasil'), amount,
        JSON.stringify(verifiedData.raw || deposit.raw), time, String(id))
    if (!updated.changes) return { credited: false, duplicate: true, user: getUser(deposit.jid) }

    db.prepare('UPDATE users SET balance = ?, updated_at = ? WHERE jid = ?').run(next, time, deposit.jid)
    db.prepare(`INSERT OR IGNORE INTO ledger
      (jid, type, amount, balance_after, reference, description, created_at)
      VALUES (?, 'deposit', ?, ?, ?, ?, ?)`)
      .run(deposit.jid, amount, next, `deposit:${id}`, `Deposit QRIS ${id}`, time)
    return { credited: true, amount, balance: next, user: getUser(deposit.jid) }
  })()
}

export function recordOrder(data) {
  const time = now()
  const id = String(data.id)
  const previous = getOrder(id)
  db.prepare(`INSERT INTO orders
    (provider_id, jid, category, label, number, otp, status, price, raw_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider_id) DO UPDATE SET
      label = excluded.label, number = excluded.number, otp = excluded.otp,
      status = excluded.status, price = excluded.price, raw_json = excluded.raw_json,
      updated_at = excluded.updated_at`)
    .run(id, data.jid, String(data.category || 'otp'), String(data.label || ''),
      String(data.number || ''), String(data.otp || ''), String(data.status || 'pending'),
      Number(data.price) || 0, JSON.stringify(data.raw || data), time, time)
  if (!previous && !data._skipCount) {
    db.prepare('UPDATE users SET total_orders = total_orders + 1, updated_at = ? WHERE jid = ?').run(time, data.jid)
  }
  if (String(data.category || previous?.category || '') === 'otp' &&
      String(data.status || 'pending') === 'success' && previous?.status !== 'success') {
    db.prepare('UPDATE users SET otp_success = otp_success + 1, updated_at = ? WHERE jid = ?').run(time, data.jid)
  }
  return getOrder(id)
}

export function getOrder(id) {
  const row = db.prepare('SELECT * FROM orders WHERE provider_id = ?').get(String(id))
  if (!row) return null
  return { ...row, raw: parseJSON(row.raw_json) }
}

export function updateOrder(id, data = {}) {
  const current = getOrder(id)
  if (!current) return null
  return recordOrder({
    id: String(id), jid: current.jid, category: current.category,
    label: data.label ?? current.label,
    number: data.number ?? current.number,
    otp: data.otp ?? current.otp,
    status: data.status ?? current.status,
    price: data.price ?? current.price,
    raw: data.raw ?? current.raw,
    _skipCount: true
  })
}

export function listOrders(jid, limit = 15, category = '') {
  const take = Math.max(1, Math.min(100, Number(limit) || 15))
  const rows = category
    ? db.prepare('SELECT * FROM orders WHERE jid = ? AND category = ? ORDER BY created_at DESC LIMIT ?').all(jid, category, take)
    : db.prepare('SELECT * FROM orders WHERE jid = ? ORDER BY created_at DESC LIMIT ?').all(jid, take)
  return rows.map(row => ({ ...row, raw: parseJSON(row.raw_json) }))
}

export function countSuccessfulOtp(jid) {
  return db.prepare(`SELECT COUNT(*) AS total FROM orders
    WHERE jid = ? AND category = 'otp' AND status = 'success'`).get(jid)?.total || 0
}

export function appendLog({ jid = '', event, detail = '', amount = 0, reference = '', raw = {} }) {
  db.prepare(`INSERT INTO logs (jid, event, detail, amount, reference, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(String(jid), String(event), String(detail).slice(0, 1000), Number(amount) || 0,
      String(reference), JSON.stringify(raw || {}), now())
}

export function getLogs(limit = 30) {
  return db.prepare('SELECT * FROM logs ORDER BY created_at DESC LIMIT ?')
    .all(Math.max(1, Math.min(200, Number(limit) || 30)))
    .map(row => ({ ...row, raw: parseJSON(row.raw_json) }))
}

export function getWalletStats() {
  return db.prepare(`SELECT
    COUNT(*) AS users,
    COALESCE(SUM(balance), 0) AS wallet_balance,
    COALESCE(SUM(total_spent), 0) AS total_spent,
    COALESCE(SUM(total_orders), 0) AS total_orders
    FROM users`).get()
}

export function localLeaderboard(limit = 10) {
  return db.prepare(`SELECT jid, display_name, total_spent, total_orders, otp_success
    FROM users ORDER BY otp_success DESC, total_spent DESC LIMIT ?`)
    .all(Math.max(1, Math.min(50, Number(limit) || 10)))
}

export function closeOtpDatabase() {
  if (db.open) db.close()
}

export { DB_FILE }
