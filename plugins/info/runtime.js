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

import os from 'node:os'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { monitorEventLoopDelay, performance } from 'node:perf_hooks'
import { AIRich } from '../../lib/airich.js'

const FOOTER = '© 𝙴𝚁𝙸𝙽𝙴-𝙰𝙸 ~ 𝚁𝚄𝙽𝚃𝙸𝙼𝙴'
const SAMPLE_MS = 30_000
const MAX_POINTS = 60

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const clamp = n => Math.max(0, Math.min(100, Number(n) || 0))
const pct = (a, b) => (b > 0 ? Number(clamp((a / b) * 100).toFixed(1)) : 0)
const sleep = ms => new Promise(r => setTimeout(r, ms))

function size(bytes) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = Math.max(0, Number(bytes) || 0), i = 0
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++ }
  return `${v.toFixed(i === 0 ? 0 : 2)} ${u[i]}`
}

function dur(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return `${d ? d + 'h ' : ''}${h ? h + 'j ' : ''}${m ? m + 'm ' : ''}${s % 60}d`
}

const lvl = p => (p >= 85 ? '#ef4444' : p >= 60 ? '#f59e0b' : '#22c55e')

const readNum = f => { try { const v = fs.readFileSync(f, 'utf8').trim(); return v === 'max' ? null : Number(v) } catch { return null } }

function containerMem() {
  let limit = readNum('/sys/fs/cgroup/memory.max'), used = readNum('/sys/fs/cgroup/memory.current')
  if (limit == null || used == null) {
    limit = readNum('/sys/fs/cgroup/memory/memory.limit_in_bytes')
    used = readNum('/sys/fs/cgroup/memory/memory.usage_in_bytes')
  }
  if (!limit || used == null || limit > os.totalmem() * 4) return null
  return { limit, used }
}

function getDisk() {
  try {
    const l = execFileSync('df', ['-kP', process.cwd()], { timeout: 3000, encoding: 'utf8' }).trim().split('\n')[1]?.split(/\s+/) || []
    const total = Number(l[1]) * 1024, used = Number(l[2]) * 1024
    return total > 0 ? { total, used } : null
  } catch { return null }
}

const cpuSnap = () => os.cpus().map(c => ({ idle: c.times.idle, total: Object.values(c.times).reduce((a, b) => a + b, 0) }))
function cpuDiff(a, b) {
  const cores = b.map((x, i) => {
    const dt = x.total - (a[i]?.total || 0), di = x.idle - (a[i]?.idle || 0)
    return dt > 0 ? Number(clamp(100 * (1 - di / dt)).toFixed(1)) : 0
  })
  return { cores, avg: Number((cores.reduce((s, v) => s + v, 0) / (cores.length || 1)).toFixed(1)) }
}

function ramPercent() {
  const c = containerMem()
  return c ? pct(c.used, c.limit) : pct(os.totalmem() - os.freemem(), os.totalmem())
}

function startSampler() {
  if (global.__rtSampler) return
  const h = monitorEventLoopDelay({ resolution: 20 })
  h.enable()
  global.__rtLag = h
  global.__rtHistory = []
  let prev = cpuSnap()
  const tick = () => {
    const now = cpuSnap()
    const cpu = cpuDiff(prev, now).avg
    prev = now
    const pm = process.memoryUsage()
    global.__rtHistory.push({
      t: Date.now(),
      cpu,
      ram: ramPercent(),
      heap: pct(pm.heapUsed, pm.heapTotal),
      lag: Number((h.mean / 1e6).toFixed(1)) || 0
    })
    if (global.__rtHistory.length > MAX_POINTS) global.__rtHistory.shift()
    h.reset()
  }
  tick()
  global.__rtSampler = setInterval(tick, SAMPLE_MS)
  global.__rtSampler.unref?.()
}
startSampler()

