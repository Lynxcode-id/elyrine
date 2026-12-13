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

import { watchFile, unwatchFile } from 'fs'
import chalk from './lib/chalk.js'
import { fileURLToPath } from 'url'
import moment from 'moment-timezone'

let wktuwib = moment.tz('Asia/Jakarta').format('HH:mm:ss') + ' WIB';
let wktuwita = moment.tz('Asia/Makassar').format('HH:mm:ss') + ' WITA';
let wktuwit = moment.tz('Asia/Jayapura').format('HH:mm:ss') + ' WIT';
global.gabung = wktuwib + '\n' + wktuwita + '\n' + wktuwit;
let d = new Date(new Date + 3600000)
let locale = 'id'

let weton = ['Pahing', 'Pon', 'Wage', 'Kliwon', 'Legi'][Math.floor(d / 84600000) % 5]
let week = d.toLocaleDateString(locale, { weekday: 'long' })
let date = d.toLocaleDateString(locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});

const more = String.fromCharCode(8206)
const readMore = more.repeat(4001)

global.pairing = '6282'
global.owner = [['62883', 'Arman Maulana (Lynx decode)', true]]
global.prems = []
global.nomorbot = '62882' 
global.nomorown = '62882' 

global.readMore = readMore
global.author = 'Arman Maulana (Lynx decode)'
global.sessionId = 'erine'
global.sessionDir = 'sessions'
global.autoFollowChannel = false
global.namebot = 'ERINE-AI'
global.wm = '© ERINE-AI • Arman Maulana (Lynx decode)'
global.watermark = wm
global.botdate = `⫹⫺ DATE: ${week} ${date}\n⫹⫺ 𝗧𝗶𝗺𝗲: ${wktuwib}`
global.bottime = `T I M E : ${wktuwib}`
global.week = `${week} ${date}`
global.wibb = `${wktuwib}`
global.stickpack = 'ERINE-AI • ELYRINE'
global.stickauth = 'lynx decode, whatsapp bot baileys'

global.stickerConfig = {
  packName: global.stickpack,
  publisher: global.stickauth,
  ai: true
}

global.community = {
  parent: 'General District',
  dev: ['INF Project', 'Elyra Labs']
}
global.developer = 'Arman Maulana (Lynx decode)'

global.sig = '-'
global.sgh = '-'
global.sgc = 'https://whatsapp.com/channel/0029Vb2qO9Q5vKAGd2t7ap1F'
global.sgw = '-'
global.sdc = '-'
global.sfb = '-'
global.snh = '-'

global.pdana = 'MASUKKAN_APIKEYMU_SINI'
global.qris = 'https://api.ryzumi.net/assets/images/qris.png'
global.psaweria = 'MASUKKAN_APIKEYMU_SINI'

global.brand = 'ERINE-AI'

global.wait = global.proses = [
  '🌱 ERINE-AI',
  'Sedang memproses permintaanmu...',
  '',
  '⌁ Connecting to AI engine',
  '⌁ Please wait a moment.',
].join('\n')

global.eror = global.error = [
  '🌱 ERINE-AI',
  'Something went wrong.',
  '',
  '{errorMessage}',
  '',
  '◦ Status: Failed',
  '◦ Engine: {provider}',
  '',
  'Silakan coba beberapa saat lagi.',
].join('\n')

global.limitHabis = [
  '🌱 ERINE-AI',
  'Your AI limit has been reached.',
  '',
  'Limit tersisa: {limit}',
  '',
  'Silakan tunggu reset limit',
  'atau gunakan akses premium.',
  '',
  'ERINE-AI © INF PROJECT',
].join('\n')

global.sukses = [
  '🌱 ERINE-AI',
  'Response generated successfully.',
  '',
  '{response}',
  '',
  '✓ Completed · {processingTime}',
  '',
  'Powered by ERINE-AI',
].join('\n')

global.APIs = {
  ryzumi: 'https://api.ryzumi.net',
  theresav: 'https://api.theresav.eu',
  lynxapis: 'https://lynxapis.my.id',
  yonz: 'https://api.yonz.cloud',
  xrina: 'https://apiii-xrina.my.id',
  nexray: 'https://api.nexray.eu.cc',
  jerexd: 'https://api.jerexd.my.id',
  jagoan: 'https://api.jagoanproject.com',
  apicloud: 'https://api-cloud.my.id',
  haidarxd: 'https://api.haidarxd.my.id',
  rizkyrohan: 'https://rizkyrohan.ai.id',
}

