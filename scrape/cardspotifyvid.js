/*
  ERINE-AI • ELYRINE
  WhatsApp Bot Multi-Device · Node.js ESM

  Developer   Arman Maulana (Lynx decode)
  Versi       2.0.7
  Lisensi     ELYRINE Source-Available Non-Commercial v1.0
  Copyright   © 2026 Arman Maulana

  Didirikan di atas Elyra Labs & ekosistemnya.
  Komunitas   General District (induk) · INF Project · Elyra Labs
  Engine      elyrine-baileys, fork Baileys yang dikustom
              sesuai kebutuhan bot ini.

  Dilarang menjual, menyewakan, atau merebrand tanpa
  izin tertulis dari developer. Jangan hapus kredit ini.
*/

import { createCanvas } from '@napi-rs/canvas'
import { spawn, execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { kit } from './cardspotify.js'

/**
 * cardspotifyvid({ cover, audio, title, artist, wm }) → video mp4 kartu music player
 *   cover  Buffer / URL / path (foto)
 *   audio  Buffer (sound; durasi, menit mulai → jalan → akhir otomatis dari sini)
 *   title  judul lagu
 *   artist nama pembuat
 *   wm     teks pill di bawah kartu (kosong = pill disembunyikan)
 * sukses: { status: true, buffer (mp4), duration }
 * gagal : { status: false, message }
 */

export const LIMIT = { minSec: 3, maxSec: 90 }

const W = 720
const H = 1280
const FPS = 10 // fps render (output tetap 30fps lewat ffmpeg)

/* koordinat hasil ukur piksel dari video contoh 720 x 1280 */
const L = {
  card: { x: 80, y: 163, w: 560, h: 953, r: 62, dark: 0.53 },
  cover: { x: 115, y: 196.5, w: 490, h: 490.5, r: 28 },
  title: { x: 115, base: 746, size: 25, clipR: 548 },
  artist: { x: 115, base: 783, size: 21, clipR: 605 },
  viz: { x: 569.5, step: 4.4, cy: 755.5, w: 2.3, n: 7 },
  bar: { x: 115, w: 490, cy: 832, h: 11 },
  time: { left: 115, right: 605, base: 862, size: 19 },
  star: { cx: 169.5, cy: 912.6 },
  rew: { x: 242, cy: 908.5 },
  fwd: { x: 427, cy: 908.5 },
  pause: { x1: 338, x2: 367, y: 883, w: 15, h: 50 },
  vol: { x: 163, w: 394, cy: 999.2, h: 8, level: 0.75 },
  pill: { cy: 1071, h: 50, cx: 360, size: 22, base: 1078 }
}
const WHITE = '#ffffff'
const DIM = 'rgba(255,255,255,0.62)'
const ICON = 'rgb(186,182,179)' // abu-abu solid, biar fill+stroke ikon tidak dobel transparan

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 1 << 24 }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr || err.message).trim().slice(-300))) : resolve(stdout)))
  })

/** durasi sound dalam detik (butuh ffprobe) */
export async function probeDuration(audio) {
  const dir = await mkdtemp(join(tmpdir(), 'csv-'))
  try {
    const f = join(dir, 'in.bin')
    await writeFile(f, audio)
    const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f])
    const d = parseFloat(String(out).trim())
    if (!isFinite(d) || d <= 0) throw new Error('durasi tidak terbaca')
    return d
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

const fmt = s => {
  s = Math.max(0, Math.floor(s))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

/* ───────── background blur (box blur manual, tanpa ctx.filter) ───────── */
function boxBlur(d, w, h, r) {
  const t = new Float32Array(d.length)
  const pass = (src, dst, horiz) => {
    const len = horiz ? w : h
    const lines = horiz ? h : w
    for (let l = 0; l < lines; l++) {
      for (let c = 0; c < 3; c++) {
        const idx = i => (horiz ? (l * w + i) : (i * w + l)) * 4 + c
        let acc = 0
        for (let k = -r; k <= r; k++) acc += src[idx(Math.min(Math.max(k, 0), len - 1))]
        for (let i = 0; i < len; i++) {
          dst[idx(i)] = acc / (2 * r + 1)
          acc += src[idx(Math.min(i + r + 1, len - 1))] - src[idx(Math.max(i - r, 0))]
        }
      }
    }
  }
  const a = Float32Array.from(d)
  for (let n = 0; n < 3; n++) {
    pass(a, t, true)
    pass(t, a, false)
  }
  for (let i = 0; i < d.length; i += 4) {
    d[i] = a[i]; d[i + 1] = a[i + 1]; d[i + 2] = a[i + 2]; d[i + 3] = 255
  }
}

function drawBackground(ctx, img) {
  const sw = 72
  const sh = 128
  const sc = createCanvas(sw, sh)
  const sx = sc.getContext('2d')
  kit.drawCover(sx, img, 0, 0, sw, sh)
  const data = sx.getImageData(0, 0, sw, sh)
  boxBlur(data.data, sw, sh, 3)
  sx.putImageData(data, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sc, 0, 0, W, H)
}

/* ───────── ikon ───────── */
function poly(ctx, pts, color, stroke) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineJoin = 'round'
  ctx.lineWidth = stroke
  ctx.fill()
  if (stroke) ctx.stroke()
}