async function collect(m, conn, pingMs) {
  const a = cpuSnap(); await sleep(400); const cpu = cpuDiff(a, cpuSnap())
  const total = os.totalmem(), free = os.freemem()
  const cont = containerMem(), disk = getDisk(), pm = process.memoryUsage()
  const [l1, l5, l15] = os.loadavg()
  const ts = Number(m.messageTimestamp) * 1000
  const delay = ts && Date.now() - ts >= 0 && Date.now() - ts < 60000 ? Date.now() - ts : null

  const db = global.db?.data || {}
  const stats = Object.entries(db.stats || {})
  const cmdTotal = stats.reduce((s, [, v]) => s + (v.total || 0), 0)
  const cmdOk = stats.reduce((s, [, v]) => s + (v.success || 0), 0)
  const top = stats.sort((x, y) => (y[1].total || 0) - (x[1].total || 0)).slice(0, 5)
    .map(([name, v]) => ({ name: name.replace(/^.*[\\/]/, '').replace(/\.js$/, ''), total: v.total || 0 }))
  const chats = Object.keys(db.chats || {})
  const groups = chats.filter(j => j.endsWith('@g.us')).length
  const users = Object.values(db.users || {})
  const premium = users.filter(u => u?.premium).length
  const banned = users.filter(u => u?.banned).length
  const botJid = conn.user?.jid || conn.user?.id || ''
  const settings = db.settings?.[botJid] || {}
  const wsOpen = conn.ws?.socket?.readyState === 1 || conn.ws?.readyState === 1
  const selfMode = !!global.opts?.self
  const publicMode = !!settings.public && !selfMode

  const hist = global.__rtHistory || []
  const lagNow = global.__rtLag ? Number((global.__rtLag.mean / 1e6).toFixed(1)) || 0 : 0

  return {
    bot: global.namebot || 'ERINE-AI',
    botName: conn.user?.name || global.namebot || 'ERINE-AI',
    botNum: String(botJid).split('@')[0].split(':')[0] || '-',
    online: wsOpen || !!botJid,
    mode: selfMode ? 'SELF' : publicMode ? 'PUBLIC' : 'PRIVATE',
    ping: Math.round(pingMs), delay, lag: lagNow,
    botUp: Math.floor(process.uptime()), sysUp: Math.floor(os.uptime()),
    startedAt: Date.now() - Math.floor(process.uptime()) * 1000,
    cpu: cpu.avg, cores: cpu.cores,
    ram: cont ? pct(cont.used, cont.limit) : pct(total - free, total),
    ramText: cont ? `${size(cont.used)} / ${size(cont.limit)}` : `${size(total - free)} / ${size(total)}`,
    heapP: pct(pm.heapUsed, pm.heapTotal), heap: `${size(pm.heapUsed)} / ${size(pm.heapTotal)}`,
    rss: size(pm.rss), disk: disk ? pct(disk.used, disk.total) : 0, diskText: disk ? `${size(disk.used)} / ${size(disk.total)}` : 'N/A',
    load: `${l1.toFixed(2)} · ${l5.toFixed(2)} · ${l15.toFixed(2)}`,
    node: process.version, pid: process.pid, os: `${os.type()} ${os.release()} ${os.arch()}`,
    plugins: Object.keys(global.plugins || {}).length,
    users: users.length, premium, banned, chats: chats.length, groups,
    cmdTotal, cmdOk, cmdRate: cmdTotal ? pct(cmdOk, cmdTotal) : 100, top,
    hist, at: Date.now()
  }
}

function spark(points, color, id, maxHint = 100) {
  const W = 360, H = 64, pad = 4
  if (points.length < 2) return `<div class="wait">Mengumpulkan data riwayat… (sampel tiap ${SAMPLE_MS / 1000} detik)</div>`
  const max = Math.max(maxHint, ...points)
  const x = i => pad + (i * (W - pad * 2)) / (points.length - 1)
  const y = v => H - pad - (clamp((v / max) * 100) / 100) * (H - pad * 2)
  const line = points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = `${pad},${H - pad} ${line} ${W - pad},${H - pad}`
  const last = points[points.length - 1]
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="sp"><defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`
    + `<line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#1e293b" stroke-dasharray="3 4"/>`
    + `<polygon points="${area}" fill="url(#g${id})"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<circle cx="${x(points.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="3.5" fill="${color}"/></svg>`
}

