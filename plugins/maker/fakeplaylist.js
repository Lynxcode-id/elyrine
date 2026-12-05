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

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readAlbumMessage } from '../../lib/album.js'

/**
 * .fakeplaylist
 *
 * FOTO:
 *   - Reply 1 foto dengan .fakeplaylist
 *   - Atau kirim foto dengan caption .fakeplaylist
 *   - Reply album -> foto pertama dipakai
 *
 * Foto ditempel menggantikan kotak "Photo" yang miring di template screenshot
 * playlist musik, ngikutin rotasi kotaknya (bukan ditempel lurus kotak biasa).
 *
 * Tanpa foto (kosongan) -> tidak diproses & tidak ada react, hanya balasan cara pakai.
 *
 * Reaksi:
 *   🌱 mulai proses (ambil foto)
 *   ✨ lagi diproses (render gambar)
 *   ⭐ berhasil / selesai
 *   😿 gagal
 *
 * Flag opsional:
 *   --debug   garis merah penanda kotak foto (buat ngecek alignment)
 */

const REACT = {
  start: '🌱',
  process: '✨',
  done: '⭐',
  fail: '😿'
}

const FLAG_RE = /--(debug)(?:=(\S+))?/gi

function parseFlags(raw) {
  const flags = {}
  const text = raw.replace(FLAG_RE, (_, key, val) => {
    flags[key.toLowerCase()] = val === undefined ? true : val
    return ''
  }).replace(/\s{2,}/g, ' ').trim()
  return { flags, text }
}

const mimeOf = m => m.mimetype || (m.msg && m.msg.mimetype) || ''

const isImage = t => !!t && /^image\//i.test(mimeOf(t))

async function download(target) {
  if (typeof target.download !== 'function') return null
  try {
    return await target.download()
  } catch (e) {
    return null
  }
}

async function pickPhoto(m, onFound) {
  if (isImage(m)) {
    onFound()
    const buf = await download(m)
    if (buf) return buf
  }
  if (isImage(m.quoted)) {
    onFound()
    const buf = await download(m.quoted)
    if (buf) return buf
  }

  let album = null
  try {
    album = await readAlbumMessage(m, { type: 'image' })
  } catch (e) {
    console.error('[FAKEPLAYLIST] readAlbumMessage error:', (e && e.message) || e)
  }
  if (album && album.found && album.images.length) {
    onFound()
    return album.images[0]
  }
  return null
}

const handler = async (m, { conn, text, usedPrefix, command, __dirname }) => {
  const { flags } = parseFlags(String(text || '').trim())
  const react = e => m.react(e).catch(() => {})

  const file = join(__dirname, '..', 'scrape', 'fakeplaylist.js')
  if (!existsSync(file)) throw `Scrape *fakeplaylist* belum ada. Tambahkan dulu pakai ${usedPrefix}addscrape fakeplaylist`

  const t0 = Date.now()
  let started = false
  let photo = null
  try {
    photo = await pickPhoto(m, () => {
      if (started) return
      started = true
      react(REACT.start)
    })
  } catch (error) {
    console.error('[FAKEPLAYLIST] pickPhoto error:', (error && error.stack) || error)
  }

  if (!photo) {
    if (started) await react(REACT.fail)
    throw `*Cara pakai ${usedPrefix + command}*\n\n` +
      `1. Kirim foto dengan caption *${usedPrefix + command}*\n` +
      `2. Atau reply foto dengan *${usedPrefix + command}*\n` +
      `3. Kalau reply album, foto pertama yang dipakai\n\n` +
      `Opsional: tambah *--debug* buat nampilin garis kotak foto.`
  }

  const tDownload = Date.now()
  await react(REACT.process)

  try {
    const { default: fakeplaylist } = await import(pathToFileURL(file).href + '?t=' + Date.now())
    const tRender0 = Date.now()
    const data = await fakeplaylist({ photo, debug: !!flags.debug })
    if (!data || !data.status) throw new Error((data && data.message) || 'Gagal membuat gambar')
    const tRender1 = Date.now()

    await conn.sendFile(m.chat, data.buffer, 'fakeplaylist.jpg', '', m)
    await react(REACT.done)
    console.log(`[FAKEPLAYLIST] ambil foto ${tDownload - t0}ms, render ${tRender1 - tRender0}ms, kirim ${Date.now() - tRender1}ms`)
  } catch (error) {
    console.error('[FAKEPLAYLIST]', (error && error.stack) || error)
    await react(REACT.fail)
    throw `Gagal memproses gambar: ${(error && error.message) || error}`
  }
}

handler.help = ['fakeplaylist (reply/kirim foto)']
handler.tags = ['maker']
handler.command = /^(fakeplaylist)$/i
handler.limit = true
handler.register = true

export default handler
