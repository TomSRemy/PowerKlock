// ════════════════════════════════════════════════════════════════════
// BETA · MOCKUP · Formation › Vidéos (#learn/videos), loaded by js/beta.js only when the beta is on.
// (owner, 8 Dec. 2026) a « Formation » section the owner will fill with explainer videos and material; its first item is
// the film of the 3 Dec. Dunkelflaute (tv/decryptage_dunkelflaute.mp4, silent, French captions). NOT VALIDATED: a mockup
// to show, built in the real page with the site's classes. To take it out: this file, its line in js/beta.js, the
// 'learn' section of js/beta-shell.js (IA, LEGACY_SEC, ROOT), its route in js/nav-v2.js and assets/formation/.
// The Day-ahead template: sticky bar (the shell writes the path Formation › Vidéos), collapsible sections, one source
// line under the film and its method in a folded « Méthode et sources » block. Never on a shared dashboard (#solo=):
// the beta shell, and so this page, is not loaded there.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const PID = 'learn';
  const BRAND = '<span translate="no">PowerKlock</span>';
  // the film: the file is replaced in place by its updated version; the duration shown is read from the file itself
  const FILM = { src: 'tv/decryptage_dunkelflaute.mp4', poster: 'assets/formation/dunkelflaute_poster.jpg', date: '2026-12-07', dur: 198 };

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const xl = (route, view, label) => '<a href="#' + route + '" data-pk-go="' + route + '" data-pk-view="' + (view || '') + '">' + label + ' ›</a>';
  const mmss = s => Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0');
  const day = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  // the page's own look, kept here so the mockup leaves with its file (site tokens only, nothing under 10 px)
  const css = document.createElement('style');
  css.textContent = `
  .pkl-feat{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:18px;align-items:start}
  .pkl-vid{position:relative;aspect-ratio:16/9;background:#000;border:1px solid var(--border);border-radius:10px;overflow:hidden}
  .pkl-vid video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
  .pkl-meta{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:12px;color:var(--text3);margin-bottom:8px}
  .pkl-badge{display:inline-flex;align-items:center;font:700 10.5px 'Outfit',sans-serif;letter-spacing:.06em;padding:2px 7px;border-radius:4px;border:1px solid var(--border2);color:var(--text2)}
  .pkl-badge.lang{border-color:rgba(255,253,130,.45);color:var(--accent);background:rgba(255,253,130,.06)}
  .pkl-badge.soon{border-color:var(--border2);color:var(--text3);text-transform:uppercase}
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
  @media (max-width:1100px){.pkl-feat{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:600px){.pkl-grid{grid-template-columns:minmax(0,1fr);gap:10px}.pkl-card{display:grid;grid-template-columns:104px minmax(0,1fr)}.pkl-thumb{aspect-ratio:auto;min-height:100%}.pkl-thumb svg{width:22px;height:22px}.pkl-cb{padding:8px 10px}}
  `;
  document.head.appendChild(css);

  const keys = [
    T('<b>865 €/MWh à 18h45</b> le jeudi 3 décembre 2026 : le prix day-ahead français le plus haut depuis août 2022 ; 368 €/MWh en moyenne sur la journée.',
      '<b>€865/MWh at 18:45</b> on Thursday 3 December 2026: the highest French day-ahead price since August 2022; €368/MWh on average over the day.'),
    T('<b>Une Dunkelflaute</b> : pas de soleil et 8,9 GW de vent en moins que le samedi 28 novembre à la même heure (244 €/MWh) ; il faut appeler davantage de centrales au gaz.',
      '<b>A Dunkelflaute</b>: no sun and 8.9 GW less wind than on Saturday 28 November at the same hour (€244/MWh); more gas plants must be called.'),
    T('<b>Pas le prix du gaz</b> : il a baissé ce jour-là (81,6 €/MWh). Les barrages ont donné 15,9 GW à 18h45, plus du double du samedi 28.',
      '<b>Not the gas price</b>: it fell that day (€81.6/MWh). Hydro gave 15.9 GW at 18:45, more than twice Saturday 28.'),
    T('<b>Le couplage européen</b> : vers l’Allemagne et la Belgique, interconnexions non saturées et voisins eux aussi en manque, le prix français a été tiré vers le haut ; seules l’Espagne et l’Italie, interconnexions saturées, restent plus bas.',
      '<b>European coupling</b>: towards Germany and Belgium the interconnectors were not saturated and the neighbours were short too, so the French price was pulled up; only Spain and Italy, behind saturated interconnectors, stayed lower.'),
  ];
  const soon = [
    [T('Comment se forme le prix de l’électricité', 'How the power price is set'), T('L’ordre de mérite, la courbe d’offre et la dernière centrale appelée.', 'The merit order, the supply curve and the last plant called.')],
    [T('L’équilibrage du réseau', 'Balancing the grid'), T('Écarts, réserves FCR, aFRR et mFRR : qui corrige quoi, et à quel prix.', 'Imbalances, FCR, aFRR and mFRR reserves: who corrects what, at what price.')],
    [T('Les prix négatifs', 'Negative prices'), T('Pourquoi le prix passe sous zéro les midis de printemps.', 'Why the price drops below zero at spring middays.')],
    [T('Lire une courbe à terme', 'Reading a forward curve'), T('Mois, trimestres, Cal : ce que le marché attend pour demain.', 'Months, quarters, Cal: what the market expects ahead.')],
  ];
  const play = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><polygon points="10 9 15.5 12 10 15 10 9"/></svg>';
  const title = T('Dunkelflaute : pourquoi le prix a atteint 865 €/MWh le 3 décembre 2026', 'Dunkelflaute: why the price reached €865/MWh on 3 December 2026');

  const pg = document.createElement('div');
  pg.className = 'page'; pg.id = 'page-' + PID;
  pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"><div class="pr-tabs-bar-filters"><span class="updated-badge">' +
      T('1 vidéo · d’autres à venir', '1 video · more to come') + '</span></div></div></div>' +
    sec('hs-learn-feat', '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><polygon points="10 9 15.5 12 10 15 10 9"/>', T('À la une', 'Featured'),
      T('le décryptage d’un jour de marché', 'a market day explained'),
      '<div class="pkl-feat"><div class="pkl-vid" id="pkl-vid"></div>' +
      '<div><div class="pkl-meta"><span class="pkl-badge lang" title="' + T('Film en français, sous-titres incrustés, sans son', 'Film in French, burnt-in French captions, no sound') + '">FR</span>' +
        '<span>' + day(FILM.date) + '</span><span aria-hidden="true">·</span><span id="pkl-dur">' + mmss(FILM.dur) + '</span><span aria-hidden="true">·</span><span>' + T('sans son, sous-titré', 'silent, captioned') + '</span></div>' +
        '<h2 class="pkl-t">' + title + '</h2>' +
        '<p class="pkl-by">' + T('Un film ' + BRAND + ' tiré des prix et de la production de la journée, quart d’heure par quart d’heure.', 'A ' + BRAND + ' film drawn from the day’s prices and generation, quarter-hour by quarter-hour.') +
        (EN ? ' <i>' + 'In French; an English version is not made yet.' + '</i>' : '') + '</p>' +
        '<ul class="pkl-keys">' + keys.map(k => '<li>' + k + '</li>').join('') + '</ul>' +
        '<div class="pk-xlink pk-xlinks">' + xl('markets/spot', '', T('Les prix du 3 décembre (Day-ahead)', 'The prices of 3 December (Day-ahead)')) +
          xl('system/generation', '', T('La production ce jour-là (Mix de production)', 'Generation that day (Generation mix)')) + '</div></div></div>' +
      '<p class="pkl-src">' + T('Sources : RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · film du jour de livraison 3 décembre 2026, heures de Paris.',
        'Sources: RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · film of delivery day 3 December 2026, Paris time.') + '</p>' +
      '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' +
      T('<p>Prix : day-ahead français au quart d’heure (ENTSO-E), jour de livraison 3 décembre 2026 en heure de Paris ; la moyenne du jour est la moyenne publiée, pas celle des 96 quarts d’heure recalculée. Production par filière et hydraulique : RTE éCO2mix. Vent et soleil sur l’Europe : Energy-Charts et Open-Meteo. Plafond du day-ahead européen (4 000 €/MWh) : ACER.</p>' +
        '<p>La courbe d’offre du film est un schéma : seuls les deux prix qu’elle porte sont réels. Les chiffres du film sont ceux du site à la date de sa fabrication ; une donnée corrigée depuis par sa source peut différer de quelques unités.</p>',
        '<p>Prices: French day-ahead by quarter-hour (ENTSO-E), delivery day 3 December 2026 in Paris time; the day’s average is the published average, not the mean of the 96 quarter-hours. Generation by technology and hydro: RTE éCO2mix. Wind and sun over Europe: Energy-Charts and Open-Meteo. European day-ahead price cap (€4,000/MWh): ACER.</p>' +
        '<p>The film’s supply curve is a sketch: only the two prices it carries are real. The film’s figures are the site’s on the day it was made; a figure corrected since by its source may differ by a few units.</p>') +
      '</div></details>') +
    sec('hs-learn-soon', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', T('Bientôt', 'Coming soon'),
      T('les prochains contenus, pas encore en ligne', 'the next items, not online yet'),
      '<div class="pkl-grid">' + soon.map(([t, d]) => '<div class="pkl-card" aria-disabled="true"><div class="pkl-thumb">' + play + '</div><div class="pkl-cb">' +
        '<div class="pkl-meta" style="margin:0"><span class="pkl-badge soon">' + T('Bientôt', 'Coming soon') + '</span><span>' + T('Vidéo', 'Video') + ' · FR</span></div>' +
        '<div class="pkl-ct">' + t + '</div><p class="pkl-cd">' + d + '</p></div></div>').join('') + '</div>');
  main.appendChild(pg);

  // the film is put in the page only when the page opens: nothing of it (not even its first bytes) loads with the rest of
  // the site; then preload="metadata" reads the duration and the first frame index only (the file starts with its index)
  let v = null;
  const mount = () => {
    if (v || !pg.classList.contains('active')) return;
    const box = document.getElementById('pkl-vid');
    box.innerHTML = '<video controls muted playsinline preload="metadata" poster="' + FILM.poster + '" aria-label="' + title.replace(/"/g, '&quot;') + '">' +
      '<source src="' + FILM.src + '" type="video/mp4">' + T('Votre navigateur ne lit pas cette vidéo : ', 'Your browser cannot play this video: ') +
      '<a href="' + FILM.src + '">' + T('la télécharger', 'download it') + '</a>.</video>';
    v = box.firstChild;
    // the duration of the file actually served (the updated film replaces it in place)
    v.addEventListener('loadedmetadata', () => { if (isFinite(v.duration) && v.duration > 0) document.getElementById('pkl-dur').textContent = mmss(v.duration); });
  };
  // a film left playing stops when the reader opens another page
  new MutationObserver(() => { mount(); if (v && !pg.classList.contains('active') && !v.paused) v.pause(); }).observe(pg, { attributes: true, attributeFilter: ['class'] });
  mount();
})();