global.APIKeys = {
  'https://api.theresav.eu': 'bBOYF',
  'https://catbox.moe': '2803f9fedb5557c59bd9378c4',
  'https://c.termai.cc': 'AIzaBj7z2z3xBjsk',
  'https://api.yonz.cloud': '6A98',
  'https://api.jerexd.my.id': 'KG0HsoxL8nviCYt_',
  'https://api.jagoanproject.com': 'jg_T7s1gSFnjWOKunapCVzEMa_S',
  'https://lynxstore.my.id': 'Login_pake_google_ambil_keys_musendiri_supaya nokosnya_berfungsi',
  'https://api.haidarxd.my.id': 'haidarapis-6df0bfbeb05149f2839796b20e1f615c',
  'https://rizkyrohan.ai.id': 'MASUKKAN_APIKEYMU_SINI',
}

global.elyraStore = {
  baseUrl: 'https://www.elyrastore.web.id',
  apiKey: 'MASUKKAN_APIKEYMU_SINI', // Apikey isi disini jg
  timeoutMs: 25000,
  footer: '© 2026 ELYRA STORE · Elyrine',
  adminNumbers: ['62882'], // No owner
  logChannelJid: '', // Idch pastikan bot admin disaluran itu
  logJid: '', // idgc buat notif ke grup private lu bareng bot
  allowPasswordInGroup: false // ga usah lu hidupin tolol ntr kode otp pembeli lu bocor
}

global.thumb = 'https://telegra.ph/file/cce9ab4551f7150f1970d.jpg'
global.thumb2 = 'https://telegra.ph/file/26b515d170f1e599f78a7.jpg'
global.thumbbc = 'https://telegra.ph/file/05f874dc87f7e27fa8127.jpg'
global.giflogo = 'https://telegra.ph/file/a46ab7fa39338b1f54d5a.mp4'
global.thumblvlup = 'https://telegra.ph/file/a3e66e0fa840b08236c75.jpg'
global.dmsg = true

global.dpptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
global.ddocx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
global.dxlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
global.dpdf = 'application/pdf'
global.drtf = 'text/rtf'
global.djson = 'application/json'

global.dmenut = 'ଓ═┅═━–〈'
global.dmenub = '┊↬'
global.dmenub2 = '┊'
global.dmenuf = '┗––––––––––✦'

global.dashmenu = '┅━━━═┅═❏ *ღ *DASHBOARD* ღ* ❏═┅═━━━┅'
global.cmenut = '❏––––––『'
global.cmenuh = '』––––––'
global.cmenub = '┊❀'
global.cmenuf = '┗━═┅═━––––––๑\n'
global.cmenua = '\n⌕ ❙❘❙❙❘❙❚❙❘❙❙❚❙❘❙❘❙❚❙❘❙❙❚❙❘❙❙❘❙❚❙❘ ⌕\n     '
global.pmenus = '┊'

global.htki = '––––––『'
global.htka = '』––––––'
global.lopr = 'Ⓟ'
global.lolm = 'Ⓛ'
global.htjava = '⫹⫺'
global.hsquere = ['⛶', '❏', '⫹⫺']

global.multiplier = 0

global.digitalocean = {
  token: '',
  region: 'sgp1',
  image: 'ubuntu-22-04-x64',
  tags: ['elyrine-bot'],
  sellers: [],
  plans: {
    vps1g1c: { size: 's-1vcpu-1gb', ram: '1GB', cpu: '1 vCPU' },
    vps2g1c: { size: 's-1vcpu-2gb', ram: '2GB', cpu: '1 vCPU' },
    vps2g2c: { size: 's-2vcpu-2gb', ram: '2GB', cpu: '2 vCPU' },
    vps4g2c: { size: 's-2vcpu-4gb', ram: '4GB', cpu: '2 vCPU' },
    vps8g4c: { size: 's-4vcpu-8gb', ram: '8GB', cpu: '4 vCPU' }
  }
}

global.vercel = {
  token: process.env.VERCEL_TOKEN || '',
  teamId: ''
}

global.linode = {
  token: process.env.LINODE_TOKEN || '',
  region: 'ap-south',
  image: 'linode/ubuntu22.04'
}

const WA_BROWSER_PRESETS = {
  macos:   ['Mac OS',  'Chrome', '14.4.1'],
  android: ['Android', 'Chrome', '14.0.0'],
  windows: ['Windows', 'Chrome', '10.0.22631'],
  ubuntu:  ['Ubuntu',  'Chrome', '22.04.4']
}
const WA_BROWSER_PRESET = 'macOS'
const WA_BROWSER_CUSTOM = null

global.waBrowser = WA_BROWSER_CUSTOM
  || WA_BROWSER_PRESETS[String(process.env.WA_BROWSER || WA_BROWSER_PRESET).toLowerCase()]
  || WA_BROWSER_PRESETS.macos

let file = fileURLToPath(import.meta.url)
watchFile(file, () => {
  unwatchFile(file)
  console.log(chalk.redBright("Update 'config.js'"))
  import(`${file}?update=${Date.now()}`)
})
