# Changelog

## 2.3.7 - 2026-12-13

Patch bump (2.3.0 -> 2.3.7). Cleanup pass + ports `ffsquad.js` from master, following manual cleanup already done by the maintainer on this build.

- feat(maker): `ffsquad.js` ported from master — generates a Free Fire squad lobby card locally (own canvas renderer) instead of calling an external API.
- fix(music): `plugins/music/play.js`, `playch.js`, `play2.js`, `plugins/tools/callplay.js` — `scrape/savetube.js` (a scraper) was removed by the maintainer; these now use the new `lib/ytaudio.js` instead, same REST-only engine as `plugins/downloader/ytmp3.js` (InfApis, LynxApis fallback). No functional change to the commands, no scraping involved.
- chore: removed `plugins/maker/fakecam.js`, `fakeplaylist.js`, `timpateks.js` — their template assets (`scrape/camscreen.js`, `fakeplaylist.js`, `timpateks.js`) were removed by the maintainer, so the commands are gone too instead of failing at runtime.
- chore: removed unused leftovers: `opencode-url.txt`, `plugins/owner/opencode.js`, `plugins/tools/amexport.js` + `scrape/amexport.js`, `scrape/lockmusic.js`, `scrape/ytultra.js`, stray `.bak` files, and stale `database/am-cookie.json` / `database/musicsambutan`.
- security: `plugins/owner/snip.js` — real API key replaced with a placeholder.
- chore: every explanatory comment (JSDoc usage blocks, section dividers, the old license header) stripped from all 500+ JS files. Only lines that are pure comment (no code on the same line) were removed, verified with `node --check` on every file afterward — zero syntax errors, zero broken imports.
- chore: every file now opens with a single line, `// © ERINE-AI • ELYRINE v2.3.7`, instead of the old 21-line header block.

## 2.3.0 - 2026-12-13

Ports the master backup (2026-12-12) into the public/release build.

- feat(handler): plugin matching now goes through `lib/pluginindex.js` (`computeMatch`, `fastMatchList`, `wrapRegistry`, `bumpPlugins`) — only plugins relevant to a message are checked instead of looping every registered plugin on every incoming message.
- feat(handler): `groupView()` caches group participant/admin lookups for 15s, avoiding repeated O(n) scans on large groups.
- feat(handler): nokos mode — a group with `nokosOnly` set only runs plugins tagged `store`, unless a plugin opts in with `plugin.nokosAllowed = true`.
- feat(handler): welcome/leave messages can use a custom thumbnail via `lib/wlthumb.js`.
- perf(handler): `printLog()` and `conn.readMessages()` are no longer awaited (fire-and-forget).
- feat(function): `sendGuard` (`lib/sendguard.js`) paces outgoing sends and retries rate-limited sends without double-firing requests.
- feat(function): `msgIndex` (Map, capped at 3000 entries) gives O(1) message lookup, replacing a full chat×message scan.
- feat(function): group metadata cache (`gmCache`, 15 min TTL) and a dedicated `msgRetryCounterCache`.
- fix(function): media the bot sends itself via `relayMessage` (downloader results, video badges, etc.) is now recorded in the media cache — fixes replies to the bot's own media (e.g. `.tomp3` on a bot-sent video) failing to resolve.
- feat(reconnect): new reconnect manager (`lib/reconnect.js`) replaces Baileys' built-in watchdog. Only a logout (401) stops the bot for good; 403/440 retry slowly (`onFatal`); after repeated failures or no successful `open` for 10 minutes, the process restarts itself (`onEscalate`, default 12 consecutive failures).
- feat(main): `lib/fastdb.js` (`FastJSONFile`) replaces `lowdb`/`JSONFile` for the bot's datastore.
- feat(main): `lib/housekeeper.js` runs periodic maintenance, started alongside the memory watchdog.
- chore(main): local `lib/chalk.js` shim replaces the `chalk` npm dependency in `main.js` and `config.js`.
- perf(index): worker forks now set `MALLOC_ARENA_MAX=2` and `MALLOC_TRIM_THRESHOLD_=131072` to cut glibc malloc RSS overhead.
- feat(index): `bootstrap.js` (`ensureDeps()`) runs on startup and on every worker restart; `yargs`/loader/perf imports are now dynamic with a fallback if they fail to load.
- feat(group/kick): full LID/PN-aware kick handling — rewritten to resolve the right JID form, retries once on stale group metadata, and checks the actual kick status code instead of assuming success.
- refactor(downloader/capcutdl): scraping logic moved out into `scrape/capcut.js`; the plugin is now a thin wrapper.
- feat(downloader/ytmp3): primary engine switched to InfApis (retry, browser-like headers, response content-type validation, duration/quality metadata). LynxApis kept as a REST-only fallback if InfApis fails — no scraping involved.
- feat(store): `_elyrastore.js` and `nokosmode.js` updated for the new nokos-mode gating in `handler.js`.
- feat(config): added multi-timezone clock (`global.gabung`, WITA/WIT), `weton`, `stickerConfig`, `community`, `developer`, `brand`, menu-style strings (`dmenu*`, `cmenu*`, `dashmenu`, `pmenus`, `hsquere`), and document MIME constants (`dpptx`, `ddocx`, `dxlsx`, `dpdf`, `drtf`, `djson`). New `global.APIs.rizkyrohan` entry; its API key and `global.elyraStore.apiKey` ship as `'MASUKKAN_APIKEYMU_SINI'` placeholders, not the maintainer's real keys. Existing secrets, owner numbers and branding strings are untouched.
- feat: ~57 new modules/plugins folded in from the master backup — groups (`goodbye`, `joinrequest`, `label`, `swgc`), owner tools (`errwatch`, `getlog`, `jadiadminch`, `joingc`, `listgcbot`, `opencode`, `sewa`, `snip`, `testsesi`), maker (`globalml`, `lyricsdev`, `musicblend`, `pelet`, `pelet2`, `profileig`, `profiletiktok`, `timoty`, `timpateks`, `youdied`), info (`jkt48`, `runtime`), sticker (`stickeraudiosl`), tools (`amexport`), uploader (`tourlgh`), plus their `scrape/` dependencies.
- chore: removed the AmRender feature entirely (`lib/amrender.js`, `plugins/owner/amrender.js`) at the maintainer's request.
- not ported (excluded on purpose, not a mistake): `plugins/owner/elyrine-repo.js`, `elyrinepush.js`; `plugins/maker/cardspotify.js`, `cardspotifyvid.js`, `fakech.js`, `ffgirl.js`, `flock.js`, `ftweet.js`, `glassspotify.js`, `glassspotifyvid.js` (+ `lib/glassspotify-shared.js`); `plugins/music/play3.js`, `play4.js`, `playch2.js`; `plugins/downloader/amfind.js`, `capcut2.js`; `plugins/premium/alightmotion2.js`, `ambulk.js`, `nftoken2.js`; and their matching `scrape/` files.
- checked with `node --check` and an import-resolution scan only; not run against a live WhatsApp session.
