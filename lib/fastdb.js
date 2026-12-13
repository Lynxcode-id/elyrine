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
import crypto from 'crypto'

export class FastJSONFile {
    constructor(file) {
        this.file = path.resolve(file)
        this.tmp = this.file + '.tmp'
        this.hash = null
        this.q = Promise.resolve()
    }
    async read() {
        let txt
        try { txt = await fs.promises.readFile(this.file, 'utf8') }
        catch (e) { if (e.code === 'ENOENT') return null; throw e }
        if (!txt || !txt.trim()) return null
        return JSON.parse(txt)
    }
    write(data) {
        const run = async () => {
            const s = JSON.stringify(data)
            const h = crypto.createHash('md5').update(s).digest('hex')
            if (h === this.hash) return
            await fs.promises.writeFile(this.tmp, s)
            await fs.promises.rename(this.tmp, this.file)
            this.hash = h
        }
        const p = this.q.then(run, run)
        this.q = p.catch(() => { })
        return p
    }
}
