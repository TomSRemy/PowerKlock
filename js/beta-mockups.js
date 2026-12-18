// ════════════════════════════════════════════════════════════════════
// BETA · mockups awaiting the owner's go (11 Dec. 2026), loaded by js/beta.js only when the beta is on.
// A mockup is built inside the real site (CLAUDE.md › Design): its page exists, its address opens it, but it is not in
// the menu, the search or the site map (js/beta-shell.js MOCK), and its bar carries the badge « Maquette ».
//   Both accepted by the owner (11 Dec. 2026), now pages of the menu, loaded here on first opening, without the badge:
//   #tools/bess-stack   Valeur d'une batterie, marché par marché   js/beta-bess-stack.js   (Flexibilité)
//   #tools/load-cost    Ma courbe de charge                        js/beta-load-cost.js    (Analyses › Calculer)
//   Awaiting the owner's go (12 Dec. 2026), with the badge « Maquette »:
//   #markets/bess-fleet Flotte BESS : dispatch mesuré   js/beta-bess-fleet.js   (Flexibilité)
//   Awaiting the owner's go (18 Dec. 2026), with the badge « Maquette »:
//   #markets/intraday   Intraday : enchères IDA          js/beta-ida.js          (Électricité)
// This file only adds the empty pages; the code of a page loads the first time it is opened.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  PKBeta.mockups = {};   // page id → function that fills the page (set by the mockup's script)
  const PAGES = { 'pkmk-bess': 'js/beta-bess-stack.js', 'pkmk-load': 'js/beta-load-cost.js', 'pkmk-fleet': 'js/beta-bess-fleet.js', 'pkmk-ida': 'js/beta-ida.js' };
  const LIVE = { 'pkmk-load': 1, 'pkmk-bess': 1 };   // accepted by the owner (11 Dec. 2026): a page of the menu, no badge
  Object.keys(PAGES).forEach(pid => {
    const pg = document.createElement('div');
    pg.className = 'page pkmk-page'; pg.id = 'page-' + pid;
    pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"><div class="pr-tabs-bar-filters">' + (LIVE[pid] ? '' : '<span class="pkb-tpl pkmk-badge">' + T('Maquette', 'Mockup') + '</span>') + '</div></div></div>' +
      '<div class="fuel-note pkmk-wait">' + (LIVE[pid] ? T('Chargement…', 'Loading…') : T('Chargement de la maquette…', 'Loading the mockup…')) + '</div>';
    main.appendChild(pg);
    let asked = false;
    const open = () => {
      if (asked || !pg.classList.contains('active')) return;
      asked = true;
      const sc = document.createElement('script'); sc.src = PAGES[pid];
      sc.onload = () => { const f = PKBeta.mockups[pid]; if (f) f(pg); };
      sc.onerror = () => { asked = false; const w = pg.querySelector('.pkmk-wait'); if (w) w.textContent = LIVE[pid] ? T('La page n’a pas pu se charger.', 'The page could not load.') : T('La maquette n’a pas pu se charger.', 'The mockup could not load.'); };
      document.body.appendChild(sc);
    };
    new MutationObserver(open).observe(pg, { attributes: true, attributeFilter: ['class'] });
    open();
  });
})();
