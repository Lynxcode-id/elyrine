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

import { jkt48NewsList, jkt48NewsDetail } from '../../scrape/jkt48news.js'

const MAX_LIST = 15
const MAX_CONTENT = 1500

function trimContent(s) {
  if (!s) return '(tidak ada isi)'
  return s.length > MAX_CONTENT ? s.slice(0, MAX_CONTENT).trim() + '…' : s
}

let handler = async (m, { text, conn }) => {
  const t = (text || '').trim()
  await m.react('🕒').catch(() => { })

  try {
    let arg = t
    let mode = 'list'
    if (/^detail\s+/i.test(t)) { mode = 'detail'; arg = t.replace(/^detail\s+/i, '').trim() }
    else if (/^list(\s+\d+)?$/i.test(t)) { mode = 'list'; arg = t.replace(/^list\s*/i, '').trim() }
    else if (t && !/^\d+$/.test(t)) { mode = 'detail' }

    if (mode === 'detail') {
      if (!arg) throw new Error('Isi slug atau URL berita. Contoh: .jkt48news detail <slug-atau-url>')
      const d = await jkt48NewsDetail(arg)
      const caption = `📰 *${d.title || '(tanpa judul)'}*\n🗓️ ${d.date || '-'}\n\n${trimContent(d.content)}\n\n🔗 ${d.url}`
      if (d.images?.[0]) {
        await conn.sendMessage(m.chat, { image: { url: d.images[0] }, caption }, { quoted: m })
      } else {
        await conn.sendMessage(m.chat, { text: caption }, { quoted: m })
      }
    } else {
      const page = arg ? Number(arg) : 1
      const { page: p, total, items } = await jkt48NewsList(page)
      if (!total) throw new Error(`Tidak ada berita di halaman ${p}.`)
      const shown = items.slice(0, MAX_LIST)
      const body = shown.map((it, i) =>
        `${i + 1}. *${it.title}*\n   🗓️ ${it.date || '-'}\n   🔗 ${it.url}`
      ).join('\n\n')
      const more = total > MAX_LIST ? `\n\n_+${total - MAX_LIST} berita lain di halaman ini._` : ''
      await conn.sendMessage(m.chat, {
        text: `📰 *JKT48 News* — halaman ${p}\n\n${body}${more}\n\nKetik *.jkt48news detail <slug>* buat baca lengkap.`
      }, { quoted: m })
    }
    await m.react('✅').catch(() => { })
  } catch (e) {
    console.error('[JKT48NEWS]', e?.stack || e)
    await m.react('❌').catch(() => { })
    throw `Gagal mengambil JKT48 News:\n${e.message || e}`
  }
}

handler.help = ['jkt48news [halaman]', 'jkt48news detail <slug|url>']
handler.tags = ['info']
handler.command = /^jkt48news$/i
handler.limit = true
handler.register = true

export default handler
