// ════════════════════════════════════════════════════════════════════
// BETA · Formation › Vidéos (#learn/videos) and Formation › Fiches (#learn/guides), loaded by js/beta.js when the beta is on.
// (owner, 8 Dec. 2026: GO on the mockup) a section the owner fills over time with explainer films and written guides.
// The Day-ahead template: sticky bar (the shell writes the path Formation › Page), collapsible sections, one source line
// under each item and its method in a folded « Méthode et sources » block. Never on a shared dashboard (#solo=): the
// beta shell, and so these pages, is not loaded there.
//
// ── Adding an item: one entry in VIDEOS or GUIDES below, nothing else ──
// Every text is { fr, en }. A film is in one language (lang); its page says when there is no version in the other.
//   VIDEOS: { id, src, poster, lang, date (the EVENT or subject date, ISO), dur (s, shown until the file's own is read),
//             title, by, keys: [ … ], sources, method: [ paragraphs ], links: [[route, label]], soon }
//   GUIDES: { id, date (ISO, last reviewed), read (minutes), title, lead, sections: [{ h, body: [ paragraphs ] }],
//             sources, soon }
// An entry with soon: true is drawn as a « Bientôt » card (title and one line only). Texts are HTML written here, never
// data from elsewhere. Films live in assets/formation/ (one copy; the office TV screen reads the same file).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const L = o => (o && typeof o === 'object' ? T(o.fr, o.en) : o || '');
  const BRAND = '<span translate="no">PowerKlock</span>';

  const VIDEOS = [
    { id: 'dunkelflaute-2026-12-03', src: 'assets/formation/dunkelflaute_2026-12-03.mp4?v=10', poster: 'assets/formation/dunkelflaute_2026-12-03_poster.jpg',
      lang: 'fr', date: '2026-12-03', dur: 198,
      title: { fr: 'Dunkelflaute : pourquoi le prix a atteint 865 €/MWh le 3 décembre 2026', en: 'Dunkelflaute: why the price reached €865/MWh on 3 December 2026' },
      by: { fr: 'Un film ' + BRAND + ' tiré des prix et de la production de la journée, quart d’heure par quart d’heure.', en: 'A ' + BRAND + ' film drawn from the day’s prices and generation, quarter-hour by quarter-hour.' },
      keys: [
        { fr: '<b>865 €/MWh à 18h45</b> le jeudi 3 décembre 2026 : le prix day-ahead français le plus haut depuis août 2022 ; 368 €/MWh en moyenne sur la journée.',
          en: '<b>€865/MWh at 18:45</b> on Thursday 3 December 2026: the highest French day-ahead price since August 2022; €368/MWh on average over the day.' },
        { fr: '<b>Une Dunkelflaute</b> : à 18h45, 8,9 GW d’éolien et de solaire en moins que le samedi 28 novembre à la même heure (244 €/MWh). Avec une forte consommation et l’export, on arrive au bout du merit order.',
          en: '<b>A Dunkelflaute</b>: at 18:45, 8.9 GW less wind and solar than on Saturday 28 November at the same time (€244/MWh). With high demand and exports, the merit order runs to its end.' },
        { fr: '<b>Pas le prix du gaz</b> : il a baissé ce jour-là (TTF à 81,6 €/MWh) ; le pic vient du manque de vent.',
          en: '<b>Not the gas price</b>: it fell that day (TTF at €81.6/MWh); the peak comes from the lack of wind.' },
        { fr: '<b>Le couplage européen</b> : nos voisins manquaient encore plus d’électricité et la France leur vendait la sienne. Le soir, 14 zones de marché ont le même prix ; seules l’Espagne et l’Italie, aux interconnexions saturées, restent plus bas.',
          en: '<b>European coupling</b>: the neighbours were even shorter and France sold them its output. In the evening 14 bidding zones share one price; only Spain and Italy, behind saturated interconnectors, stay lower.' },
      ],
      sources: { fr: 'Sources : RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · jour de livraison 3 décembre 2026, heures de Paris.',
        en: 'Sources: RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · delivery day 3 December 2026, Paris time.' },
      method: [
        { fr: 'Prix : day-ahead français au quart d’heure (ENTSO-E), jour de livraison 3 décembre 2026 en heure de Paris ; la moyenne du jour est la moyenne publiée, pas celle des 96 quarts d’heure recalculée. Production par filière : RTE éCO2mix. Vent et soleil sur l’Europe : Energy-Charts et Open-Meteo. Gaz : TTF du jour. Plafond du day-ahead européen (4 000 €/MWh) : ACER.',
          en: 'Prices: French day-ahead by quarter-hour (ENTSO-E), delivery day 3 December 2026 in Paris time; the day’s average is the published average, not the mean of the 96 quarter-hours. Generation by technology: RTE éCO2mix. Wind and sun over Europe: Energy-Charts and Open-Meteo. Gas: the day’s TTF. European day-ahead price cap (€4,000/MWh): ACER.' },
        { fr: 'La courbe d’offre du film est un schéma : seuls les deux prix qu’elle porte (244 et 865 €/MWh) sont réels. Les chiffres du film sont ceux du site le jour de sa fabrication ; une donnée corrigée depuis par sa source peut différer de quelques unités.',
          en: 'The film’s supply curve is a sketch: only the two prices it carries (€244 and €865/MWh) are real. The film’s figures are the site’s on the day it was made; a figure corrected since by its source may differ by a few units.' },
      ],
      links: [['markets/spot', { fr: 'Les prix day-ahead (Day-ahead)', en: 'Day-ahead prices (Day-ahead)' }], ['system/generation', { fr: 'La production (Mix de production)', en: 'Generation (Generation mix)' }]] },
    { id: 'price-formation', soon: true, title: { fr: 'Comment se forme le prix de l’électricité', en: 'How the power price is set' },
      lead: { fr: 'L’ordre de mérite, la courbe d’offre et la dernière centrale appelée.', en: 'The merit order, the supply curve and the last plant called.' } },
    { id: 'balancing', soon: true, title: { fr: 'L’équilibrage du réseau', en: 'Balancing the grid' },
      lead: { fr: 'Écarts, réserves FCR, aFRR et mFRR : qui corrige quoi, et à quel prix.', en: 'Imbalances, FCR, aFRR and mFRR reserves: who corrects what, at what price.' } },
    { id: 'negative-prices', soon: true, title: { fr: 'Les prix négatifs', en: 'Negative prices' },
      lead: { fr: 'Pourquoi le prix passe sous zéro les midis de printemps.', en: 'Why the price drops below zero at spring middays.' } },
  ];

  const GUIDES = [
    { id: 'day-ahead', soon: true, title: { fr: 'Comment se forme le prix day-ahead', en: 'How the day-ahead price is set' },
      lead: { fr: 'Les offres, l’enchère de midi, le couplage européen et le prix de chaque quart d’heure.', en: 'The bids, the noon auction, European coupling and the price of each quarter-hour.' } },
    { id: 'imbalance', soon: true, title: { fr: 'L’équilibrage et le prix des écarts', en: 'Balancing and the imbalance price' },
      lead: { fr: 'Ce que RTE corrige en temps réel et ce que paie un producteur qui se trompe.', en: 'What RTE corrects in real time and what a producer who is off pays.' } },
    { id: 'forward-curve', soon: true, title: { fr: 'Lire une courbe à terme', en: 'Reading a forward curve' },
      lead: { fr: 'Mois, trimestres, Cal : ce que le marché attend pour les mois et les années à venir.', en: 'Months, quarters, Cal: what the market expects for the months and years ahead.' } },
    { id: 'negative-prices', soon: true, title: { fr: 'Les prix négatifs', en: 'Negative prices' },
      lead: { fr: 'Quand et pourquoi le prix passe sous zéro, et qui paie.', en: 'When and why the price drops below zero, and who pays.' } },
  ];

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const xl = (route, label) => '<a href="#' + route + '" data-pk-go="' + route + '" data-pk-view="">' + label + ' ›</a>';
  const mmss = s => Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0');
  const day = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const meth = paras => '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' + paras.map(p => '<p>' + L(p) + '</p>').join('') + '</div></details>';
  const I_FILM = '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><polygon points="10 9 15.5 12 10 15 10 9"/>';
  const I_DOC = '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h5"/>';
  const I_SOON = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
  const big = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';

  // the section's own look (site tokens only, nothing under 10 px)
  const css = document.createElement('style');
  css.textContent = `
  .pkl-feat{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:18px;align-items:start}
  .pkl-feat + .pkl-feat{margin-top:22px;padding-top:18px;border-top:1px solid var(--border)}
  .pkl-vid{position:relative;aspect-ratio:16/9;background:#000;border:1px solid var(--border);border-radius:10px;overflow:hidden}
  .pkl-vid video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
  .pkl-vid img{display:block;width:100%;height:100%;object-fit:cover}
  .pkl-meta{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:12px;color:var(--text3);margin-bottom:8px}
  .pkl-badge{display:inline-flex;align-items:center;font:700 10.5px 'Outfit',sans-serif;letter-spacing:.06em;padding:2px 7px;border-radius:4px;border:1px solid var(--border2);color:var(--text2)}
  .pkl-badge.lang{border-color:rgba(255,253,130,.45);color:var(--accent);background:rgba(255,253,130,.06)}
  .pkl-badge.soon{color:var(--text3);text-transform:uppercase}
  .pkl-t{font:700 19px/1.3 'Outfit',sans-serif;color:var(--text);margin:0 0 6px}
  .pkl-by{font-size:12.5px;color:var(--text2);margin:0 0 12px;line-height:1.45}
  .pkl-keys{margin:0 0 12px;padding:0;list-style:none;display:grid;gap:8px}
  .pkl-keys li{position:relative;padding-left:16px;font-size:13px;line-height:1.45;color:var(--text2)}
  .pkl-keys li::before{content:'';position:absolute;left:2px;top:.55em;width:6px;height:6px;border-radius:50%;background:var(--accent)}
  .pkl-keys b{color:var(--text);font-weight:600}
  .pkl-src{font-size:11.5px;color:var(--text3);margin:10px 0 2px}
  .pkl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}
  .pkl-card{border:1px dashed var(--border2);border-radius:10px;overflow:hidden;background:var(--bg2);opacity:.78}
  .pkl-thumb{aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;background:repeating-linear-gradient(135deg,var(--bg3) 0 10px,var(--bg2) 10px 20px);color:var(--text3)}
  .pkl-thumb svg{width:30px;height:30px;opacity:.6}
  .pkl-cb{padding:10px 12px 12px}
  .pkl-ct{font:600 14px/1.35 'Outfit',sans-serif;color:var(--text2);margin:6px 0 4px}
  .pkl-cd{font-size:12px;line-height:1.4;color:var(--text3);margin:0}
  .pkl-guide{max-width:780px}
  .pkl-guide h3{font:700 15px/1.35 'Outfit',sans-serif;color:var(--text);margin:16px 0 6px}
  .pkl-guide p{font-size:13.5px;line-height:1.6;color:var(--text2);margin:0 0 10px}
  @media (max-width:1100px){.pkl-feat{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:600px){.pkl-grid{grid-template-columns:minmax(0,1fr);gap:10px}.pkl-card{display:grid;grid-template-columns:104px minmax(0,1fr)}.pkl-thumb{aspect-ratio:auto;min-height:100%}.pkl-thumb svg{width:22px;height:22px}.pkl-cb{padding:8px 10px}}
  `;
  document.head.appendChild(css);

  const soonCards = (items, kind, icon) => '<div class="pkl-grid">' + items.map(x => '<div class="pkl-card" aria-disabled="true"><div class="pkl-thumb">' + big(icon) + '</div><div class="pkl-cb">' +
    '<div class="pkl-meta" style="margin:0"><span class="pkl-badge soon">' + T('Bientôt', 'Coming soon') + '</span><span>' + kind + '</span></div>' +
    '<div class="pkl-ct">' + L(x.title) + '</div><p class="pkl-cd">' + L(x.lead) + '</p></div></div>').join('') + '</div>';

  // a film: the <video> itself is put in only when its page opens (see mount)
  const film = v => '<div class="pkl-feat" data-film="' + v.id + '"><div class="pkl-vid"><img src="' + v.poster + '" alt="" loading="lazy"></div>' +
    '<div><div class="pkl-meta"><span class="pkl-badge lang" title="' + (v.lang === 'fr' ? T('Film en français, sous-titres incrustés, sans son', 'Film in French, burnt-in French captions, no sound') : '') + '">' + v.lang.toUpperCase() + '</span>' +
      '<span>' + day(v.date) + '</span><span aria-hidden="true">·</span><span class="pkl-dur">' + mmss(v.dur) + '</span><span aria-hidden="true">·</span><span>' + T('sans son, sous-titré', 'silent, captioned') + '</span></div>' +
      '<h2 class="pkl-t">' + L(v.title) + '</h2>' +
      '<p class="pkl-by">' + L(v.by) + (EN && v.lang === 'fr' ? ' <i>In French; an English version is not made yet.</i>' : '') + (!EN && v.lang === 'en' ? ' <i>En anglais ; pas encore de version française.</i>' : '') + '</p>' +
      '<ul class="pkl-keys">' + v.keys.map(k => '<li>' + L(k) + '</li>').join('') + '</ul>' +
      (v.links && v.links.length ? '<div class="pk-xlink pk-xlinks">' + v.links.map(([r, l]) => xl(r, L(l))).join('') + '</div>' : '') + '</div></div>' +
    '<p class="pkl-src">' + L(v.sources) + '</p>' + meth(v.method || []);
  // a written guide: its sections one after the other, its sources in one line, nothing else
  const guide = g => '<article class="pkl-guide" id="pkl-g-' + g.id + '"><div class="pkl-meta"><span>' + day(g.date) + '</span><span aria-hidden="true">·</span><span>' +
      T(g.read + ' min de lecture', g.read + ' min read') + '</span></div>' +
    (g.lead ? '<p class="pkl-by">' + L(g.lead) + '</p>' : '') +
    g.sections.map(s => '<h3>' + L(s.h) + '</h3>' + s.body.map(p => '<p>' + L(p) + '</p>').join('')).join('') +
    '<p class="pkl-src">' + L(g.sources) + '</p></article>';

  const page = (pid, badge, body) => { const pg = document.createElement('div'); pg.className = 'page'; pg.id = 'page-' + pid;
    pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"><div class="pr-tabs-bar-filters"><span class="updated-badge">' + badge + '</span></div></div></div>' + body;
    main.appendChild(pg); return pg; };
  const n = (a, one, many) => a + ' ' + (a > 1 ? many : one);

  // ── Formation › Vidéos ──
  const vOut = VIDEOS.filter(v => !v.soon), vSoon = VIDEOS.filter(v => v.soon);
  const pv = page('learn', T(n(vOut.length, 'vidéo', 'vidéos'), n(vOut.length, 'video', 'videos')) + (vSoon.length ? T(' · d’autres à venir', ' · more to come') : ''),
    (vOut.length ? sec('hs-learn-feat', I_FILM, T('À la une', 'Featured'), T('le décryptage d’un jour de marché', 'a market day explained'), vOut.map(film).join('')) : '') +
    (vSoon.length ? sec('hs-learn-soon', I_SOON, T('Bientôt', 'Coming soon'), T('les prochaines vidéos, pas encore en ligne', 'the next videos, not online yet'), soonCards(vSoon, T('Vidéo', 'Video') + ' · FR', I_FILM)) : ''));

  // ── Formation › Fiches ──
  const gOut = GUIDES.filter(g => !g.soon), gSoon = GUIDES.filter(g => g.soon);
  page('learnguides', gOut.length ? T(n(gOut.length, 'fiche', 'fiches'), n(gOut.length, 'guide', 'guides')) : T('Fiches à venir', 'Guides to come'),
    gOut.map(g => sec('hs-learn-g-' + g.id, I_DOC, L(g.title), '', guide(g))).join('') +
    (gSoon.length ? sec('hs-learn-gsoon', I_SOON, T('Bientôt', 'Coming soon'), T('les prochaines fiches, pas encore en ligne', 'the next guides, not online yet'), soonCards(gSoon, T('Fiche', 'Guide') + ' · FR · EN', I_DOC)) : ''));

  // the films are put in the page only when it opens: nothing of them loads with the rest of the site; then
  // preload="metadata" reads the file's index only (about 60 KB, at the start of the file) for its duration
  let mounted = false;
  const mount = () => {
    if (mounted || !pv.classList.contains('active')) return;
    mounted = true;
    pv.querySelectorAll('[data-film]').forEach(box => {
      const v = vOut.find(x => x.id === box.dataset.film), holder = box.querySelector('.pkl-vid');
      holder.innerHTML = '<video controls muted playsinline preload="metadata" poster="' + v.poster + '" aria-label="' + L(v.title).replace(/"/g, '&quot;') + '">' +
        '<source src="' + v.src + '" type="video/mp4">' + T('Votre navigateur ne lit pas cette vidéo : ', 'Your browser cannot play this video: ') +
        '<a href="' + v.src + '">' + T('la télécharger', 'download it') + '</a>.</video>';
      const el = holder.firstChild, dur = box.querySelector('.pkl-dur');
      el.addEventListener('loadedmetadata', () => { if (isFinite(el.duration) && el.duration > 0) dur.textContent = mmss(el.duration); });
    });
  };
  // a film left playing stops when the reader opens another page
  new MutationObserver(() => { mount(); if (!pv.classList.contains('active')) pv.querySelectorAll('video').forEach(el => { if (!el.paused) el.pause(); }); })
    .observe(pv, { attributes: true, attributeFilter: ['class'] });
  mount();
})();
