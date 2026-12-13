# ERINE-AI

Bot WhatsApp berbasis **elyrine-baileys** (fork Baileys milik Elyra Labs).

- **Developer:** Arman Maulana (Lynx decode)
- **Komunitas:** General District (induk) · INF Project · Elyra Labs
- Base awal: RyzumiMD-ESM (ShirokamiRyzen, GPL-3.0) — credit asli dipertahankan.

## Jalankan
```bash
npm i
cp config.example.js config.js   # isi owner, nomor bot (pairing), dll
npm start                        # scan QR, atau isi global.pairing untuk pairing code
# jalankan SELALU lewat `node index.js` / `npm start` — jangan jalankan main.js langsung & jangan dobel proses
```
Cek syntax: `npm test`

## Struktur
```
lib/function.js      satu-satunya lib (converter, exif, upload, store, helper socket, engine elyrine-baileys)
handler.js           pemroses pesan
plugins/<folder>/    plugin per kategori (owner/, downloader/, group/, ai/, tool/, ...)
plugins/system/      plugin otomatis (before/all): afk, premium, expired, allfake, ...
```
Folder otomatis jadi tag menu bila plugin belum punya `handler.tags`.

## Tambah plugin (owner)
```
.addplugin downloader|nama_plugin        (reply kode, atau tulis kode di baris bawah)
.addplugin owner|cekapi.js               (".js" otomatis, tidak dobel)
.addplugin tool|x --force                (timpa yang sudah ada)
```
Syntax dicek dulu, lalu plugin langsung aktif tanpa restart.
Lainnya: `.listplugin [folder]` · `.getplugin folder/nama` · `.df folder/nama`

## Perbaikan dari base lama
- DB ditulis tiap 2 dtk + `find -delete` ke seluruh tmpdir OS → kini 30 dtk & hanya `./tmp` milik bot
- `NODE_TLS_REJECT_UNAUTHORIZED=0` selalu aktif → kini opsional (`--insecure-tls`)
- `groupsUpdate` memakai variabel `m` yang tidak ada (crash) → diperbaiki
- Event `call` diperlakukan sebagai objek padahal array (anti-call tak pernah jalan) → diperbaiki
- Dependency hilang di package.json (`form-data`, `pino`, `ws`) → ditambah
- `owner/df`: variabel `usedPrefix`/`command` tidak terdefinisi; `owner/sf` crash tanpa reply → diperbaiki
- `rl.listenerCount()` tanpa argumen; folder `tmp` tak dibuat otomatis → diperbaiki
- **Bad MAC** — penyebab di base lama & perbaikannya:
  - `index.js` saat restart fork worker baru sebelum yang lama mati, lalu handler `exit` fork lagi → 2–3 bot satu sesi. Kini restart menunggu worker lama exit.
  - `getMessage` memanggil variabel `store` yang tidak ada → retry pesan gagal. Kini membaca cache pesan.
  - `.clearsession` menghapus pre-key & app-state saat bot hidup. Kini jadi `.fixsession` (dry-run dulu, hanya `session-*`/`sender-key-*`, lalu restart).
  - Socket dibuat ulang manual tiap disconnect. Kini `autoReconnect` elyra: socket lama di-end dulu, backoff + jitter.
  - Tambahan: lock file sesi (`sessions/.erine.lock`) menolak proses kedua, connection watchdog, penghitung Bad MAC di log.
- Engine diganti ke `elyrine-baileys` (satu-satunya paket Baileys; plugin juga import dari sana). Auto-follow channel bawaan elyra dimatikan (opt-in: `global.autoFollowChannel = true`).
- LID → nomor kini memakai `findUserId()` bila cache grup tidak punya.