const chart = (title, now, sub, svg) =>
  `<div class="k"><div class="l"><b>${esc(title)}</b><span>${esc(now)}</span></div>${svg}<div class="sb">${esc(sub)}</div></div>`

function donut(label, p, text) {
  const r = 26, c = 2 * Math.PI * r, d = (clamp(p) / 100) * c
  return `<div class="k dn"><svg viewBox="0 0 70 70"><circle cx="35" cy="35" r="${r}" fill="none" stroke="#1e293b" stroke-width="8"/>`
    + `<circle cx="35" cy="35" r="${r}" fill="none" stroke="${lvl(p)}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${d.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 35 35)"/>`
    + `<text x="35" y="39" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">${Math.round(p)}%</text></svg>`
    + `<b>${esc(label)}</b><small>${esc(text)}</small></div>`
}

function coreBars(cores) {
  const n = cores.length || 1, W = 360, H = 70, gap = 6, bw = Math.max(8, (W - gap * (n + 1)) / n)
  return `<svg viewBox="0 0 ${W} ${H + 16}" class="sp">` + cores.map((v, i) => {
    const h = Math.max(2, (v / 100) * H), x = gap + i * (bw + gap)
    return `<rect x="${x}" y="0" width="${bw}" height="${H}" rx="4" fill="#0f172a" stroke="#1e293b"/>`
      + `<rect x="${x}" y="${H - h}" width="${bw}" height="${h}" rx="4" fill="${lvl(v)}"/>`
      + `<text x="${x + bw / 2}" y="${H + 12}" text-anchor="middle" fill="#94a3b8" font-size="9">C${i + 1}</text>`
  }).join('') + '</svg>'
}

function hbars(rows) {
  if (!rows.length) return '<div class="wait">Belum ada data command.</div>'
  const max = Math.max(...rows.map(r => r.total), 1)
  return rows.map(r => `<div class="hb"><span>${esc(r.name)}</span><div class="bar"><i style="width:${(r.total / max) * 100}%"></i></div><em>${r.total}</em></div>`).join('')
}

const cell = (k, v, wide) => `<div class="k c"${wide ? ' style="grid-column:1/-1"' : ''}><small>${esc(k)}</small><b>${esc(v)}</b></div>`
const title = t => `<div class="t">${esc(t)}</div>`

