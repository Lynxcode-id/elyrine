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

import fs from 'fs'
import path from 'path'
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'

const BG_SOURCE = 'https://raw.githubusercontent.com/its-dinda/image/main/1796879403099-1.jpg'

const FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/barlowsemicondensed/BarlowSemiCondensed-Bold.ttf'

const CACHE_DIR = path.resolve('tmp', 'timothy-cache')
const BG_FILE = path.join(CACHE_DIR, 'bg.jpg')
const FONT_FILE = path.join(CACHE_DIR, 'BarlowSemiCondensed-Bold.ttf')
const FONT_RETRY_MS = 10 * 60 * 1000   // font gagal diunduh -> jangan coba lagi tiap command (dulu nambah 4 detik tiap kali)

let cachedBgBuffer = null
let bgPromise = null
let fontLoaded = false
let fontFailedAt = 0
let fontPromise = null

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) {
        return m.reply(
            `Masukkan teks untuk dibuat!\n\n` +
            `*Contoh:*\n` +
            `• ${usedPrefix + command} Nonton series isi ceritanya salah paham?\n` +
            `• ${usedPrefix + command} Ngoding bot error mulu tiap malam? | Hidup Cuma Sekali, Jangan Lupa Turu`
        )
    }

    const parts = text.split('|').map(v => v.trim())
    const cleanedMain = parts[0].replace(/^lu\s+ga?k\s+cape?k\s*/i, '').trim()
    const subText = cleanedMain.toUpperCase()
    const customVideoTitle = parts[1] || ''

    if (!subText) {
        return m.reply('Masukkan teks lanjutannya setelah "Lu Gak Capek"!')
    }

    if (subText.length > 85) {
        return m.reply('Teks terlalu panjang! Maksimal 85 karakter agar tetap proporsional.')
    }

    m.react('⏳').catch(() => { })   // tidak perlu ditunggu

    try {
        const buffer = await generateTimothyCanvas({
            bgSource: BG_SOURCE,
            subText,
            customVideoTitle
        })

        await conn.sendMessage(
            m.chat,
            {
                image: buffer,
                mimetype: 'image/jpeg',
                caption: `Done! *LU GAK CAPEK ${subText}*`
            },
            { quoted: m }
        )
        m.react('✅').catch(() => { })
    } catch (err) {
        console.error('[TIMOTHY CANVAS ERROR]:', err)
        m.react('❌').catch(() => { })
        m.reply(`Gagal membuat gambar: ${err.message}`)
    }
}

handler.help = ['timothy', 'lugakcapek']
handler.tags = ['maker']
handler.command = /^(timothy|lugakcapek|capek|timothyronald|trcapek)$/i

export default handler

async function readOrDownload(file, url, timeoutMs) {
    try { const b = await fs.promises.readFile(file); if (b.length) return b } catch { }
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    fs.promises.mkdir(CACHE_DIR, { recursive: true }).then(() => fs.promises.writeFile(file, buf)).catch(() => { })
    return buf
}

async function ensureFontLoaded() {
    if (fontLoaded) return true
    if (fontFailedAt && Date.now() - fontFailedAt < FONT_RETRY_MS) return false
    if (!fontPromise) {
        fontPromise = (async () => {
            try {
                GlobalFonts.register(await readOrDownload(FONT_FILE, FONT_URL, 4000), 'TimothyCondensed')
                fontLoaded = true
            } catch { fontFailedAt = Date.now() }
            return fontLoaded
        })().finally(() => { fontPromise = null })
    }
    return fontPromise
}

async function getBackgroundBuffer(source) {
    if (!/^https?:\/\//i.test(source)) return fs.promises.readFile(source)
    if (cachedBgBuffer) return cachedBgBuffer
    if (!bgPromise) {
        bgPromise = readOrDownload(BG_FILE, source, 10000)
            .then(b => (cachedBgBuffer = b))
            .finally(() => { bgPromise = null })
    }
    return bgPromise
}

async function generateTimothyCanvas({ bgSource, subText, customVideoTitle }) {
    const [hasCustomFont, bgBuffer] = await Promise.all([ensureFontLoaded(), getBackgroundBuffer(bgSource)])
    const bgImg = await loadImage(bgBuffer)

    const W = 1080
    const H = Math.round(W * (bgImg.height / bgImg.width))

    const canvas = createCanvas(W, H)
    const ctx = canvas.getContext('2d')

    ctx.drawImage(bgImg, 0, 0, W, H)

    const textX = Math.round(W * 0.101)       // sejajar rata kiri huruf L & C
    const startY = Math.round(H * 0.324)      // spasi pas di bawah CAPEK
    const maxTextW = Math.round(W * 0.462)    // lebar sampai batas tangan Timothy
    const maxAreaH = Math.round(H * 0.138)    // tinggi maksimal area 3 baris

    const scaleX = hasCustomFont ? 0.96 : 0.85
    const fontFamily = hasCustomFont
        ? '"TimothyCondensed", "Liberation Sans", sans-serif'
        : '"Liberation Sans", "DejaVu Sans", Arial, sans-serif'

    const { lines, fontSize } = fitSubText(ctx, subText, maxTextW, maxAreaH, scaleX, fontFamily)
    const lineHeight = Math.round(fontSize * 0.98)

    ctx.save()
    ctx.font = `700 ${fontSize}px ${fontFamily}`
    ctx.fillStyle = '#F7F7F7'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)'
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 2

    lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight
        ctx.save()
        ctx.translate(textX, y)
        ctx.scale(scaleX, 1)
        ctx.fillText(line, 0, 0)
        ctx.restore()
    })
    ctx.restore()

    if (customVideoTitle) {
        const clearX = Math.round(W * 0.145)
        const clearY = Math.round(H * 0.506)
        const clearW = Math.round(W * 0.760)
        const clearH = Math.round(H * 0.145)

        ctx.fillStyle = '#070707'
        ctx.fillRect(clearX, clearY, clearW, clearH)

        const titleX = Math.round(W * 0.152)
        const titleY = Math.round(H * 0.514)
        const titleMaxW = Math.round(W * 0.745)
        const ytFontSize = Math.round(W * 0.039)

        ctx.save()
        ctx.font = `600 ${ytFontSize}px "Roboto", "Liberation Sans", "DejaVu Sans", Arial, sans-serif`
        ctx.fillStyle = '#F1F1F1'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'

        const titleLines = wrapText(ctx, customVideoTitle, titleMaxW, 1, 2, true)
        const ytLineH = Math.round(ytFontSize * 1.24)
        titleLines.forEach((line, idx) => {
            ctx.fillText(line, titleX, titleY + idx * ytLineH)
        })

        const metaFontSize = Math.round(W * 0.030)
        const metaY = titleY + titleLines.length * ytLineH + Math.round(H * 0.008)
        ctx.font = `400 ${metaFontSize}px "Roboto", "Liberation Sans", "DejaVu Sans", Arial, sans-serif`
        ctx.fillStyle = '#AAAAAA'
        ctx.fillText('Timothy Ronald · 718 rb x ditonton · 2 tahun yang', titleX, metaY)
        ctx.fillText('lalu', titleX, metaY + Math.round(metaFontSize * 1.25))
        ctx.restore()
    }

    return canvas.encode('jpeg', 92)
}

