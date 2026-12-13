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

import * as cheerio from 'cheerio'

const ORIGIN = 'https://jkt48.com'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const TIMEOUT_MS = 30000

const abs = (href) => {
  if (!href) return ''
  try { return new URL(href, ORIGIN).href } catch { return href }
}

async function fetchHtml(url) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8,ja;q=0.7'
      }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return { html: await res.text(), url: res.url || url }
  } finally {
    clearTimeout(t)
  }
}

function parseList(html) {
  const $ = cheerio.load(html)
  const out = []
  const seen = new Set()
  $('a[href*="/news/"]').each((_, el) => {
    const a = $(el)
    const href = a.attr('href') || ''
    const title = a.text().replace(/\s+/g, ' ').trim()
    if (!href || !title || href === '/news' || href === '/ja/news' || seen.has(href)) return
    seen.add(href)
    const slug = href.split('/news/')[1]?.split('?')[0] || null
    const parent = a.closest('article, li, div')
    const time = (parent.length ? parent : a.parent()).find('time').first().text().trim()
    out.push({ slug, title, date: time || null, url: abs(href) })
  })
  return out
}

function parseDetail(html, url) {
  const $ = cheerio.load(html)
  $('script, style, noscript, nav, header, footer').remove()
  const title = $('h1').first().text().replace(/\s+/g, ' ').trim()
  const date = $('time').first().text().trim()
  const body = $('main').length ? $('main').first() : ($('article').length ? $('article').first() : $('body'))
  body.find('br').replaceWith('\n')
  body.find('p, div, li, h1, h2, h3, h4, tr').each((_, el) => { $(el).append('\n') })
  const content = body.text().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const images = []
  body.find('img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src')
    if (src) images.push(abs(src))
  })
  return { title, date, content, images, url }
}

async function withPlaywright(fn) {
  let chromium
  try {
    ({ chromium } = await import('playwright'))
  } catch {
    throw new Error('Package playwright belum terpasang. Jalankan: npm i playwright && npx playwright install chromium')
  }
  let browser
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    })
  } catch (e) {
    throw new Error('Gagal menjalankan Chromium. Jalankan: npx playwright install chromium (atau set env CHROME_PATH). Detail: ' + (e?.message || e))
  }
  try {
    const page = await browser.newPage({ userAgent: USER_AGENT })
    return await fn(page)
  } finally {
    await browser.close().catch(() => { })
  }
}

async function listViaBrowser(url) {
  return withPlaywright(async (page) => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
    await page.waitForTimeout(2000)
    return page.evaluate(() => {
      const out = []
      const seen = new Set()
      document.querySelectorAll('a[href*="/news/"]').forEach(a => {
        const href = a.getAttribute('href') || ''
        const title = a.textContent?.trim() || ''
        if (!href || !title || href === '/news' || href === '/ja/news' || seen.has(href)) return
        seen.add(href)
        const slug = href.split('/news/')[1]?.split('?')[0] || null
        const parent = a.closest('article, li, div') || a.parentElement
        const time = parent?.querySelector('time')?.textContent?.trim() || ''
        out.push({ slug, title, date: time || null, url: href.startsWith('http') ? href : 'https://jkt48.com' + href })
      })
      return out
    })
  })
}

async function detailViaBrowser(url) {
  return withPlaywright(async (page) => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
    await page.waitForTimeout(1500)
    const data = await page.evaluate(() => {
      const title = document.querySelector('h1')?.textContent?.trim() || ''
      const date = document.querySelector('time')?.textContent?.trim() || ''
      const bodyEl = document.querySelector('main, article') || document.body
      const content = bodyEl?.innerText?.trim() || ''
      const images = Array.from(bodyEl?.querySelectorAll('img') || []).map(i => i.src).filter(Boolean)
      return { title, date, content, images }
    })
    data.url = page.url()
    return data
  })
}

export async function jkt48NewsList(page = 1) {
  const p = Math.max(1, Number(page) || 1)
  const url = p > 1 ? `${ORIGIN}/news?page=${p}` : `${ORIGIN}/news`

  let items = []
  let httpErr
  try {
    const { html } = await fetchHtml(url)
    items = parseList(html)
  } catch (e) {
    httpErr = e
  }
  if (!items.length) {
    try {
      items = await listViaBrowser(url)
    } catch (e) {
      throw new Error(`Gagal ambil data dari jkt48.com.${httpErr ? ` (HTTP: ${httpErr.message})` : ''} ${e.message}`)
    }
  }
  return { page: p, total: items.length, items }
}

export async function jkt48NewsDetail(idOrUrl) {
  const raw = String(idOrUrl || '').trim()
  if (!raw) throw new Error('Slug atau URL berita wajib diisi.')
  const url = /^https?:\/\//i.test(raw)
    ? raw
    : `${ORIGIN}/news/${encodeURIComponent(raw.replace(/^\/?news\//, ''))}`

  let httpErr
  try {
    const { html, url: finalUrl } = await fetchHtml(url)
    const d = parseDetail(html, finalUrl)
    if (d.title || d.content) return d
  } catch (e) {
    httpErr = e
  }
  try {
    return await detailViaBrowser(url)
  } catch (e) {
    throw new Error(`Gagal ambil detail dari jkt48.com.${httpErr ? ` (HTTP: ${httpErr.message})` : ''} ${e.message}`)
  }
}
