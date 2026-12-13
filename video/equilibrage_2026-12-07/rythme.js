/* Rythme des vidéos PowerKlock (video/_charte/DA_videos.md, § 2).
   Fonctions pures, utilisées par film.js dans le navigateur et lisibles en Node (`node rythme.js` affiche les règles).
   - durée d'une légende = max(lecture légende à 12,5 car./s ; lecture du texte dessiné à 13,5 car./s ;
     animation / 1,1 + 1,15 s) + 0,6 s, 2,8 s au minimum ;
   - les mots arrivent proportionnellement aux caractères et la légende est complète 1,5 s avant le changement ;
   - un groupe {r:…} / {y:…} prend sa couleur une fois tous ses mots arrivés. */
(function (root) {
  const R = {
    CAPTION_CPS: 12.5, DRAWN_CPS: 13.5, ANIM_DIV: 1.1, ANIM_ADD: 1.15, MARGIN: 0.6, MIN: 2.8,
    COMPLETE_BEFORE: 1.5, FIRST_WORD: 0.25,
    TITLE: 5.0, ACT_CARD: 2.4, END: 7.5,
  };

  // "{r:4 711 €/MWh}" -> segments [{t, c}] ; plain text length for reading time
  function parseCaption(txt) {
    const segs = [];
    const re = /\{([ry]):([^}]*)\}/g;
    let last = 0, m, g = 0;
    while ((m = re.exec(txt))) {
      if (m.index > last) segs.push({ t: txt.slice(last, m.index), c: null, g: -1 });
      segs.push({ t: m[2], c: m[1], g: g++ });
      last = re.lastIndex;
    }
    if (last < txt.length) segs.push({ t: txt.slice(last), c: null, g: -1 });
    return segs;
  }
  const plain = (txt) => parseCaption(txt).map((s) => s.t).join('');

  // Words that must stay together on a line (no break inside "4 711 €/MWh", "15 h 15", before ":" ";" "?" "!")
  const UNIT = /^(€\/MWh|€|MW|GW|MWh|MWc|Hz|°C|%|h|min|s)[.,;:!?)]*$/;
  function tokens(txt) {
    // words with: c colour, g group, sp = preceded by a space in the original text
    const out = [];
    let prevEnd = true;
    for (const s of parseCaption(txt)) {
      const re = /[^ ]+/g; let m;
      while ((m = re.exec(s.t))) {
        const sp = m.index > 0 ? s.t[m.index - 1] === ' ' : prevEnd;
        out.push({ w: m[0], c: s.c, g: s.g, sp: out.length ? sp : true });
      }
      prevEnd = s.t.endsWith(' ');
    }
    const glued = [];
    for (const tk of out) {
      const prev = glued[glued.length - 1];
      const prevLast = prev ? prev.parts[prev.parts.length - 1].w : '';
      if (prev && !tk.sp) { prev.parts.push(tk); continue; } // "d'{r:environ}", "{r:…}." : no space
      tk.thin = /^[:;?!»]/.test(tk.w);
      const glue = prev && (
        tk.thin ||
        (/^\d{3}([.,;:!?)]*)$/.test(tk.w) && /(^|\D)\d{1,3}$/.test(prevLast)) ||
        (UNIT.test(tk.w) && /\d$/.test(prevLast)) ||
        (/^\d{1,2}([.,;:!?)]*)$/.test(tk.w) && prevLast === 'h') ||
        prevLast === '«'
      );
      if (glue) prev.parts.push(tk); else glued.push({ parts: [tk] });
    }
    return glued; // each item = unbreakable unit made of one or more words
  }

  function sceneDuration({ caption = '', drawnText = '', anim = 0 }) {
    const c = plain(caption).length / R.CAPTION_CPS;
    const d = drawnText.length / R.DRAWN_CPS;
    const a = anim / R.ANIM_DIV + R.ANIM_ADD;
    const dur = Math.max(R.MIN, Math.max(c, d, a) + R.MARGIN);
    const why = c >= d && c >= a ? 'légende' : d >= a ? 'texte dessiné' : 'animation';
    return { dur: Math.round(dur * 100) / 100, why, c, d, a };
  }

  // arrival time (s, from scene start) of each word: proportional to characters, done at dur - 1.5 s
  function wordTimes(caption, dur) {
    const units = tokens(caption);
    const words = [];
    units.forEach((u, ui) => u.parts.forEach((p) => words.push({ ...p, unit: ui })));
    const lens = words.map((w) => w.w.length + (w.sp ? 1 : 0));
    const total = lens.reduce((a, b) => a + b, 0);
    const end = Math.max(R.FIRST_WORD + 0.5, dur - R.COMPLETE_BEFORE);
    let acc = 0;
    words.forEach((w, i) => { w.t = R.FIRST_WORD + (end - R.FIRST_WORD) * (acc / total); acc += lens[i]; });
    const groupDone = {};
    words.forEach((w) => { if (w.g >= 0) groupDone[w.g] = Math.max(groupDone[w.g] || 0, w.t); });
    return { units, words, groupDone, end };
  }

  // timeline: [{kind:'title'|'act'|'scene'|'end', id, start, dur, act}]
  function timeline(plan) {
    let t = 0;
    const out = [];
    const push = (o) => { o.start = Math.round(t * 1000) / 1000; out.push(o); t += o.dur; };
    for (const item of plan) {
      if (item.kind === 'scene') {
        const p = sceneDuration(item);
        push({ ...item, dur: p.dur, pacing: p });
      } else push({ ...item });
    }
    return { items: out, duration: Math.round(t * 1000) / 1000 };
  }

  const api = { R, parseCaption, plain, tokens, sceneDuration, wordTimes, timeline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rythme = api;
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    // node rythme.js legendes_v9.txt : durée de chaque légende avec la seule lecture (sans le texte dessiné)
    const fs = require('fs');
    const file = process.argv[2] || require('path').join(__dirname, 'legendes_v9.txt');
    let tot = 0;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes('|')) continue;
      const [id, txt] = [line.slice(0, line.indexOf('|')), line.slice(line.indexOf('|') + 1)];
      const p = sceneDuration({ caption: txt });
      tot += p.dur;
      console.log(id.padEnd(4), String(plain(txt).length).padStart(4), 'car.', p.dur.toFixed(2).padStart(6), 's');
    }
    console.log('total légendes (lecture seule)', tot.toFixed(1), 's');
  }
})(typeof window !== 'undefined' ? window : globalThis);