function fitSubText(ctx, text, maxWidth, maxHeight, scaleX, fontFamily) {
    for (let size = 76; size >= 48; size -= 2) {
        ctx.font = `700 ${size}px ${fontFamily}`
        const memo = new Map()   // ukuran string sama dihitung sekali per ukuran font
        const mw = str => { let w = memo.get(str); if (w === undefined) memo.set(str, w = ctx.measureText(str).width); return w }
        const lines = wrapBalancedBlock(ctx, text, maxWidth, scaleX, 3, mw)
        const lineHeight = Math.round(size * 0.98)

        const allFitWidth = lines.every(l => mw(l) * scaleX <= maxWidth)
        if (allFitWidth && lines.length <= 3 && lines.length * lineHeight <= maxHeight) {
            return { lines, fontSize: size }
        }
    }

    const fallbackSize = 48
    ctx.font = `700 ${fallbackSize}px ${fontFamily}`
    return {
        lines: wrapText(ctx, text, maxWidth, scaleX, 3, true),
        fontSize: fallbackSize
    }
}

function wrapBalancedBlock(ctx, text, maxWidth, scaleX, maxLines = 3, mw = str => ctx.measureText(str).width) {
    const words = text.split(/\s+/).filter(Boolean)
    if (words.length <= 1) return words

    const measure = (str) => mw(str) * scaleX

    if (words.length >= 2 && words.length <= 4) {
        let best2 = null
        let minDiff2 = Infinity
        for (let i = 1; i < words.length; i++) {
            const l1 = words.slice(0, i).join(' ')
            const l2 = words.slice(i).join(' ')
            const w1 = measure(l1)
            const w2 = measure(l2)
            if (w1 <= maxWidth && w2 <= maxWidth) {
                const diff = Math.abs(w1 - w2)
                if (diff < minDiff2) {
                    minDiff2 = diff
                    best2 = [l1, l2]
                }
            }
        }
        if (best2) return best2
    }

    if (words.length >= 3 && maxLines >= 3) {
        let best3 = null
        let minSpread = Infinity
        for (let i = 1; i < words.length - 1; i++) {
            for (let j = i + 1; j < words.length; j++) {
                const l1 = words.slice(0, i).join(' ')
                const l2 = words.slice(i, j).join(' ')
                const l3 = words.slice(j).join(' ')
                const w1 = measure(l1)
                const w2 = measure(l2)
                const w3 = measure(l3)
                if (w1 <= maxWidth && w2 <= maxWidth && w3 <= maxWidth) {
                    const spread = Math.max(w1, w2, w3) - Math.min(w1, w2, w3)
                    if (spread < minSpread) {
                        minSpread = spread
                        best3 = [l1, l2, l3]
                    }
                }
            }
        }
        if (best3) return best3
    }

    return wrapText(ctx, text, maxWidth, scaleX, maxLines, false)
}

function wrapText(ctx, text, maxWidth, scaleX = 1, maxLines = 3, ellipsis = false) {
    const paragraphs = text.split('\n')
    const lines = []
    const measure = (str) => ctx.measureText(str).width * scaleX

    for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean)
        let current = ''

        for (const word of words) {
            const test = current ? `${current} ${word}` : word
            if (measure(test) <= maxWidth) {
                current = test
            } else {
                if (current) lines.push(current)
                current = word
            }
        }
        if (current) lines.push(current)
    }

    if (lines.length > maxLines) {
        const sliced = lines.slice(0, maxLines)
        if (ellipsis) {
            sliced[maxLines - 1] = truncateText(ctx, sliced[maxLines - 1], maxWidth, scaleX)
        }
        return sliced
    }
    return lines
}

function truncateText(ctx, text, maxWidth, scaleX = 1) {
    const measure = (str) => ctx.measureText(str).width * scaleX
    if (measure(text) <= maxWidth) return text
    let str = text
    while (str.length > 0 && measure(str + '...') > maxWidth) {
        str = str.slice(0, -1)
    }
    return str.trim() + '...'
}
