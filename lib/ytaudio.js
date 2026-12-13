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

const UA = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const API_HEADERS = {
  'User-Agent': UA,
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
}

async function fetchInfApis(url, quality) {
  const { data } = await axios.get(API, {
    params: { url, format: 'mp3', quality: String(quality) },
    headers: API_HEADERS,
    timeout: 60000
  })
  const info = data?.result?.data
  if (!data?.status || !data?.result?.success || !info?.download_url) {
    throw new Error(data?.message || data?.result?.message || 'API tidak mengembalikan link download.')
  }
  return info
}

async function fetchLynxApis(url, quality) {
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
    quality: r.quality || quality
  }
}

export async function savetubeDownloader(url, { quality = 128 } = {}) {
  try {
    return await fetchInfApis(url, quality)
  } catch (eMain) {
    try {
      return await fetchLynxApis(url, quality)
    } catch {
      throw eMain
    }
  }
}