function buildHtml(d) {
  const h = d.hist, snapshot = JSON.stringify({ botUp: d.botUp, sysUp: d.sysUp, at: d.at }).replace(/</g, '\\u003c')
  const span = h.length > 1 ? dur(Math.round((h[h.length - 1].t - h[0].t) / 1000)) : '-'
  const avg = a => (a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1) : '0')
  const hc = h.map(x => x.cpu), hr = h.map(x => x.ram), hh = h.map(x => x.heap), hl = h.map(x => x.lag)

  return `<style>
*{box-sizing:border-box;margin:0;font-family:Arial,sans-serif;user-select:none}
body{background:#020617;padding:8px;color:#fff}#a{max-width:430px;margin:0 auto}
.k{border:1px solid #1e3a8a;border-radius:13px;background:linear-gradient(145deg,#0b1730,#020617 85%);padding:9px 11px;margin-bottom:7px}
.h{display:flex;gap:12px;align-items:center;padding:13px;border-radius:18px;border:1px solid #2563eb;background:linear-gradient(135deg,#0b2259,#020617 78%);box-shadow:0 0 20px rgba(56,189,248,.25);margin-bottom:9px}
.x{flex:1;min-width:0}.x h1{font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.x p{font-size:10px;color:#a9c8ff;margin-top:2px}
.st{display:inline-flex;align-items:center;gap:5px;font-size:9px;letter-spacing:1.5px;margin-top:6px;color:${d.online ? '#22c55e' : '#ef4444'}}
.dot{width:7px;height:7px;border-radius:50%;background:${d.online ? '#22c55e' : '#ef4444'};box-shadow:0 0 9px currentColor}
.mode{font-size:9px;padding:3px 8px;border-radius:99px;border:1px solid #facc15;color:#facc15;margin-left:8px;letter-spacing:1px}
.pill{text-align:center;padding:7px 11px;border-radius:13px;background:#000;border:1px solid #facc15}.pill b{display:block;font-size:18px;color:#facc15}.pill small{font-size:8px;color:#d6e4ff;letter-spacing:1px}
.u{display:grid;grid-template-columns:1fr 1fr;gap:7px}.u .k{text-align:center}.u small{font-size:8px;letter-spacing:1px;color:#9cc2ff}.u b{display:block;font-size:15px;margin-top:3px}
.l{display:flex;justify-content:space-between;font-size:10px;font-family:monospace;margin-bottom:4px}.l b{color:#7db8ff}
.sp{width:100%;height:70px;display:block}.sb{font-size:8px;color:#64748b;margin-top:3px}.wait{font-size:10px;color:#94a3b8;padding:14px 0;text-align:center}
.t{font-size:9px;letter-spacing:2px;color:#facc15;margin:12px 3px 6px}
.s{display:grid;grid-template-columns:1fr 1fr;gap:7px}.s .k{margin:0}
.c{padding:7px 9px}.c small{display:block;font-size:8px;color:#9cc2ff;letter-spacing:1px}.c b{font-size:10px;font-family:monospace;word-break:break-word}
.d3{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.dn{text-align:center;margin:0}.dn svg{width:100%;max-width:78px}.dn b{display:block;font-size:9px;color:#7db8ff;margin-top:3px}.dn small{font-size:8px;color:#94a3b8}
.hb{display:flex;align-items:center;gap:6px;font-size:9px;margin:5px 0}.hb span{width:74px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#cbd5e1}.hb em{font-style:normal;width:30px;text-align:right;color:#fff}
.bar{flex:1;height:8px;border-radius:5px;background:#0f172a;border:1px solid #14264d;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,#1d4ed8,#38bdf8)}
.f{display:flex;justify-content:space-between;font-size:8px;color:#a9c8ff;padding:9px 4px 2px}
</style><div id="a">
<div class="h"><div class="x"><h1>${esc(d.botName)}</h1><p>${esc(d.bot)} · +${esc(d.botNum)}</p><div><span class="st"><span class="dot"></span>${d.online ? 'ONLINE' : 'OFFLINE'}</span><span class="mode">${d.mode}</span></div></div>
<div class="pill"><b>${d.ping} ms</b><small>PING</small></div></div>
<div class="u"><div class="k"><small>BOT UPTIME</small><b id="bu">-</b></div><div class="k"><small>SYSTEM UPTIME</small><b id="su">-</b></div></div>
${title('GRAFIK RIWAYAT · ' + span)}
${chart('CPU', d.cpu + '%', `rata-rata ${avg(hc)}% · ${h.length} sampel`, spark(hc, '#38bdf8', 'c'))}
${chart('RAM', d.ram + '%', `rata-rata ${avg(hr)}% · ${d.ramText}`, spark(hr, '#a78bfa', 'r'))}
${chart('HEAP NODE', d.heapP + '%', `${d.heap} · RSS ${d.rss}`, spark(hh, '#22c55e', 'h'))}
${chart('EVENT LOOP LAG', d.lag + ' ms', `rata-rata ${avg(hl)} ms`, spark(hl, '#f59e0b', 'l', 50))}
${title('PENGGUNAAN SEKARANG')}
<div class="d3">${donut('CPU', d.cpu, d.cores.length + ' core')}${donut('RAM', d.ram, d.ramText)}${donut('DISK', d.disk, d.diskText)}</div>
<div class="k" style="margin-top:7px"><div class="l"><b>BEBAN PER CORE</b><span>load ${esc(d.load)}</span></div>${coreBars(d.cores)}</div>
${title('STATUS BOT')}
<div class="d3">${donut('SUKSES CMD', d.cmdRate, `${d.cmdOk}/${d.cmdTotal}`)}${cell('PLUGIN', d.plugins)}${cell('COMMAND', d.cmdTotal)}</div>
<div class="s" style="margin-top:7px">${cell('USER', d.users)}${cell('PREMIUM', d.premium)}${cell('BANNED', d.banned)}${cell('CHAT / GRUP', d.chats + ' / ' + d.groups)}${cell('RESPON', d.delay == null ? '-' : d.delay + ' ms')}${cell('MODE', d.mode)}</div>
${title('TOP 5 COMMAND')}<div class="k">${hbars(d.top)}</div>
${title('SISTEM')}<div class="s">${cell('OS', d.os)}${cell('NODE.JS', d.node)}${cell('PID', d.pid)}${cell('START', new Date(d.startedAt).toLocaleString('id-ID', { hour12: false }))}</div>
<div class="f"><span>Snapshot saat command dijalankan</span><b>${esc(FOOTER)}</b></div></div>
<script>var D=${snapshot};function f(s){var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return(d?d+'h ':'')+(h?h+'j ':'')+(m?m+'m ':'')+s%60+'d'}
function t(){var e=Math.floor((Date.now()-D.at)/1000);bu.textContent=f(D.botUp+e);su.textContent=f(D.sysUp+e)}setInterval(t,1000);t();</script>`
}

