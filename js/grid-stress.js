// ════════════════════════════════════════════════════════════════════
// GRID UNDER STRESS · Markets › Day-ahead › Balancing (owner, 11 Dec. 2026, after Monday 7 December 2026)
//   one section under the imbalance board, for the day the board shows:
//   · forecast error: demand above the TSO's day-ahead forecast, solar and wind below theirs, and the residual
//     shortfall (the three added), hour by hour, against the day before (data/history/forecast, Energy-Charts:
//     TSO forecasts published on ENTSO-E and actuals; the same calculation as scripts/fetch_grid_stress.py)
//   · grid frequency (minimum, longest stretch under 49.95 Hz) and the minutes the European balancing price sat at
//     its €15,000/MWh cap (Belgian marginal price, Elia; the secondary reserve price apart) — data/history/grid_stress.json, written at 05:00 Paris
//   · the French imbalance price PRE− (data/history/fr_imbalance_price) and oil and coal running (data/history/rte)
//   · a « grid under stress » banner with the PowerKlock warning mark when a threshold is met
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const page = document.getElementById('page-imbalance'); if (!page) return;
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const FR = () => !window.PKI18n || PKI18n.lang !== 'en';
  const num = (v, d) => { if (v == null || !isFinite(v)) return '–';
    // English digits everywhere: js/i18n.js turns 1,234.5 into 1 234,5 on the French page
    const [i, f] = Math.abs(v).toFixed(d).split('.'), g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '−' : '') + g + (f ? '.' + f : ''); };
  const sg = (v, d) => v == null || !isFinite(v) ? '' : (v < 0 ? '−' : '+') + num(Math.abs(v), d);
  const THR = { imb: 1000, freqMin: 10, gapGW: 5 };
  const files = new Map();
  const getJ = rel => { if (!files.has(rel)) files.set(rel, fetchJSON(rel).catch(() => null)); return files.get(rel); };
  const addDay = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };

  // ── the section (same template as the board above it) ──
  const sec = document.createElement('div');
  sec.className = 'hist-section hist-section-strong'; sec.id = 'hs-imbalance-stress';
  sec.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'hs-imbalance-stress\')"><div class="hist-section-title">' +
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>' +
    T('Réseau sous tension', 'Grid under stress') + '<span class="pk-hs-meta" id="gs-meta"></span></div>' +
    '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div>' +
    '<div class="hist-section-body open" id="hs-body-imbalance-stress">' +
    '<div id="gs-alert"></div><div class="kpi-strip fuel-kpis" id="gs-kpis"></div>' +
    '<div class="fuel-grid-2">' +
    '<div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title" id="gs-fe-title">' + T('Erreur de prévision, heure par heure', 'Forecast error, hour by hour') + '</div>' +
    '<div class="fuel-card-sub" id="gs-fe-sub">' + T('GW · au-dessus de 0 : il manque de l’électricité par rapport à la prévision de la veille', 'GW · above 0: electricity missing against the day-ahead forecast') + '</div></div><span class="source-badge">Energy-Charts</span></div>' +
    '<div style="position:relative;height:290px"><canvas id="gs-fe" style="width:100%;height:290px"></canvas></div></div>' +
    '<div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">' + T('Minutes de tension, 90 jours', 'Minutes of stress, 90 days') + '</div>' +
    '<div class="fuel-card-sub" id="gs-days-sub">' + T('Plus longue durée sous 49,95 Hz et minutes au plafond de 15 000 €/MWh, par jour', 'Longest stretch under 49.95 Hz and minutes at the €15,000/MWh cap, per day') + '</div></div><span class="source-badge">Energy-Charts · Elia</span></div>' +
    '<div style="position:relative;height:290px"><canvas id="gs-days" style="width:100%;height:290px"></canvas></div></div>' +
    '</div>' +
    '<div class="fuel-note">' + T('Sources : Energy-Charts (prévisions de la veille des gestionnaires de réseau et réalisé ; fréquence, Fraunhofer ISE, CC BY 4.0), Elia, ENTSO-E, RTE éCO2mix · heures de Paris.',
      'Sources: Energy-Charts (TSO day-ahead forecasts and actuals; frequency, Fraunhofer ISE, CC BY 4.0), Elia, ENTSO-E, RTE éCO2mix · Paris time.') +
    '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' +
    '<p>' + T('Erreur de prévision : pour chaque heure, consommation réalisée moins prévision de la veille, plus le manque de solaire et d’éolien (prévision moins réalisé) ; leur somme est le manque résiduel. Prévisions publiées la veille par les gestionnaires de réseau sur ENTSO-E et réalisé, relevés par Energy-Charts, en moyenne horaire : les valeurs au quart d’heure diffèrent de quelques centaines de MW (le 7 décembre 2026 : +7,1 GW contre +7,2 GW de consommation à 16h dans éCO2mix, 3,3 GW de solaire manquant sur 14h-15h contre 3,5 GW au quart d’heure de 14h00, manque résiduel 9,7 GW contre environ 10,4 GW).',
      'Forecast error: for each hour, actual demand minus the day-ahead forecast, plus the solar and wind shortfalls (forecast minus actual); their sum is the residual shortfall. Forecasts published the day before by the TSOs on ENTSO-E and actuals, collected by Energy-Charts, as hourly averages: quarter-hour values differ by a few hundred MW (on 7 December 2026: +7.1 GW vs +7.2 GW of demand at 16:00 in éCO2mix, 3.3 GW of solar missing for 14:00–15:00 vs 3.5 GW at the 14:00 quarter-hour, residual shortfall 9.7 GW vs about 10.4 GW).') + '</p>' +
    '<p>' + T('Fréquence : mesure à la seconde de Fraunhofer ISE à Fribourg (le réseau continental européen est synchrone : c’est aussi la fréquence de la France). Plus longue durée sous 49,95 Hz = la plus longue suite de secondes sous ce seuil.',
      'Frequency: Fraunhofer ISE’s one-second measurement at Freiburg (the continental European grid is synchronous: it is France’s frequency too). Longest stretch under 49.95 Hz = the longest run of seconds under that threshold.') + '</p>' +
    '<p>' + T('Plafond : minutes où le prix marginal d’activation à la hausse publié par Elia à la minute (le prix le plus haut de l’énergie d’équilibrage activée à la hausse dans la minute, réserves secondaire et tertiaire) vaut exactement 15 000 €/MWh, le plafond des plateformes européennes (ACER, décision 09/2024, annexe I). Le prix de la réserve secondaire seul (prix commun PICASSO, série r2priceup d’Elia) s’approche du plafond sans s’y poser : il est compté au plafond à partir de 14 999 €/MWh. Le 7 décembre 2026, le prix marginal est au plafond de 15h15 à 15h44 (28 minutes, sauf 15h25 et 15h40), la réserve secondaire de 15h30 à 15h40 (11 minutes, au plus 14 999,99 €/MWh). Prix des écarts PRE− : ENTSO-E (A85), encore révisé par RTE les jours suivants. Fioul et charbon : moyenne du jour, RTE éCO2mix.',
      'Cap: minutes when the upward marginal activation price Elia publishes per minute (the highest price of the upward balancing energy activated in the minute, secondary and tertiary reserves) is exactly €15,000/MWh, the cap of the European platforms (ACER Decision 09/2024, Annex I). The secondary reserve price alone (the common PICASSO price, Elia’s r2priceup series) nears the cap without settling on it: it counts as at the cap from €14,999/MWh. On 7 December 2026 the marginal price is at the cap from 15:15 to 15:44 (28 minutes, except 15:25 and 15:40), the secondary reserve from 15:30 to 15:40 (11 minutes, at most €14,999.99/MWh). Imbalance price PRE−: ENTSO-E (A85), still revised by RTE in the following days. Oil and coal: daily average, RTE éCO2mix.') + '</p>' +
    '<p>' + T('Alerte « réseau sous tension » : prix des écarts PRE− au-dessus de 1 000 €/MWh, ou fréquence sous 49,95 Hz plus de 10 minutes d’affilée, ou manque résiduel au-dessus de 5 GW. Fréquence et plafond sont relevés chaque matin à 5 h (scripts/fetch_grid_stress.py).',
      '« Grid under stress » alert: imbalance price PRE− above €1,000/MWh, or frequency under 49.95 Hz for more than 10 minutes in a row, or residual shortfall above 5 GW. Frequency and cap are collected every morning at 05:00 (scripts/fetch_grid_stress.py).') + '</p>' +
    '</div></details></div></div>';
  const after = document.getElementById('hs-imbalance-0');
  if (after && after.parentNode) after.parentNode.insertBefore(sec, after.nextSibling); else page.appendChild(sec);
  const css = document.createElement('style');
  css.textContent = '.gs-alert{display:flex;gap:10px;align-items:flex-start;border:1px solid rgba(255,253,130,.45);border-left:4px solid var(--accent);background:rgba(255,253,130,.06);border-radius:8px;padding:10px 12px;margin:0 0 12px;font-size:13px;line-height:1.45;color:var(--text2)}' +
    '.gs-alert img{width:22px;height:22px;flex:0 0 22px;border-radius:5px}.gs-alert b{color:var(--text)}';
  document.head.appendChild(css);

  // ── data of one day ──
  async function forecastError(day) {
    const j = await getJ('history/forecast/' + day.slice(0, 7) + '.json');
    const fr = j && j.days && j.days[day] && j.days[day].FR;
    if (!fr || !fr.load) return null;
    const gap = (k, s) => { const x = fr[k] || {}, fc = x.fc || [], act = x.act || []; return act.map((a, i) => a != null && fc[i] != null ? s * (a - fc[i]) : null); };
    const load = gap('load', 1), solar = gap('solar', -1), wind = gap('wind', -1);
    const resid = load.map((v, i) => v == null ? null : v + (solar[i] || 0) + (wind[i] || 0));
    const hrs = resid.map((v, i) => v != null ? i : -1).filter(i => i >= 0);
    if (!hrs.length) return null;
    const i = hrs.reduce((a, b) => resid[b] > resid[a] ? b : a, hrs[0]);
    return { load, solar, wind, resid, max: resid[i], at: i, full: hrs.length >= 20 };
  }
  async function imbalance(day) {
    const j = await getJ('history/fr_imbalance_price/' + day.slice(0, 7) + '.json');
    const v = (j && j.days && j.days[day] && j.days[day].short || []).filter(x => x != null);
    if (v.length < 90) return null;
    const mx = Math.max(...v); return { max: mx, at: (j.days[day].short.indexOf(mx)), over: v.filter(x => x > THR.imb).length };
  }
  async function fossil(day) {
    const j = await getJ('history/rte/' + day.slice(0, 7) + '.json');
    const d = j && j.days && j.days[day]; if (!d) return null;
    const m = k => { const v = (d[k] || []).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const o = m('oil'), c = m('coal'); return o == null && c == null ? null : { oil: o, coal: c, sum: (o || 0) + (c || 0) };
  }
  const qh = i => String(Math.floor(i / 4)).padStart(2, '0') + T('h', ':') + String(i % 4 * 15).padStart(2, '0');

  let drawn = null;
  async function draw() {
    if (!page.classList.contains('active')) return;
    const day = (typeof IMB !== 'undefined' && IMB.shown) || addDay(pkTodayISO(), -1);
    if (drawn === day + (FR() ? 'fr' : 'en')) return;
    drawn = day + (FR() ? 'fr' : 'en');
    const prev = addDay(day, -1);
    const [gs, fe, feP, im, imP, fo, foP] = await Promise.all([getJ('history/grid_stress.json'), forecastError(day), forecastError(prev), imbalance(day), imbalance(prev), fossil(day), fossil(prev)]);
    const G = (gs && gs.days) || {}, g = G[day] || {}, gP = G[prev] || {};
    const f = g.freq, fP = gP.freq, be = g.be, beP = gP.be;
    const vs = (a, b, d, u) => a != null && b != null ? `${sg(a - b, d)} ${u} vs ${T('veille', 'day before')}` : T('veille non disponible', 'day before not available');
    document.getElementById('gs-meta').textContent = _renFmtDay(day);
    document.getElementById('gs-kpis').innerHTML =
      _fuelKpi(T('Manque résiduel max', 'Largest residual shortfall'), fe ? num(fe.max / 1000, 1) : '–', 'GW', fe ? `${vs(fe.max / 1000, feP && feP.max / 1000, 1, 'GW')} · ${String(fe.at).padStart(2, '0')}h` : '', null, 'down') +
      _fuelKpi(T('Consommation au-dessus de la prévision', 'Demand above forecast'), fe ? num(Math.max(...fe.load.filter(x => x != null)) / 1000, 1) : '–', 'GW',
        fe && feP ? vs(Math.max(...fe.load.filter(x => x != null)) / 1000, Math.max(...feP.load.filter(x => x != null)) / 1000, 1, 'GW') : '', null, 'down') +
      _fuelKpi(T('Fréquence minimale', 'Lowest frequency'), f ? num(f.min, 3) : '–', 'Hz', f ? (fP ? `${sg((f.min - fP.min) * 1000, 0)} mHz vs ${T('veille', 'day before')}` : '') + ` · ${f.minAt.slice(0, 5)} · ${T('sous 49,95 Hz', 'under 49.95 Hz')} ${num(f.longestMin, 0)} min ${T('d’affilée', 'in a row')}` : T('relevé chaque matin à 5 h', 'collected every morning at 05:00'), null, 'up') +
      _fuelKpi(T('Prix marginal belge au plafond', 'Belgian marginal price at the cap'), be ? String(be.capMin) : '–', 'min', be ? vs(be.capMin, beP && beP.capMin, 0, 'min') + (be.capFrom ? ` · ${be.capFrom}–${be.capTo}` : '') + (be.afrr ? ` · ${T('réserve secondaire', 'secondary reserve')} ${be.afrr.capMin} min` : '') : '', null, 'down') +
      _fuelKpi(T('Activation à la hausse max, Allemagne', 'Highest upward activation, Germany'), g.de ? num(g.de.max, 0) : '–', '€/MWh',
        g.de ? `${vs(g.de.max, gP.de && gP.de.max, 0, '€')} · ${g.de.maxAt}` + (g.nl ? ` · ${T('Pays-Bas', 'Netherlands')} ${num(g.nl.max, 0)} €` : '') : T('ENTSO-E, relevé chaque matin', 'ENTSO-E, collected every morning')) +
      _fuelKpi(T('Prix des écarts PRE− max', 'Highest imbalance price PRE−'), im ? num(im.max, 0) : '–', '€/MWh', im ? `${vs(im.max, imP && imP.max, 0, '€')} · ${qh(im.at)} · ${im.over} ${T('quarts d’heure > 1 000 €', 'quarter-hours > €1,000')}` : T('publié en général le lendemain', 'usually published the next day')) +
      _fuelKpi(T('Fioul et charbon en marche', 'Oil and coal running'), fo ? num(fo.sum, 0) : '–', 'MW', fo ? `${vs(fo.sum, foP && foP.sum, 0, 'MW')} · ${T('moyenne du jour', 'daily average')}` : '', null, 'down');

    // the banner: the thresholds met that day
    const why = [];
    if (im && im.max > THR.imb) why.push(T(`prix des écarts à ${num(im.max, 0)} €/MWh (${qh(im.at)})`, `imbalance price at €${num(im.max, 0)}/MWh (${qh(im.at)})`));
    if (f && f.longestMin > THR.freqMin) why.push(T(`fréquence sous 49,95 Hz pendant ${num(f.longestMin, 0)} min (${f.longestFrom.slice(0, 5)}–${f.longestTo.slice(0, 5)}), au plus bas ${num(f.min, 3)} Hz`, `frequency under 49.95 Hz for ${num(f.longestMin, 0)} min (${f.longestFrom.slice(0, 5)}–${f.longestTo.slice(0, 5)}), lowest ${num(f.min, 3)} Hz`));
    if (fe && fe.max > THR.gapGW * 1000) why.push(T(`il manque ${num(fe.max / 1000, 1)} GW par rapport aux prévisions de la veille (${String(fe.at).padStart(2, '0')}h)`, `${num(fe.max / 1000, 1)} GW short of the day-ahead forecasts (${String(fe.at).padStart(2, '0')}:00)`));
    document.getElementById('gs-alert').innerHTML = why.length ? '<div class="gs-alert" role="status"><img src="assets/icon-192.png" alt="">' +
      '<div><b>' + T('Réseau sous tension', 'Grid under stress') + ' · ' + _renFmtDay(day) + '</b><br>' + why.join(T(' ; ', '; ')) + '.' +
      (be && be.capMin ? T(` Prix marginal belge de l’équilibrage au plafond de 15 000 €/MWh pendant ${be.capMin} min` + (be.afrr && be.afrr.capMin ? `, réserve secondaire à ${num(be.afrr.max, 2)} €/MWh au plus` : '') + '.', ` Belgian marginal balancing price at the €15,000/MWh cap for ${be.capMin} min` + (be.afrr && be.afrr.capMin ? `, secondary reserve at €${num(be.afrr.max, 2)}/MWh at most` : '') + '.') : '') + '</div></div>' : '';

    // forecast error hour by hour, the day against the day before (physical quantities: straight lines)
    if (fe) {
      const lbl = fe.resid.map((_, i) => String(i).padStart(2, '0') + 'h'), k = x => x == null ? null : Math.round(x / 100) / 10;
      _fuelChart('gs-fe', { type: 'line', data: { labels: lbl, datasets: [
        _fuelLineDs(T('Manque résiduel', 'Residual shortfall') + ' · ' + _renFmtDay(day), fe.resid.map(k), '#ED6965', { borderWidth: 2.4, pointRadius: 0 }),
        _fuelLineDs(T('Manque résiduel la veille', 'Residual shortfall the day before'), feP ? feP.resid.map(k) : [], '#B8C9D9', { borderWidth: 1.4, borderDash: [5, 4], pointRadius: 0 }),
        _fuelLineDs(T('Consommation − prévision', 'Demand − forecast'), fe.load.map(k), '#7FC8F8', { borderWidth: 1.4, pointRadius: 0 }),
        _fuelLineDs(T('Solaire manquant', 'Solar shortfall'), fe.solar.map(k), '#FFD166', { borderWidth: 1.4, pointRadius: 0 }),
        _fuelLineDs(T('Éolien manquant', 'Wind shortfall'), fe.wind.map(k), '#14D3A9', { borderWidth: 1.4, pointRadius: 0 }),
      ] }, options: _fuelOpts({ pkSteps: false, scales: { x: _fuelXAxis(), y: _fuelAxis('GW') }, plugins: { legend: { labels: { color: C_TX2, font: { size: 10 }, boxWidth: 14 } } } }) }, 'forecast-error');
    } else noDataMsg('gs-fe', T('Pas de prévisions pour ce jour', 'No forecasts for this day'), '');

    // 90 days: longest stretch under 49.95 Hz and minutes at the cap
    const ks = Object.keys(G).filter(d => d <= day).sort().slice(-90);
    if (ks.length) {
      const L = d => _renFmtDay(d);
      _fuelChart('gs-days', { type: 'bar', data: { labels: ks.map(L), datasets: [
        { label: T('Plus longue durée sous 49,95 Hz (min)', 'Longest stretch under 49.95 Hz (min)'), data: ks.map(d => G[d].freq ? G[d].freq.longestMin : null), backgroundColor: '#7FC8F8' },
        { label: T('Minutes au plafond de 15 000 €/MWh, prix marginal belge (Elia)', 'Minutes at the €15,000/MWh cap, Belgian marginal price (Elia)'), data: ks.map(d => G[d].be ? G[d].be.capMin : null), backgroundColor: '#ED6965' },
      ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('min') }, plugins: { legend: { labels: { color: C_TX2, font: { size: 10 }, boxWidth: 14 } } } }) }, 'grid-stress-days');
      const nS = ks.filter(d => (G[d].stress || []).length).length;
      document.getElementById('gs-days-sub').textContent = T(`${ks.length} jours · ${nS} jour${nS > 1 ? 's' : ''} sous tension (au moins un seuil franchi)`, `${ks.length} days · ${nS} day${nS > 1 ? 's' : ''} under stress (at least one threshold met)`);
    } else noDataMsg('gs-days', T('Premier relevé demain à 5 h', 'First collection tomorrow at 05:00'), '');
  }

  // follow the day the board shows (its badge changes when the reader moves a day) and the page opening
  const badge = document.getElementById('imb-day');
  if (badge) new MutationObserver(() => setTimeout(draw, 50)).observe(badge, { childList: true, characterData: true, subtree: true });
  new MutationObserver(() => draw()).observe(page, { attributes: true, attributeFilter: ['class'] });
  window.PKGridStress = { draw: () => { drawn = null; return draw(); } };
  draw();
})();
