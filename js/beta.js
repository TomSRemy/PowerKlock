// Beta: the new page layout of docs/ETAT_DES_LIEUX_STRUCTURES.md, behind a switch in the top bar.
// Off by default: visitors see the site as it is. The owner turns it on with the "Bêta" button (or ?beta=1),
// the choice is kept in this browser, and the page reloads so each layout starts from a clean state.
// The beta only MOVES existing blocks (charts, tables, KPI strips) and renames sections: every chart keeps its
// own code, data and interactions, and nothing is removed. Pages are added one by one once validated.
// Since 20 Nov. 2026 the beta also carries a new shell (js/beta-shell.js, css/beta.css, loaded only when it is on):
// menu by job, search field, path and header on every page, site map, origination line on Today, one chart grid.
// scripts/inventory_site.py and scripts/inventory_diff.py prove that every chart, table and figure is still there.
(function () {
  let on = false;
  try { on = localStorage.getItem('pk-beta') === '1'; } catch (e) { /* storage blocked: beta stays off */ }
  const q = /[?&]beta=([01])/.exec(location.search);
  if (q) { on = q[1] === '1'; try { localStorage.setItem('pk-beta', on ? '1' : '0'); } catch (e) { /* ignore */ } }
  window.PKBeta = { on };
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  if (on) document.documentElement.classList.add('pk-beta');

  // ── Switch in the top bar ──
  function addButton() {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('pk-beta-btn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'pk-beta-btn';
    b.className = 'pk-theme-btn pk-beta-btn' + (on ? ' on' : '');
    b.textContent = T('Bêta', 'Beta');
    b.title = on ? T('Bêta activée : revenir à la version actuelle', 'Beta on: back to the current version')
                 : T('Essayer la nouvelle organisation des pages', 'Try the new page layout');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', () => {
      try { localStorage.setItem('pk-beta', on ? '0' : '1'); } catch (e) { /* ignore */ }
      // the same address with a #page never reloads by itself: clean the address, then reload
      const u = new URL(location.href); u.searchParams.delete('beta');
      try { history.replaceState(history.state, '', u.toString()); } catch (e) { /* keep the address as it is */ }
      location.reload();
    });
    right.insertBefore(b, right.firstChild);
  }
  addButton();
  if (!on) return;
  // the shell: its style sheet is asked for by js/nav-v2.js before the first paint (never on the public page or a
  // shared dashboard); its script comes here, in order
  if (window.pkBetaShell) {
    if (document.readyState === 'loading') document.write('<script src="js/beta-shell.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-shell.js'; document.body.appendChild(sc); }
    if (document.readyState === 'loading') document.write('<script src="js/beta-home.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-home.js'; document.body.appendChild(sc); }
  }

  const $ = id => document.getElementById(id);
  const crumbBar = parts => {
    const bar = document.createElement('div');
    bar.className = 'pr-tabs-sticky pk-beta-bar';
    bar.innerHTML = '<div class="pr-tabs-bar"><div class="pr-breadcrumb">' + parts.map((p, i) =>
      (i ? '<span class="pr-breadcrumb-sep">›</span>' : '') +
      `<span class="${i === parts.length - 1 ? 'pr-breadcrumb-current' : i === 0 ? 'pr-breadcrumb-parent' : 'pr-breadcrumb-parent-beta'}">${p}</span>`).join('') + '</div></div>';
    return bar;
  };
  const setTitle = (sectionId, text) => {
    const t = document.querySelector('#' + sectionId + ' .hist-section-title');
    if (!t) return;
    const node = [...t.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (node) node.textContent = text;
  };

  // ── Électricité › Vue d'ensemble = the entry of the section (owner, 29 Nov. 2026, mockup « Électricité · modèle ») ──
  // ① the market read · ② one tile per page of the section, its key figure, leading to that page · ③ one chart,
  // as it is · ④ the rest folded, nothing removed. The same model will be applied to every section.
  (function spotOverview() {
    const p = document.querySelector('[data-subdomain-panel="overview"]');
    if (!p) return;
    const labels = [...p.querySelectorAll(':scope > .pr-home-section-label')];
    const head = p.querySelector(':scope > .pr-overview-header');
    const sub = p.querySelector(':scope > .pr-overview-grid');
    const intra = p.querySelector(':scope > .pr-home-chart-card');
    const grid = p.querySelector(':scope > .fuel-grid-2');
    const anom = p.querySelector(':scope > .pr-home-anomalies-card');
    const kpi = $('pr-home-kpi-strip'), read = $('pr-home-market-read'), fuels = $('pr-home-fuels');
    if (labels.length !== 5 || !head || !sub || !intra || !grid || !anom || !kpi || !read || !fuels) return;   // layout changed: leave it as is
    const [subL, snapL, fuelsL, intraL, anomL] = labels;
    head.style.display = 'none'; sub.style.display = 'none';
    subL.textContent = T('Les pages de la rubrique', 'Pages in this section');
    snapL.textContent = T('L’Europe aujourd’hui', 'Europe today');
    intraL.textContent = T('Prix day-ahead du jour, au quart d’heure', 'Today’s day-ahead prices, by quarter-hour');
    const bar = crumbBar([T('Électricité', 'Power'), T('Vue d’ensemble', 'Overview')]);
    read.style.marginTop = '0';
    // France today is in the Day-ahead tile: the strip keeps the European picture (owner, 29 Nov.: everything open,
    // the snapshot strip is the glance at Europe)
    const fr = $('pr-home-kpi-fr-v'); if (fr && fr.closest('.pr-home-kpi')) fr.closest('.pr-home-kpi').style.display = 'none';
    const tiles = document.createElement('div'); tiles.className = 'pkb-et'; tiles.id = 'pkb-elec-tiles';
    tiles.innerHTML = '<div class="fuel-note">' + T('Chargement…', 'Loading…') + '</div>';
    [bar, read, subL, tiles, snapL, kpi, intraL, intra, fuelsL, fuels, grid, anomL, anom].forEach(n => p.appendChild(n));
    fillTiles(tiles);
    // live: tomorrow's day-ahead is published around 1 pm; the tile fills itself, without reloading the page
    let busy = false;
    setInterval(async () => {
      if (busy || document.hidden || !p.closest('.page.active') || !p.classList.contains('active')) return;
      busy = true; try { await fillTiles(tiles, true); } finally { busy = false; }
    }, 5 * 60 * 1000);
  })();

  // a small trend line in a tile: straight segments between the data points, the last one marked (no smoothing)
  function spark(vals, kind) {
    const v = vals.filter(x => x != null && !isNaN(x)); if (v.length < 2) return '';
    const W = 300, H = 46, lo = Math.min(...v, kind === 'bar' ? 0 : Infinity), hi = Math.max(...v), r = hi - lo || 1;
    const open = '<span class="pkb-spw"><svg class="pkb-spk" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">';
    if (kind === 'bar') { const bw = W / vals.length;
      return open + vals.map((x, i) => x == null ? '' : '<rect x="' + (i * bw + 2).toFixed(1) + '" y="' + (H - 1 - (x - lo) / r * (H - 4)).toFixed(1) + '" width="' + Math.max(1, bw - 4).toFixed(1) +
        '" height="' + ((x - lo) / r * (H - 4) + 1).toFixed(1) + '" rx="1.5"' + (i === vals.length - 1 ? ' class="l"' : '') + '/>').join('') + '</svg></span>'; }
    const pts = v.map((x, i) => [(i / (v.length - 1)) * W, H - 4 - (x - lo) / r * (H - 8)]), last = pts[pts.length - 1];
    const line = pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    // the line and a light area under it; the last point is an HTML dot, so it stays round whatever the tile's width
    return open + '<polygon points="0,' + H + ' ' + line + ' ' + W + ',' + H + '"/><polyline points="' + line + '" vector-effect="non-scaling-stroke"/></svg>' +
      '<span class="pkb-spd" style="left:' + (last[0] / W * 100).toFixed(2) + '%;top:' + (last[1] / H * 100).toFixed(2) + '%"></span></span>';
  }

  async function fillTiles(host, live) {
    const get = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const day = off => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 864e5));
    const d0 = day(0), Y = d0.slice(0, 4), m = +d0.slice(5, 7);
    const pm = new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 2, 15)).toISOString().slice(0, 7);
    const [dT, dTm, dY, mon, monP, neg, fm, chain] = await Promise.all([get('data/history/daily/' + d0 + '.json'), get('data/history/daily/' + day(1) + '.json'),
      get('data/history/daily/' + day(-1) + '.json'), get('data/history/monthly/' + d0.slice(0, 7) + '.json'), get('data/history/monthly/' + pm + '.json'),
      get('data/history/neg_profile.json'), get('data/fr_market.json'), get('data/history/fr_market_calchain.json')]);
    const had = host.dataset.tm === '1';
    const EN = !T(1, 0);
    const nf = (v, d = 1) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const ch = (x, u) => (x == null || isNaN(x) || Math.abs(x) < 0.005) ? '' : (x > 0 ? '<span class="pkb-up">▲ +' + nf(x, 2) + u + '</span>' : '<span class="pkb-dn">▼ −' + nf(-x, 2) + u + '</span>');
    const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
    const MON = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
      : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const z = d => d && d.zones && d.zones.FR;
    const t = z(dT), tm = z(dTm), y = z(dY);
    const avgs = dT && dT.zones ? Object.values(dT.zones).map(x => x && x.avg).filter(v => v != null) : [];
    const monNeg = ((mon && mon.zones && mon.zones.FR) || []).filter(x => x.d <= d0).reduce((s, x) => s + (x.negH || 0), 0);
    const nz = neg && neg.zones && neg.zones.FR, ytd = yr => nz && nz[yr] && nz[yr].mh ? nz[yr].mh.slice(0, m).flat().reduce((s, v) => s + (+v || 0), 0) : null;
    const nY = ytd(Y), nP = ytd(String(+Y - 1));
    const fc = {}; ((fm && fm.forwardCurve) || []).forEach(c => { fc[c.tenor] = c; });
    const lab = c => c && c.contract ? c.contract.replace(/^FR\s+/, '').replace(/\s+base$/, '').replace(/^Cal(\d)/, 'Cal $1') : '';
    // the trends: 30 days of the French daily average, this year's negative hours month by month, 30 sessions of Cal+1
    const spot30 = [].concat((monP && monP.zones && monP.zones.FR) || [], (mon && mon.zones && mon.zones.FR) || []).filter(x => x.d <= d0).slice(-30).map(x => x.avg);
    const negM = nz && nz[Y] && nz[Y].mh ? nz[Y].mh.slice(0, m).map(r => r.reduce((a, v) => a + (+v || 0), 0)) : [];
    const cy = chain && chain.FR && chain.FR.years && chain.FR.years[String(+Y + 1)], cal30 = cy ? cy.values.slice(-30) : [];
    const tile = (route, k, pairs, sub, more, sp, spl, id) => '<a class="pkb-et-t" id="' + id + '" href="#' + route + '" data-route="' + route + '"><span class="kl">' + k + '</span><span class="p">' +
      pairs.map(([i, v]) => '<span><i>' + i + '</i><b>' + v + '</b></span>').join('') + '</span>' + (sp ? '<span class="sp">' + sp + '<i>' + spl + '</i></span>' : '') + '<span class="s">' + sub + '</span><span class="lk">' + more + ' ›</span></a>';
    host.dataset.tm = tm ? '1' : '0';
    if (live && had === !!tm) return;   // nothing new: the tiles stay as they are
    host.innerHTML =
      tile('markets/spot', T('Day-ahead · France · €/MWh', 'Day-ahead · France · €/MWh'), [[dm(d0), nf(t && t.avg)], [T('demain', 'tomorrow'), tm ? nf(tm.avg) : T('vers 13 h', 'about 1 pm')]],
        (t && y ? ch(t.avg - y.avg, '') + ' ' + T('vs veille', 'vs day before') + ' · ' : '') + (avgs.length ? T('Europe ', 'Europe ') + nf(Math.min(...avgs)) + T(' à ', ' to ') + nf(Math.max(...avgs)) : '') + ' · ENTSO-E',
        T('Day-ahead', 'Day-ahead'), spark(spot30), T('30 jours', '30 days'), 'pkb-et-da') +
      tile('markets/spot/negative', T('Prix ≤ 0 € · France · heures', 'Prices ≤ 0 € · France · hours'), [[MON[m - 1], nf(monNeg, 2).replace(/[,.]00$/, '')], [T('depuis janvier', 'since January'), nf(nY, 0)]],
        nP != null ? T('janvier à ', 'January to ') + MON[m - 1] + ' ' + (+Y - 1) + T(' : ', ': ') + nf(nP, 0) + ' h · ENTSO-E' : 'ENTSO-E', T('Prix négatifs', 'Negative prices'), spark(negM, 'bar'), T('par mois, ', 'by month, ') + Y, 'pkb-et-neg') +
      tile('markets/forwards', T('Terme · France · €/MWh', 'Forwards · France · €/MWh'), [[lab(fc['M+1']) || 'M+1', nf(fc['M+1'] && fc['M+1'].value, 2)], [lab(fc['Y+1']) || 'Cal+1', nf(fc['Y+1'] && fc['Y+1'].value, 2)]],
        [fc['M+1'] && ch(fc['M+1'].varD1Pct, ' %'), fc['Y+1'] && ch(fc['Y+1'].varD1Pct, ' %')].filter(Boolean).join(' · ') + ' · EEX ' + dm(fc['Y+1'] && fc['Y+1'].date),
        T('Électricité forwards', 'Power forwards'), spark(cal30), 'Cal ' + (+Y + 1) + T(', 30 séances', ', 30 sessions'), 'pkb-et-fwd');
    // tomorrow's price has just come in: the tile says so for a moment
    if (live && tm && !had) { const t = document.getElementById('pkb-et-da'); if (t) t.classList.add('pkb-flash'); }
  }

  // ── Électricité spot › Day-ahead › Quotidien (structure S2 Analyse) ──
  // one market read at the top · all zones in the table (by price, a click opens the zone) · compared zones · trend
  (function dayAhead() {
    const daily = $('prtab-daily'), main = $('hs-prices-main'), banner = $('cc-analyst-banner-anchor');
    if (!daily || !main) return;
    if (banner) { banner.classList.add('pk-beta-read'); daily.insertBefore(banner, main); }
    setTitle('hs-prices-main', T('Toutes les zones · aujourd’hui', 'All zones · today'));
    setTitle('hs-cc-main', T('Zones comparées', 'Compared zones'));
    // the trend section sits beyond three screens: folded, one click away
    const trend = $('hs-spot-trend');
    if (trend) trend.classList.add('collapsed');
    // the table lists every zone by default (the 7-zone default stays for the compared-zones chart)
    const orig = window.applyDefaultGenMixZones;
    if (typeof orig === 'function') {
      window.applyDefaultGenMixZones = function () {
        orig.apply(this, arguments);
        window._pricesZoneFilter = null;
        if (typeof window.applyZoneFilter === 'function') window.applyZoneFilter();
      };
    }
    if (window._pricesSorted && typeof window.applyZoneFilter === 'function') { window._pricesZoneFilter = null; window.applyZoneFilter(); }
    // France stays easy to find among 30 rows: its row is highlighted
    const tb = $('prices-tbody');
    if (tb) {
      const mark = () => tb.querySelectorAll('tr.zone-row').forEach(tr => {
        const z = (window._pricesSorted || [])[+tr.dataset.rowIdx];
        tr.classList.toggle('pk-beta-hl', !!z && z.code === 'FR');
      });
      new MutationObserver(mark).observe(tb, { childList: true });
      mark();
    }
  })();

  // ── Today (structure S1): one view (owner, 23 Nov. 2026: keep the expert view only). Its first screen already holds
  // the six tiles and the three spot days of Quick look; the four "what drives the price" cards of Quick look join it,
  // and Discovery (story, quiz, one sentence, glossary) stays whole in a folded section at the bottom ──
  (function today() {
    // (owner, 29 Nov. 2026: the classic Today stays the home until a new landing page is designed together) off for now
    if (!/[?&]pkbhome=1/.test(location.search)) return;
    const mrn2 = $('mrn2'), kpis = $('mrn-kpis'), drivers = $('mrn-q-drivers'), learn = $('mrn-learn'), last = $('hs-morning-idx');
    if (!mrn2 || !learn || !last) return;
    // same order as Quick look: tiles, the three spot days, then the four driver cards
    const days = mrn2.querySelector('.mrn-3d');
    if (drivers && (days || kpis)) (days || kpis).after(drivers);
    // Quick look's « what moved » list goes along; its tiles and negative-price banner repeat Expert's and stay hidden
    const moved = $('mrn-q-moved'), movedSec = moved && moved.closest('section');
    if (movedSec && drivers) drivers.after(movedSec);
    const quick = $('mrn-quick'); if (quick) quick.style.display = 'none';
    const sec = document.createElement('div');
    sec.className = 'hist-section hist-section-strong collapsed'; sec.id = 'hs-morning-learn';
    sec.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'hs-morning-learn\')"><div class="hist-section-title">' +
      T('Découverte · le marché du jour expliqué', 'Discovery · today’s market explained') + '<span class="pk-hs-meta">' +
      T('l’histoire du jour, le quiz, la phrase à retenir, le glossaire', 'the story of the day, the quiz, the one sentence, the glossary') +
      '</span></div><svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div><div class="hist-section-body open"></div>';
    sec.lastChild.appendChild(learn);
    last.after(sec);
    // (brief of 25 Nov. 2026, owner's choice pending) the first screen keeps six blocks: the day's sentence, the
    // origination benchmarks, the key figures (spot, Cal+1, gas, carbon), what moved, the news. The rest of the day
    // (three spot days, the four driver cards, what moved, the next 4 weeks) waits one click away in a folded
    // section, and the deeper sections start folded: nothing leaves the page
    const fold = (id, fr, en, dfr, den, nodes) => {
      const x = document.createElement('div');
      x.className = 'hist-section hist-section-strong collapsed'; x.id = id;
      x.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')"><div class="hist-section-title">' + T(fr, en) + '<span class="pk-hs-meta">' + T(dfr, den) +
        '</span></div><svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div><div class="hist-section-body open"></div>';
      nodes.filter(Boolean).forEach(n => x.lastChild.appendChild(n));
      return x;
    };
    const d30 = document.getElementById('mrn-30d'), d30Card = d30 && d30.closest('section');
    const detail = fold('hs-morning-detail', 'Le détail du jour', 'The day in detail',
      'les trois journées spot, ce qui fait le prix, les 4 prochaines semaines', 'the three spot days, what drives the price, the next 4 weeks',
      [days, drivers, movedSec, d30Card]);
    mrn2.after(detail);
    ['hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc'].forEach(id => { const x = $(id); if (x) x.classList.add('collapsed'); });
    window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { morning: [['Expert', ['mrn2', 'hs-morning-detail', 'hs-morning-2', 'hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc', 'hs-morning-idx', 'hs-morning-learn']]] });
  })();

  // ── Batteries › Europe: the co-optimised value is a PowerKlock model, a tool (owner's note 202, 29 Nov. 2026) ──
  (function bessTool() {
    const mark = () => document.querySelectorAll('#page-bess .table-title').forEach(t => {
      const own = [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (t.querySelector('.pk-beta-tool') || (window.pkEN ? pkEN(own) : own) !== 'Co-optimised value by zone') return;
      const b = document.createElement('span'); b.className = 'pk-beta-tool';
      b.textContent = T('Outil · calcul PowerKlock', 'Tool · PowerKlock model'); t.appendChild(b);
    });
    window.addEventListener('load', () => { mark(); setTimeout(mark, 1500); });
    document.addEventListener('click', () => setTimeout(mark, 400));
  })();

  // ── Beta notice ──
  const main = document.querySelector('main') || document.body;
  const note = document.createElement('div');
  note.className = 'pk-beta-note';
  note.innerHTML = T('<b>Version bêta</b> · nouvelle organisation de <i>Électricité spot › Vue d’ensemble</i> et <i>Day-ahead › Quotidien</i>. Bouton « Bêta » en haut pour revenir à la version actuelle.',
                     '<b>Beta</b> · new layout of <i>Power spot › Overview</i> and <i>Day-ahead › Daily</i>. “Beta” button at the top to go back to the current version.');
  main.insertBefore(note, main.firstChild);
})();