function drawStar(ctx, cx, cy, color) {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? 6.4 : 13.6
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  poly(ctx, pts, color, 4)
}

function drawTransport(ctx) {
  const y = L.rew.cy
  for (const dx of [0, 29]) poly(ctx, [[L.rew.x + 2 + dx, y], [L.rew.x + 21.5 + dx, y - 12.3], [L.rew.x + 21.5 + dx, y + 12.3]], WHITE, 4)
  for (const dx of [0, 29]) poly(ctx, [[L.fwd.x + 2 + dx, y - 12.3], [L.fwd.x + 2 + dx, y + 12.3], [L.fwd.x + 21.5 + dx, y]], WHITE, 4)
  ctx.fillStyle = WHITE
  for (const x of [L.pause.x1, L.pause.x2]) {
    kit.roundRect(ctx, x, L.pause.y, L.pause.w, L.pause.h, 7.5)
    ctx.fill()
  }
}

function drawSpeaker(ctx, x, cy, waves, color) {
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(x, cy - 3.2)
  ctx.lineTo(x + 3.6, cy - 3.2)
  ctx.lineTo(x + 9.5, cy - 8)
  ctx.lineTo(x + 9.5, cy + 8)
  ctx.lineTo(x + 3.6, cy + 3.2)
  ctx.lineTo(x, cy + 3.2)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.1
  for (let i = 0; i < waves; i++) {
    const r = 5 + i * 4.2
    ctx.beginPath()
    ctx.arc(x + 9.5, cy, r, -0.75, 0.75)
    ctx.stroke()
  }
}

