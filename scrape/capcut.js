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

import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import readline from 'readline/promises';
import { pipeline } from 'stream/promises';
import { pathToFileURL } from 'url';

const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const REFERER = 'https://www.capcut.com/';
const TIMEOUT = 60000;
const MAX_SIZE = 150 * 1024 * 1024;

const CAPCUT_RE = /^https?:\/\/([a-z0-9-]+\.)?capcut\.com\//i;

const capcut = async (url) => {
    const { data: html, status } = await axios.get(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        timeout: TIMEOUT,
        validateStatus: () => true
    });
    if (status !== 200) throw new Error(`Gagal: ${status}`);

    const $ = cheerio.load(html);
    const video = $('link[rel="preload"][as="video"]').attr('href');
    if (!video) throw new Error('URL video nggak ketemu');

    return {
        title: $('meta[property="og:title"]').attr('content') || $('title').text(),
        desc: $('meta[name="description"]').attr('content'),
        cover: $('meta[property="og:image"]').attr('content'),
        video
    };
};

const mediaHeaders = {
    'User-Agent': UA,
    'Referer': REFERER,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9'
};

const fetchBuffer = async (mediaUrl) => {
    const res = await axios.get(mediaUrl, {
        headers: mediaHeaders,
        responseType: 'arraybuffer',
        timeout: TIMEOUT * 2,
        maxContentLength: MAX_SIZE,
        maxBodyLength: MAX_SIZE
    });
    const buffer = Buffer.from(res.data);
    if (!buffer.length) throw new Error('File yang diterima kosong');
    return buffer;
};

const download = async (videoUrl, file) => {
    const res = await axios.get(videoUrl, {
        headers: mediaHeaders,
        responseType: 'stream',
        timeout: TIMEOUT * 2
    });
    await pipeline(res.data, fs.createWriteStream(file));
};

const capcutDownloader = async (url, { buffer = true } = {}) => {
    if (!CAPCUT_RE.test(String(url || ''))) throw new Error('Link nggak valid, harus dari capcut.com');
    const data = await capcut(url);
    const id = url.split('/').filter(Boolean).pop().split('?')[0];
    const result = { id, ...data };
    if (buffer) result.buffer = await fetchBuffer(data.video);
    return result;
};

const ask = async () => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Masukin link CapCut: ');
    rl.close();
    return answer.trim();
};

const main = async () => {
    const url = process.argv[2] || await ask();

    if (!CAPCUT_RE.test(url)) {
        console.error('Link nggak valid, harus dari capcut.com');
        process.exit(1);
    }

    console.log('Scraping...');
    const res = await capcut(url);
    console.log({ title: res.title, desc: res.desc, cover: res.cover });

    const id = url.split('/').filter(Boolean).pop().split('?')[0];
    const file = `capcut_${id}.mp4`;

    console.log('Downloading...');
    await download(res.video, file);
    console.log(`Done: ${file}`);
};

export { capcut, capcutDownloader, fetchBuffer, download, CAPCUT_RE, UA };
export default capcutDownloader;

const isMain =
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
    main().catch((e) => {
        console.error(e.message);
        process.exit(1);
    });
}
