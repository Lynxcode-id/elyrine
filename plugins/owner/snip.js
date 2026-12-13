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

import fetch from 'node-fetch'

const API_URL = 'https://infapis.my.id/api/snippets'
const API_KEY = 'ISI_APIKEYMU_DISNI'
const DEFAULT_EXT = 'js'
const DEFAULT_CATEGORY = 'Plugin WhatsApp'
const MAX_CODE = 500 * 1024 // 500 KB

const LANG = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
    ts: 'typescript', tsx: 'tsx',
    py: 'python', rb: 'ruby', php: 'php', go: 'go', rs: 'rust', lua: 'lua',
    java: 'java', kt: 'kotlin', swift: 'swift', dart: 'dart',
    c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp',
    sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', bat: 'batch',
    html: 'html', css: 'css', scss: 'scss', json: 'json', xml: 'xml',
    yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'ini', env: 'dotenv',
    sql: 'sql', md: 'markdown', txt: 'plaintext', vue: 'vue'
}

const stripFence = (s) => {
    const t = String(s || '').trim()
    const m = t.match(/^```[\w+-]*\n([\s\S]*?)\n?```$/)
    return (m ? m[1] : t).replace(/\r\n/g, '\n')
}

function parseName(raw) {
    let name = String(raw || '').trim().replace(/\s+/g, '-').replace(/[^\w.\-]/g, '')
    if (!name) name = `snippet-${Date.now().toString(36)}`
    const m = name.match(/\.([A-Za-z0-9]{1,6})$/)
    const hasExt = !!m && name.length > m[0].length
    if (!hasExt) name = `${name.replace(/\.+$/, '')}.${DEFAULT_EXT}`
    const ext = name.split('.').pop().toLowerCase()
    return { filename: name, ext, language: LANG[ext] || ext }
}

async function getCode(m, inline) {
    const q = m.quoted
    if (q) {
        const txt = q.text || q.caption || ''
        if (String(txt).trim()) return { code: stripFence(txt) }
        const mime = (q.msg || q).mimetype || ''
        if (mime && !/^(image|video|audio)\//i.test(mime) && typeof q.download === 'function') {
            const buf = await q.download()
            if (buf?.length) {
                if (buf.length > MAX_CODE) throw new Error(`File terlalu besar (${(buf.length / 1024).toFixed(0)} KB, maks ${MAX_CODE / 1024} KB).`)
                return { code: stripFence(buf.toString('utf8')), fileName: (q.msg || q).fileName || q.fileName || '' }
            }
        }
    }
    if (String(inline || '').trim()) return { code: stripFence(inline) }
    return { code: '' }
}

let handler = async (m, { text, usedPrefix, command }) => {
    const raw = String(text || '').replace(/^\s*\|\s*/, '')
    const nl = raw.indexOf('\n')
    const argLine = (nl === -1 ? raw : raw.slice(0, nl)).trim()
    const inline = nl === -1 ? '' : raw.slice(nl + 1)

    const [nameArg = '', catArg = '', ...descParts] = argLine.split('|').map(s => s.trim())
    const descArg = descParts.join(' | ').trim()

    let found
    try {
        found = await getCode(m, inline)
    } catch (e) {
        return m.reply(`❌ ${e.message}`)
    }

    if (!found.code) {
        return m.reply(
            `*Format:*\n` +
            `> \`${usedPrefix}${command} nama.js | kategori | deskripsi\`\n\n` +
            `Reply pesan kode / file, atau tulis kodenya di baris bawah perintah.\n` +
            `• Tanpa ekstensi → otomatis \`.${DEFAULT_EXT}\`\n` +
            `• Kategori kosong → \`${DEFAULT_CATEGORY}\`\n\n` +
            `Contoh:\n> \`${usedPrefix}${command} react-stiker.js | Plugin WhatsApp | Auto react stiker\``
        )
    }
    if (Buffer.byteLength(found.code) > MAX_CODE) return m.reply(`❌ Kode terlalu besar (maks ${MAX_CODE / 1024} KB).`)

    const { filename, language } = parseName(nameArg || found.fileName)
    const category = catArg || DEFAULT_CATEGORY
    const description = descArg || `Snippet ${filename}`

    await m.react('⏳').catch(() => { })

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
            body: JSON.stringify({ title: filename, language, category, description, code: found.code })
        })

        const raw = await res.text()
        let json = {}
        try { json = JSON.parse(raw) } catch { }

        if (!res.ok || json.success === false || json.status === false) {
            throw new Error(json.message || json.error || raw.slice(0, 200) || `HTTP ${res.status}`)
        }

        const d = json.data || json.snippet || json
        const id = d.id || d._id || d.slug || ''
        const url = d.url || d.link || json.url || json.link || ''
        const lines = found.code.split('\n').length

        let out = `✅ *Snippet tersimpan*\n\n`
        out += `📄 *Judul:* ${filename}\n`
        out += `🧩 *Bahasa:* ${language}\n`
        out += `🏷️ *Kategori:* ${category}\n`
        out += `📝 *Deskripsi:* ${description}\n`
        out += `📏 *Ukuran:* ${lines} baris · ${(Buffer.byteLength(found.code) / 1024).toFixed(2)} KB\n`
        if (id) out += `🆔 *ID:* ${id}\n`
        if (url) out += `🔗 *Link:* ${url}\n`
        await m.reply(out.trim())
        await m.react('✅').catch(() => { })
    } catch (e) {
        console.error('[SNIP]', e?.message || e)
        await m.react('❌').catch(() => { })
        m.reply(`❌ Gagal upload snippet: ${e.message}`)
    }
}

handler.help = ['snip <nama.js> | <kategori> | <deskripsi>']
handler.tags = ['owner']
handler.command = /^(snip|snippet|snippets)$/i
handler.owner = true

export default handler
