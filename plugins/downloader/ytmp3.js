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

import axios from 'axios'

const API = (global.APIs?.infapis || 'https://infapis.my.id') + '/api/downloader/youtube'
const FALLBACK_API = (global.APIs?.lynxapis || 'https://lynxapis.my.id') + '/api/downloader/ytmp3'
const FORMAT = 'mp3'
const QUALITY = '128'
const MAX_SIZE = 50 * 1024 * 1024
const YT_REGEX = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+/i

const UA = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const BROWSER_HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Accept-Encoding': 'identity',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
  'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
  'sec-ch-ua-mobile': '?1',
  'sec-ch-ua-platform': '"Android"'
}
const API_HEADERS = { ...BROWSER_HEADERS, Accept: 'application/json, text/plain, */*' }
const FILE_HEADERS = {
  ...BROWSER_HEADERS,
  Accept: 'audio/webm,audio/ogg,audio/wav,audio/*;q=0.9,application/ogg;q=0.7,video/*;q=0.6,*/*;q=0.5',
  Referer: 'https://yt.savetube.me/',
  Origin: 'https://yt.savetube.me',
  'sec-fetch-dest': 'audio',
  'sec-fetch-mode': 'no-cors',
  'sec-fetch-site': 'cross-site'
}

async function fetchInfoInfApis(url) {
  const { data } = await axios.get(API, {
    params: { url, format: FORMAT, quality: QUALITY },
    headers: API_HEADERS,
    timeout: 60000
  })
  const info = data?.result?.data
  if (!data?.status || !data?.result?.success || !info?.download_url) {
    throw new Error(data?.message || data?.result?.message || 'API tidak mengembalikan link download.')
  }
  return info
}

async function fetchInfoLynxApis(url) {
  const { data } = await axios.get(FALLBACK_API, { params: { url }, timeout: 60000 })
  const r = data?.result
  if (!data?.status || !r?.download_url) {
    throw new Error(data?.message || 'API tidak mengembalikan link download.')
  }
  return {
    download_url: r.download_url,
    title: r.title,
    duration: r.duration,
    link: r.url || url,
    quality: r.quality || QUALITY
  }
}

async function fetchInfo(url) {
  try {
    return await fetchInfoInfApis(url)
  } catch (eMain) {
    try {
      return await fetchInfoLynxApis(url)
    } catch (eFallback) {
      throw eMain
    }
  }
}

async function fetchAudio(downloadUrl) {
  let lastErr
  for (let i = 0; i < 2; i++) {
    try {
      const res = await axios.get(downloadUrl, {
        responseType: 'arraybuffer',
        headers: FILE_HEADERS,
        timeout: 120000,
        maxContentLength: MAX_SIZE,
        maxBodyLength: MAX_SIZE
      })
      const buf = Buffer.from(res.data)
      if (!buf.length) throw new Error('File audio kosong.')
      const type = String(res.headers?.['content-type'] || '')
      if (/text\/html|application\/json/i.test(type)) throw new Error('CDN mengembalikan halaman, bukan audio.')
      return buf
    } catch (e) {
      lastErr = e
      if (/maxContentLength|exceeded/i.test(e.message)) break
      await new Promise(r => setTimeout(r, 1500))
    }
  }
  throw lastErr
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  const url = (text || '').trim().split(/\s+/)[0]
  if (!url) throw `*Contoh:* ${usedPrefix || '.'}${command} https://youtu.be/dQw4w9WgXcQ`
  if (!YT_REGEX.test(url)) throw 'Link tidak valid, kirim link YouTube.'

  await m.react('⏳').catch(() => { })

  let info
  try {
    info = await fetchInfo(url)
  } catch (e) {
    await m.react('❌').catch(() => { })
    return m.gagal(`Gagal mengambil audio: ${e.response?.data?.message || e.message}`, 'InfApis')
  }

  let audio
  try {
    audio = await fetchAudio(info.download_url)
  } catch (e) {
    await m.react('❌').catch(() => { })
    const tooBig = /maxContentLength|exceeded/i.test(e.message)
    return m.gagal(tooBig ? 'Ukuran audio melebihi 50MB.' : `Gagal mengunduh audio: ${e.message}`, 'InfApis')
  }

  const safeName = String(info.title || 'audio').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80)
  await conn.sendMessage(m.chat, {
    audio,
    mimetype: 'audio/mpeg',
    fileName: `${safeName}.mp3`
  }, { quoted: m })

  await m.react('✅').catch(() => { })
  await m.sukses([
    `♡ Judul : ${info.title || '-'}`,
    `♡ Durasi : ${info.duration || '-'}`,
    `♡ Link : ${info.link || url}`,
    `♡ Format : MP3 ${info.quality || QUALITY}kbps`
  ].join('\n'))
}

handler.command = ['ytmp3']
handler.help = ['ytmp3 <link youtube>']
handler.tags = ['downloader']
handler.wait = true
handler.limit = true
handler.register = true

export default handler
