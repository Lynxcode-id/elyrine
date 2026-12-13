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

let version = 0
export const bumpPlugins = () => { version++ }

export function wrapRegistry(obj = {}) {
    return new Proxy(obj, {
        set(t, k, v) { t[k] = v; version++; return true },
        deleteProperty(t, k) { const r = Reflect.deleteProperty(t, k); version++; return r }
    })
}

const esc = s => s.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')

export function computeMatch(_prefix, text) {
    return (_prefix instanceof RegExp ?
        [[_prefix.exec(text), _prefix]] :
        Array.isArray(_prefix) ?
            _prefix.map(p => {
                const re = p instanceof RegExp ? p : new RegExp(esc(p))
                return [re.exec(text), re]
            }) :
            typeof _prefix === 'string' ?
                [[new RegExp(esc(_prefix)).exec(text), new RegExp(esc(_prefix))]] :
                [[[], new RegExp]]
    ).find(p => p[1])
}

function fastCommands(plugin) {
    if (typeof plugin !== 'function') return null
    const c = plugin.command
    if (typeof c === 'string') return [c.toLowerCase()]
    if (Array.isArray(c) && c.every(x => typeof x === 'string')) return c.map(x => x.toLowerCase())
    return null
}

function build(plugins) {
    const always = [], byCmd = new Map()
    let i = 0
    for (const name of Object.keys(plugins)) {
        const plugin = plugins[name]
        const e = { name, plugin, i: i++, file: null }
        if (!plugin) continue
        const hooked = typeof plugin.all === 'function' || typeof plugin.before === 'function'
        const cmds = !hooked && !plugin.customPrefix ? fastCommands(plugin) : null
        if (cmds) {
            for (const c of new Set(cmds)) {
                const l = byCmd.get(c)
                if (l) l.push(e); else byCmd.set(c, [e])
            }
        } else if (hooked) always.push(e)
        else if (typeof plugin === 'function' && plugin.command != null && typeof plugin.command !== 'function') {
            always.push(e)
        }
    }
    return { src: plugins, ver: version, always, byCmd, hasFast: byCmd.size > 0 }
}

let idx = null
export function getIndex() {
    if (idx && idx.ver === version && idx.src === global.plugins) return idx
    return (idx = build(global.plugins))
}

export function fastMatchList(index, parsed) {
    if (!parsed.length || !index.hasFast) return []
    const seen = new Map()
    for (const p of parsed) {
        const list = index.byCmd.get(p.command)
        if (!list) continue
        for (const e of list) if (!seen.has(e)) seen.set(e, p)
    }
    if (!seen.size) return []
    return [...seen].map(([e, p]) => ({ e, p })).sort((a, b) => a.e.i - b.e.i)
}