function drawAirplay(ctx, cx, cy) {
  ctx.strokeStyle = WHITE
  ctx.fillStyle = WHITE
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.3
  for (const r of [10.3, 6.2]) {
    ctx.beginPath()
    ctx.arc(cx, cy - 1, r, (135 * Math.PI) / 180, (405 * Math.PI) / 180)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(cx, cy - 4, 2.4, 0, Math.PI * 2)
  ctx.fill()
  poly(ctx, [[cx, cy - 1.5], [cx - 5.2, cy + 10.2], [cx + 5.2, cy + 10.2]], WHITE, 1.6)
}

/* ───────── layer statis (sekali render) ───────── */
async function buildBase(img, title, artist, wm) {
  const c = createCanvas(W, H)
  const ctx = c.getContext('2d')
  drawBackground(ctx, img)

  const k = L.card
  kit.roundRect(ctx, k.x, k.y, k.w, k.h, k.r)
  ctx.fillStyle = `rgba(0,0,0,${k.dark})`
  ctx.fill()

  const cv = L.cover
  ctx.save()
  kit.roundRect(ctx, cv.x, cv.y, cv.w, cv.h, cv.r)
  ctx.clip()
  kit.drawCover(ctx, img, cv.x, cv.y, cv.w, cv.h)
  ctx.restore()

  await kit.drawClipped(ctx, title, L.title.x, L.title.base, L.title.size, 'bold', WHITE, L.title.clipR, 46, 1)
  await kit.drawClipped(ctx, artist, L.artist.x, L.artist.base, L.artist.size, 'bold', DIM, L.artist.clipR, 46, 1)

  const b = L.bar
  kit.roundRect(ctx, b.x, b.cy - b.h / 2, b.w, b.h, b.h / 2)
  ctx.fillStyle = 'rgba(255,255,255,0.2)'
  ctx.fill()

  drawStar(ctx, L.star.cx, L.star.cy, ICON)
  drawTransport(ctx)

  const v = L.vol
  kit.roundRect(ctx, v.x, v.cy - v.h / 2, v.w, v.h, v.h / 2)
  ctx.fillStyle = 'rgba(255,255,255,0.23)'
  ctx.fill()
  ctx.save()
  kit.roundRect(ctx, v.x, v.cy - v.h / 2, v.w, v.h, v.h / 2)
  ctx.clip()
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillRect(v.x, v.cy - v.h / 2, v.w * v.level, v.h)
  ctx.restore()
  drawSpeaker(ctx, 122.5, 996.5, 0, ICON)
  drawSpeaker(ctx, 574, 996.5, 3, ICON)

  const text = String(wm || '').trim()
  if (text) {
    const p = L.pill
    const tw = kit.measureRuns(ctx, text, p.size, 'bold')
    const w = 21 + 23 + 13 + tw + 25
    const x = p.cx - w / 2
    kit.roundRect(ctx, x, p.cy - p.h / 2, w, p.h, p.h / 2)
    ctx.fillStyle = 'rgba(255,255,255,0.15)'
    ctx.fill()
    drawAirplay(ctx, x + 21 + 11.5, 1070)
    await kit.drawRuns(ctx, text, x + 21 + 23 + 13, p.base, p.size, 'bold', WHITE)
  }
  return c
}

/* ───────── layer dinamis per frame ───────── */
const VIZ = [[1.7, 0.2], [2.3, 1.4], [1.1, 2.6], [2.9, 0.7], [1.9, 3.3], [2.6, 4.1], [1.4, 5.2]]

async function drawDynamic(ctx, t, dur) {
  const cur = Math.min(t, dur)
  const p = cur / dur

  const b = L.bar
  ctx.save()
  kit.roundRect(ctx, b.x, b.cy - b.h / 2, b.w, b.h, b.h / 2)
  ctx.clip()
  ctx.fillStyle = WHITE
  ctx.fillRect(b.x, b.cy - b.h / 2, b.w * p, b.h)
  ctx.restore()

  const tm = L.time
  const left = fmt(cur)
  const right = '-' + fmt(Math.max(0, dur - cur))
  await kit.drawRuns(ctx, left, tm.left, tm.base, tm.size, 'semibold', DIM)
  await kit.drawRuns(ctx, right, tm.right - kit.measureRuns(ctx, right, tm.size, 'semibold'), tm.base, tm.size, 'semibold', DIM)

  const z = L.viz
  ctx.strokeStyle = WHITE
  ctx.lineCap = 'round'
  ctx.lineWidth = z.w
  for (let i = 0; i < z.n; i++) {
    const [f, ph] = VIZ[i]
    const h = 7 + 13 * (0.5 + 0.5 * Math.sin(2 * Math.PI * f * t + ph))
    const x = z.x + i * z.step
    ctx.beginPath()
    ctx.moveTo(x, z.cy - h / 2)
    ctx.lineTo(x, z.cy + h / 2)
    ctx.stroke()
  }
}

export default async function cardspotifyvid(options) {
  let dir = null
  try {
    const o = Object.assign({}, options || {})
    const title = String(o.title || '').trim()
    const artist = String(o.artist || '').trim()
    if (!title) return { status: false, message: 'Judul lagu kosong' }
    if (!artist) return { status: false, message: 'Nama artis kosong' }
    if (!o.cover) return { status: false, message: 'Foto cover kosong' }
    if (!o.audio) return { status: false, message: 'Sound kosong' }

    const dur = o.duration || (await probeDuration(o.audio))
    if (dur < LIMIT.minSec) return { status: false, message: `Sound terlalu pendek (min ${LIMIT.minSec} detik)` }
    if (dur > LIMIT.maxSec) return { status: false, message: `Sound terlalu panjang (maks ${LIMIT.maxSec} detik, sound kamu ${fmt(dur)})` }

    await kit.ensureFonts()
    if (kit.EMOJI_TEST.test(title + artist + (o.wm || ''))) await kit.loadEmojiMap()

    const img = await kit.loadSrc(o.cover, 'cover')
    if (!img) return { status: false, message: 'Foto cover tidak bisa dibaca' }

    const base = await buildBase(img, title, artist, o.wm)

    dir = await mkdtemp(join(tmpdir(), 'csv-'))
    const audioFile = join(dir, 'audio.bin')
    const outFile = join(dir, 'out.mp4')
    await writeFile(audioFile, o.audio)

    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-i', audioFile,
      '-map', '0:v', '-map', '1:a',
      '-vf', 'fps=30,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
      '-movflags', '+faststart', '-shortest',
      outFile
    ], { stdio: ['pipe', 'ignore', 'pipe'] })
    let err = ''
    ff.stderr.on('data', d => (err += d))
    ff.stdin.on('error', () => {})
    const done = new Promise((resolve, reject) => {
      ff.on('error', reject)
      ff.on('close', code => (code === 0 ? resolve() : reject(new Error('ffmpeg gagal: ' + err.trim().slice(-300)))))
    })
    done.catch(() => {})

    const frame = createCanvas(W, H)
    const fx = frame.getContext('2d')
    const total = Math.ceil(dur * FPS) + 1
    for (let i = 0; i < total; i++) {
      fx.drawImage(base, 0, 0)
      await drawDynamic(fx, i / FPS, dur)
      const jpg = await frame.encode('jpeg', 90)
      if (!ff.stdin.write(jpg)) await Promise.race([once(ff.stdin, 'drain'), done])
    }
    ff.stdin.end()
    await done

    return { status: true, buffer: await readFile(outFile), duration: dur }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Proses gagal' }
  } finally {
    if (dir) rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