function buildText(d) {
  return [
    `*${d.botName}* · ${d.online ? '🟢 ONLINE' : '🔴 OFFLINE'} · ${d.mode}`,
    '',
    `⏱️ Bot aktif : ${dur(d.botUp)}`,
    `🖥️ Sistem aktif : ${dur(d.sysUp)}`,
    `⚡ Ping : ${d.ping} ms · Lag loop : ${d.lag} ms`,
    '',
    `CPU ${d.cpu}% · RAM ${d.ram}% (${d.ramText})`,
    `Heap ${d.heap} · Disk ${d.disk}% (${d.diskText})`,
    '',
    `Plugin ${d.plugins} · Command ${d.cmdTotal} (${d.cmdRate}% sukses)`,
    `User ${d.users} · Premium ${d.premium} · Grup ${d.groups}`,
    '',
    FOOTER
  ].join('\n')
}

let handler = async (m, { conn }) => {
  const t0 = performance.now()
  await m.react('⏱️').catch(() => { })
  const ping = performance.now() - t0
  const d = await collect(m, conn, ping)

  try {
    const rich = new AIRich(conn)
    if (typeof rich.addSection !== 'function') throw new Error('AIRich.addSection tidak tersedia')
    if (typeof rich.setTitle === 'function') rich.setTitle(`${d.bot} Runtime`)
    rich.addSection({
      view_model: {
        __typename: 'GenAISingleLayoutViewModel',
        primitive: { __typename: 'FOAHtmlPrimitiveDemoDONOTUSE', trusted_sources: [], payload: buildHtml(d) }
      }
    })
    if (typeof rich.setFooter === 'function') rich.setFooter(FOOTER)
    await rich.send(m.chat, { quoted: m })
  } catch (e) {
    console.error('[RUNTIME]', e?.stack || e?.message || e)
    await m.reply(buildText(d))
  }
}

handler.help = ['runtime']
handler.tags = ['info']
handler.command = /^(runtime|uptime)$/i

export default handler
