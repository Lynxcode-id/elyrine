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

let real = null
try {
  real = (await import('chalk')).default
} catch (e) {
  console.warn('[chalk] paket "chalk" tidak ditemukan, log tanpa warna. Jalankan: npm install')
}

const plain = (...a) => a.map(v => (typeof v === 'string' ? v : String(v))).join(' ')

const COLOR_FN = new Set(['rgb', 'hex', 'bgRgb', 'bgHex', 'ansi256', 'bgAnsi256'])
const make = (name = '') => new Proxy(plain, {
  get: (t, p) => (p === 'level' ? 0 : p === 'supportsColor' ? false : make(String(p))),
  apply: (t, _this, args) => (COLOR_FN.has(name) ? make() : plain(...args))
})

const chalk = real || make()
export default chalk
