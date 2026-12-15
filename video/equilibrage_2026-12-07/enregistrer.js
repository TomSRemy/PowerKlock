#!/usr/bin/env node
/* Enregistre film.html en vidéo (Playwright + Chromium déjà installés, ffmpeg).
   Aperçu léger par défaut : 960 × 540, 15 i/s, sans musique -> apercu_v21.mp4
     node enregistrer.js [--fps 15] [--scale 0.5] [--out apercu_v21.mp4] [--crf 30] [--page film_v21.html]
   (versions précédentes : --page film.html --out apercu_v20.mp4 --rythme rythme_v20.txt)
   Quelques images seulement (contrôle) :
     node enregistrer.js --frames 12.5,40,a1+3,q1+9 --dir /tmp/images [--scale 1]
   Écrit aussi rythme_v9.txt (durée de chaque scène et ce qui la fixe). */
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? a.concat([[v.slice(2), arr[i + 1]]]) : a), []));
const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..');
const fps = +(args.fps || 15);
const scale = +(args.scale || (args.frames ? 1 : 0.5));
const out = path.resolve(HERE, args.out || 'apercu_v21.mp4');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain' };

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: Math.round(1920 * scale), height: Math.round(1080 * scale) } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  const rel = path.relative(ROOT, path.join(HERE, args.page || 'film_v21.html')).split(path.sep).join('/');
  await page.goto(`http://127.0.0.1:${port}/${rel}?capture=1&scale=${scale}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  const duration = await page.evaluate(() => window.__duration);
  const info = await page.evaluate(() => window.__info);
  const pacing = await page.evaluate(() => window.__pacing);
  const tab = ['id     début   durée  fixée par        (légende / texte dessiné / animation, s)']
    .concat(info.map(([id, s, d]) => {
      const p = pacing.find((x) => x.id === id);
      return `${id.padEnd(30).slice(0, 30)} ${s.toFixed(2).padStart(7)} ${d.toFixed(2).padStart(6)}  ${p ? `${p.why.padEnd(15)} ${p.caption} / ${p.drawn} / ${p.anim}` : ''}`;
    }))
    .concat([`durée totale ${duration.toFixed(2)} s`]);
  const lines = await page.evaluate(() => window.__lines || []);
  const warn = await page.evaluate(() => window.__capwarn || []);
  if (warn.length) console.error('captions on more than one row:', warn);
  tab.push('', 'lignes de légende (id, n°, début, durée, texte)');
  for (const [id, k, s, d, t, sec, size, rows, screen] of lines) {
    if (sec === undefined) tab.push(`${(id + '.' + k).padEnd(7)} ${s.toFixed(2).padStart(7)} ${d.toFixed(2).padStart(6)}  ${t}`);
    else tab.push(`${id.padEnd(7)} ${s.toFixed(2).padStart(7)} ${d.toFixed(2).padStart(6)}  ${t}`, `          [${sec} · ${screen} · ${size} px · ${rows.join(' / ')}]`);
  }
  fs.writeFileSync(path.resolve(HERE, args.rythme || 'rythme_v21.txt'), tab.join('\n') + '\n');
  console.log(`durée ${duration.toFixed(1)} s, ${info.length} éléments`);

  const grab = async (t, q = 0.82) => {
    const b64 = await page.evaluate(([t, q]) => { window.__seek(t); return document.getElementById('c').toDataURL('image/jpeg', q).split(',')[1]; }, [t, q]);
    return Buffer.from(b64, 'base64');
  };

  if (args.frames) {
    const dir = path.resolve(args.dir || '.');
    fs.mkdirSync(dir, { recursive: true });
    for (const spec of args.frames.split(',')) {
      let t = parseFloat(spec);
      const m = spec.match(/^([^+]+)\+([\d.]+)$/);
      if (m && isNaN(+m[1])) { const it = info.find((x) => x[0] === m[1]); t = it[1] + +m[2]; }
      if (/^[a-z]+\d*(\.\d+)?$/.test(spec)) { const it = info.find((x) => x[0] === spec); t = it[1] + it[2] - 0.5; }
      const f = path.join(dir, `f_${spec.replace(/[^\w.+-]/g, '_')}.jpg`);
      fs.writeFileSync(f, await grab(t, 0.9));
      console.log(f, t.toFixed(2));
    }
  } else {
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', String(args.crf || 30), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n = Math.ceil(duration * fps);
    for (let i = 0; i < n; i++) {
      const buf = await grab(i / fps, +(args.q || 0.85));
      if (!ff.stdin.write(buf)) await new Promise((ok) => ff.stdin.once('drain', ok));
      if (i % (fps * 20) === 0) process.stdout.write(`\r${(i / fps).toFixed(0)} / ${duration.toFixed(0)} s`);
    }
    ff.stdin.end();
    await new Promise((ok) => ff.on('close', ok));
    console.log(`\n${out} ${(fs.statSync(out).size / 1e6).toFixed(1)} Mo`);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
