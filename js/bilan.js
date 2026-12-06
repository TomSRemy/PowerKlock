// ════════════════════════════════════════════════════════════════════
// bilan.js · the yearly review of the French power system (Système électrique › Bilan électrique), RTE "Bilan
// électrique" style, from data/history/bilan.json (scripts/build_bilan.py, rebuilt every day):
//   the current year to date against the same period of the year before, every past year complete against the
//   one before; key figures, a sentence written from them, production by source, prices, consumption, exchanges
//   by border, emissions since 2015, installed capacity, the year's regulatory milestones (js/regulatory.js)
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const N = (v, d = 1) => v == null || isNaN(v) ? '–' : T(Number(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), Number(v).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const S = (v, d = 1, u = '') => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + N(Math.abs(v), d) + u;
  const pct = (a, b) => a == null || !b ? null : (a / b - 1) * 100;
  // a difference as a change in % of the earlier figure (from 0 to anything: ±100 %), for the steady band of rule C
  const rd = (a, b) => a == null || b == null || !isFinite(a) || !isFinite(b) ? null : b ? (a - b) / Math.abs(b) * 100 : a === b ? 0 : a > b ? 100 : -100;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // the palette's solar (js/pk-chart-system.js, loaded after this file): a deeper gold on the beta. Per-month colours
  // (projected months paler) are not recoloured by the palette plugin, so the value is taken here
  const SOLAR = (() => { try { const q = /[?&]beta=([01])/.exec(location.search); return (q ? q[1] === '1' : localStorage.getItem('pk-beta') === '1') ? '#F5A524' : '#FBBF24'; } catch (_) { return '#FBBF24'; } })();
  const SRC = [['nuclear', ['Nucléaire', 'Nuclear'], '#9B6BC4'], ['hydro', ['Hydraulique', 'Hydro'], '#5CB2F5'], ['wind', ['Éolien', 'Wind'], '#14D3A9'], ['solar', ['Solaire', 'Solar'], SOLAR],
    ['bio', ['Bioénergies', 'Bioenergy'], '#4E8A2C'], ['gas', ['Gaz', 'Gas'], '#F79A3E'], ['coal', ['Charbon', 'Coal'], '#83563A'], ['oil', ['Fioul', 'Oil'], '#E0525A']];   // = PK_PAL.fuel
  const BORDER = { GB: ['Grande-Bretagne', 'Great Britain'], CH: ['Suisse', 'Switzerland'], IT: ['Italie', 'Italy'], DE: ['Allemagne', 'Germany'], BE: ['Belgique', 'Belgium'], ES: ['Espagne', 'Spain'] };
  const L = a => T(a[0], a[1]);
  let D = null, RM = null, RF = null, RC = null, CS = null, year = null, ZD = null, zyear = null, zoneNote = null;
  const ZNAME = { FR: ['France', 'France'], DE_LU: ['Allemagne', 'Germany'], BE: ['Belgique', 'Belgium'], NL: ['Pays-Bas', 'Netherlands'], ES: ['Espagne', 'Spain'],
    PT: ['Portugal', 'Portugal'], AT: ['Autriche', 'Austria'], CH: ['Suisse', 'Switzerland'], PL: ['Pologne', 'Poland'], CZ: ['Tchéquie', 'Czechia'] };
  // the zone kept by js/scope.js: the hidden #pk-zone select is only synced to it 50 ms after load, without a change
  // event, so a direct load or a reload would read 'all' there and draw France under another zone
  const zoneKey = () => {
    if (window.PKScope && PKScope.zone) return PKScope.zone() || null;
    // js/scope.js loads after the page's first render: read the zone it keeps in the browser, then the select
    let v = null; try { v = localStorage.getItem('pk-scope'); } catch (_) {}
    if (!v) { const e = document.getElementById('pk-zone'); v = e && e.value; }
    if (!v || v === 'all') return null; const u = v.toUpperCase(); return u === 'DE' || u === 'LU' ? 'DE_LU' : u;
  };
  let seq = 0, drawn;   // the latest render wins (a slow first download must not draw over a later zone); the zone drawn
  const ZF = [['nuclear', ['Nucléaire', 'Nuclear'], '#9B6BC4'], ['hydro', ['Hydraulique', 'Hydro'], '#5CB2F5'], ['wind', ['Éolien', 'Wind'], '#14D3A9'], ['solar', ['Solaire', 'Solar'], SOLAR],
    ['biomass', ['Biomasse', 'Biomass'], '#4E8A2C'], ['fossil', ['Fossiles', 'Fossil'], '#F79A3E'], ['other', ['Autres', 'Other'], '#8D99AE']];
  const MON = () => T(['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);

  async function render() {
    const host = document.getElementById('bilan-host'); if (!host) return;
    // the zone chosen at the top (owner, 1 Dec. 2026): France keeps its review from RTE, the other countries with a
    // generation history get theirs from Energy-Charts and ENTSO-E (scripts/build_bilan_zones.py)
    const zk = zoneKey(), tok = ++seq;
    if (zk && zk !== 'FR') {
      if (!ZD) ZD = await fetch((typeof DATA_BASE !== 'undefined' ? DATA_BASE : 'data/') + 'history/bilan_zones.json').then(r => r.ok ? r.json() : null).catch(() => null);
      if (tok !== seq) return;
      if (ZD && ZD.zones && ZD.zones[zk] && Object.keys(ZD.zones[zk].years || {}).length) { drawn = zk; return renderZone(host, zk); }
    }
    zoneNote = zk && zk !== 'FR' ? zk : null;
    if (!D) D = await fetch((typeof DATA_BASE !== 'undefined' ? DATA_BASE : 'data/') + 'history/bilan.json').then(r => r.ok ? r.json() : null).catch(() => null);
    if (!RM) RM = await fetch((typeof DATA_BASE !== 'undefined' ? DATA_BASE : 'data/') + 'residual_mix.json').then(r => r.ok ? r.json() : null).catch(() => null);
    // what only RTE publishes, read every year from its Bilan électrique, and its weather-corrected consumption (ODRÉ):
    // scripts/fetch_rte_bilan.py
    if (!RF) [RF, RC] = await Promise.all(['history/rte_bilan_figures.json', 'history/rte_curtailment.json'].map(f => fetch((typeof DATA_BASE !== 'undefined' ? DATA_BASE : 'data/') + f).then(r => r.ok ? r.json() : null).catch(() => null)));
    if (!CS) CS = await fetch((typeof DATA_BASE !== 'undefined' ? DATA_BASE : 'data/') + 'cspe.json').then(r => r.ok ? r.json() : null).catch(() => null);
    if (tok !== seq) return;
    drawn = zk;
    if (!D) { host.innerHTML = '<div class="fuel-note">' + T('Bilan indisponible.', 'Review not available.') + '</div>'; return; }
    const cur = D.current, y0 = String(cur.year);
    if (!year) year = y0;
    // the running year to its end (scripts/build_bilan.py 'forecast'): what is known plus the rest at this year's pace,
    // against the whole of last year
    const FC = year === y0 && cur.forecast ? cur.forecast : null;
    // the tiles keep what is known in front (against the same period last year); the forecast to the year's end goes
    // underneath in yellow (Tom 2 Nov. 2026)
    const live = year === y0, A = D.years[year], B = live ? cur.prev_same_period : D.years[String(+year - 1)];
    const to = new Date(D.to + 'T12:00:00Z').toLocaleDateString(T('fr-FR', 'en-GB'), { day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(/^1 /, T('1er ', '1 '));   // « 1er décembre » in French
    const vs = live ? T(`même période de ${+year - 1}`, `same period of ${+year - 1}`) : String(+year - 1);
    const yrs = Object.keys(D.years).sort().reverse();
    const kpi = (l, v, u, c, t, sp) => `<div class="bl-k"><span class="bl-kl${t ? ' pk-tt-' + t : ''}">${l}</span><span class="bl-kv">${v}<small>${u}</small></span><span class="bl-kc">${c}</span>${sp ? `<span class="bl-kc bl-split">${sp}</span>` : ''}</div>`;
    // forecast view: what is already known and what is projected, side by side on each tile (Tom 2 Nov. 2026)
    const split = (f, n, d = 1, u = '') => FC && f != null && n != null ? T(`fin d’année prévue ${N(f, d)}${u} (projeté +${N(f - n, d)})`, `year-end forecast ${N(f, d)}${u} (projected +${N(f - n, d)})`) : '';
        // the site's rule (owner, 1 Dec. 2026, STYLEGUIDE § 6 bis): red when it rises, green when it falls, whatever the
    // figure
    // the argument is a change in %: under 0.5 % it is steady (grey); rd() turns a difference into a change in %
    const tn = p => p == null || !isFinite(p) || Math.abs(p) < 0.5 ? '' : p > 0 ? 'bad' : 'good';
    const cl = p => tn(p) === 'bad' ? 'bl-up' : tn(p) === 'good' ? 'bl-dn' : '';
    const ch = (a, b, d = 1, u = ' %') => { const p = pct(a, b); return p == null ? '' : `<span class="${cl(p)}">${S(p, d, u)}</span>`; };
    const sp = A.spot || {}, bsp = (B && B.spot) || {};
    // the row of figures only RTE publishes, for a complete year whose Bilan is out (the running year: not yet)
    const rteRow = () => {
      const F = RF && RF.years && RF.years[year], F0 = RF && RF.years && RF.years[String(+year - 1)], C = RC && RC.years && RC.years[year];
      if (!F || (!F.report && !F.loadCorrTWh)) return live ? `<p class="bl-src" style="margin:4px 0 0">${T(`Le Bilan électrique ${year} de RTE paraît début ${+year + 1} : ses chiffres propres (consommation corrigée du climat, émissions évitées à l'étranger, valeur des exportations…) s'ajouteront ici.`, `RTE's Bilan électrique ${year} comes out early ${+year + 1}: its own figures (weather-corrected consumption, emissions avoided abroad, export value…) will be added here.`)}</p>` : '';
      const d = k => F[k] != null && F0 && F0[k] != null ? F[k] - F0[k] : null, v = (x, dd = 1) => x == null ? '–' : N(x, dd);
      const r0 = k => d(k) == null ? null : rd(F[k], F0[k]);
      const vs0 = k => d(k) == null ? '' : `<span class="${cl(r0(k))}">${S(d(k), 1)}</span> vs ${+year - 1}`;
      const cells = [
        F.loadCorrTWh != null && kpi(T('Consommation corrigée du climat', 'Weather-corrected consumption'), v(F.loadCorrTWh), 'TWh', `${T('brute', 'gross')} ${v(F.loadGrossTWh)} TWh · ${vs0('loadCorrTWh')}${F.loadStatus && F.loadStatus !== 'Définitif' ? ' · ' + T(F.loadStatus.toLowerCase(), F.loadStatus === 'Consolidé' ? 'consolidated' : 'provisional') : ''}`, tn(r0('loadCorrTWh'))),
        F.avoidedMt != null && kpi(T("Émissions évitées à l'étranger", 'Emissions avoided abroad'), v(F.avoidedMt), 'MtCO₂', `${T('par les exportations françaises', 'by French exports')} · ${vs0('avoidedMt')}`, tn(r0('avoidedMt'))),
        F.exportBn != null && kpi(T('Valeur nette des exportations', 'Net value of exports'), v(F.exportBn), T('Md€', 'bn €'), vs0('exportBn')),
        F.lcaMt != null && kpi(T('Émissions en cycle de vie', 'Life-cycle emissions'), v(F.lcaMt), 'MtCO₂', `${F.lcaG != null ? v(F.lcaG) + ' g/kWh · ' : ''}${T('production française', 'French production')}`, tn(r0('lcaMt'))),
        F.consMt != null && kpi(T('Émissions de la consommation', 'Emissions of consumption'), v(F.consMt), 'MtCO₂', `${T('directes, consommation française', 'direct, French consumption')} · ${vs0('consMt')}`, tn(r0('consMt'))),
        C && C.total != null && kpi(T('Renouvelables arrêtés aux prix négatifs', 'Renewables stopped at negative prices'), v(C.total), 'TWh', C.wind != null ? `${T('éolien', 'wind')} ${v(C.wind)} · ${T('solaire', 'solar')} ${v(C.solar)} TWh` : T('estimation RTE', 'RTE estimate')),
        F.resAdjTWh != null && kpi(T('Baisses ordonnées par RTE', 'Cuts ordered by RTE'), v(F.resAdjTWh * 1000, 0), 'GWh', T('éolien et solaire, mécanisme d\'ajustement et ordres de sauvegarde', 'wind and solar, balancing mechanism and safeguard orders')),
      ].filter(Boolean);
      return cells.length ? `<div class="bl-t" style="margin-top:14px"><h2>${T('Selon RTE', 'According to RTE')}</h2><span class="bl-src">${F.report ? `<a href="${esc(F.report)}" target="_blank" rel="noopener" style="color:#7FC8F8">${T('Bilan électrique', 'Bilan électrique')} ${year}</a>` : 'RTE'} · ODRÉ · ${T('lu chaque année', 'read every year')}</span></div><div class="bl-kpis">${cells.join('')}</div>` : '';
    };
    // the sentence: what moved most, in plain words
    const dS = k => A.by_source[k] - ((B && B.by_source[k]) || 0);
    const movers = SRC.map(([k, n]) => [k, n, dS(k)]).sort((a, b) => Math.abs(b[2]) - Math.abs(a[2])).slice(0, 3);
    const sent = B ? T(`Production ${pct(A.production, B.production) >= 0 ? 'en hausse' : 'en baisse'} de ${N(Math.abs(pct(A.production, B.production)), 1)} % (${N(A.production, 1)} TWh) ; `, `Production ${pct(A.production, B.production) >= 0 ? 'up' : 'down'} ${N(Math.abs(pct(A.production, B.production)), 1)} % (${N(A.production, 1)} TWh); `) +
      movers.map(([, n, d]) => `${L(n).toLowerCase()} ${S(d, 1, ' TWh')}`).join(', ') + '. ' +
      T(`Consommation ${S(pct(A.load, B.load), 1, ' %')}, solde ${A.net_export >= 0 ? 'exportateur' : 'importateur'} ${N(Math.abs(A.net_export), 1)} TWh. Spot moyen ${N(sp.avg, 1)} €/MWh (${S(pct(sp.avg, bsp.avg), 0, ' %')}), ${N(sp.neg_h, 0)} heures à prix négatif (${N(bsp.neg_h, 0)} sur la ${live ? 'même période' : 'année'} ${+year - 1}).`,
        `Consumption ${S(pct(A.load, B.load), 1, ' %')}, net ${A.net_export >= 0 ? 'exports' : 'imports'} ${N(Math.abs(A.net_export), 1)} TWh. Average spot ${N(sp.avg, 1)} €/MWh (${S(pct(sp.avg, bsp.avg), 0, ' %')}), ${N(sp.neg_h, 0)} negative-price hours (${N(bsp.neg_h, 0)} in the ${live ? 'same period of' : 'year'} ${+year - 1}).`) : '';
    host.setAttribute('translate', 'no');
    const zn = zoneNote ? `<p class="bl-note">${T('Pas de bilan pour cette zone : le site n’a l’historique de production que de ', 'No review for this zone: the site has a generation history only for ')}${Object.values(ZNAME).map(L).join(', ')}. ${T('Voici la France.', 'Here is France.')}</p>` : '';
    clearCharts(host);
    host.innerHTML = zn + `
      <div class="bl-head"><div><h1 class="bl-h1">${T('Bilan électrique', 'Power system review')} ${year}${FC ? T(', à date et fin d’année prévue', ', to date and year-end forecast') : live ? T(', à date', ', to date') : ''}</h1>
        <p class="bl-sub">${FC ? T(`Les chiffres : du 1er janvier au ${to}, comparés à la même période de ${+year - 1}. En jaune, la fin d’année prévue : le réalisé, puis la fin de l’année au rythme de ${year} (chaque volume × ${year} à date ÷ la même période de ${+year - 1}), le spot des jours restants à leur forward. Le Bilan de RTE paraît début ${+year + 1}.`, `The figures: 1 January to ${to}, against the same period of ${+year - 1}. In yellow, the year-end forecast: what is known, then the rest of the year at ${year}’s pace (each volume × ${year} to date ÷ the same period of ${+year - 1}), the spot of the days left at their forward. RTE’s Bilan comes out early ${+year + 1}.`) : live ? T(`Du 1er janvier au ${to} ${year}, comparé à la ${vs} · mis à jour chaque jour`, `1 January to ${to} ${year}, against the ${vs} · updated daily`) : T(`Année complète, comparée à ${vs}`, `Full year, against ${vs}`)}</p></div>
        <div class="bl-yrs">${yrs.map(y => `<button type="button" class="bl-y${y === year ? ' on' : ''}" data-y="${y}">${y === y0 ? y + T(' à date', ' to date') : y}</button>`).join('')}</div></div>
      <div class="bl-kpis">
        ${kpi(T('Consommation', 'Consumption'), N(A.load, 1), 'TWh', `${ch(A.load, B && B.load)} · ${T('pointe', 'peak')} ${N(A.peak_gw, 1)} GW`, tn(pct(A.load, B && B.load)), split(FC && FC.load, A.load, 1, ' TWh'))}
        ${kpi(T('Production', 'Production'), N(A.production, 1), 'TWh', `${ch(A.production, B && B.production, 1, ' %', false)} vs ${vs}`, tn(pct(A.production, B && B.production)), split(FC && FC.production, A.production, 1, ' TWh'))}
        ${kpi(T('Bas carbone', 'Low-carbon'), N(A.low_carbon_pct, 1), '%', `${T('de la production', 'of production')} · ${N(B && B.low_carbon_pct, 1)} % ${T('avant', 'before')}`, tn(B ? rd(A.low_carbon_pct, B.low_carbon_pct) : null), FC ? T(`fin d’année prévue ${N(FC.low_carbon_pct, 1)} %`, `year-end forecast ${N(FC.low_carbon_pct, 1)} %`) : '')}
        ${kpi(A.net_export >= 0 ? T('Solde exportateur', 'Net exports') : T('Solde importateur', 'Net imports'), N(Math.abs(A.net_export), 1), 'TWh', `${B ? `<span class="${cl(rd(A.net_export, B.net_export))}">${S(A.net_export - B.net_export, 1, ' TWh')}</span>` : '–'} · ${N(100 * A.net_export / A.production, 0)} % ${T('de la production', 'of production')}`, tn(B ? rd(A.net_export, B.net_export) : null), split(FC && FC.net_export, A.net_export, 1, ' TWh'))}
        ${kpi(T('Spot moyen', 'Average spot'), N(sp.avg, 1), '€/MWh', `${ch(sp.avg, bsp.avg, 0)} · ${N(bsp.avg, 1)} € ${T('avant', 'before')}`, tn(pct(sp.avg, bsp.avg)), FC && FC.spot && FC.spot.forwards ? T(`fin d’année prévue ${N(FC.spot.avg, 1)} € (forwards ${Object.values(FC.spot.forwards).map(v => N(v, 0)).join(' / ')} € sur les ${FC.spot.days - (sp.days || 0)} j restants)`, `year-end forecast ${N(FC.spot.avg, 1)} € (forwards ${Object.values(FC.spot.forwards).map(v => N(v, 0)).join(' / ')} € over the ${FC.spot.days - (sp.days || 0)} d left)`) : '')}
        ${kpi(T('Heures négatives', 'Negative hours'), N(sp.neg_h, 0), 'h', `${B ? `<span class="${cl(rd(sp.neg_h || 0, bsp.neg_h || 0))}">${S((sp.neg_h || 0) - (bsp.neg_h || 0), 0, ' h')}</span>` : '–'} · ${N(sp.high_h, 0)} h ${T('au-dessus de 100 €', 'above 100 €')}`, tn(B ? rd(sp.neg_h || 0, bsp.neg_h || 0) : null), split(FC && FC.spot && FC.spot.neg_h, sp.neg_h, 0, ' h'))}
      </div>
      ${sent ? `<p class="bl-lead">${esc(sent)}</p>` : ''}
      ${rteRow()}
      ${RF && RF.years ? `<section class="bl-blk"><div class="bl-t"><h2>${T('Selon RTE, année après année', 'According to RTE, year after year')}</h2><span class="bl-src">RTE, Bilan électrique · ODRÉ · ${T('lu chaque année', 'read every year')}</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:280px"><canvas id="bl-rte-load"></canvas></div><div class="bl-c" style="height:280px"><canvas id="bl-rte-co2"></canvas></div></div>
        <div class="bl-cols" style="margin-top:10px"><div class="bl-c" style="height:280px"><canvas id="bl-rte-curt"></canvas></div><div class="bl-c" style="height:280px"><canvas id="bl-rte-exp"></canvas></div></div></section>` : ''}
      ${CS && CS.years ? `<section class="bl-blk"><div class="bl-t"><h2>${T('Financement du soutien aux renouvelables', 'Funding renewable support')}</h2><span class="bl-src">${T('CRE, délibération annuelle · M€', 'CRE, annual deliberation · M€')}</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:280px"><canvas id="bl-cspe"></canvas></div>${cspeMini()}</div>
        <p class="bl-foot" style="margin:6px 0 0">${T('Charges de service public de l’énergie dues aux renouvelables électriques (éolien, solaire, bioénergies ; hors biométhane, compté côté gaz) : ce que les fournisseurs reversent aux producteurs au-delà du prix de marché. Négatif une année où les prix de marché ont dépassé le tarif garanti (2022) : les producteurs ont alors reversé l’écart.', 'Public-service charges for electricity renewables (wind, solar, bioenergy; biomethane excluded, counted on the gas side): what suppliers pay producers above the market price. Negative in a year when market prices exceeded the guaranteed tariff (2022): producers then paid back the gap.')}</p></section>` : ''}
      <section class="bl-blk"><div class="bl-t"><h2>${T('Production par filière', 'Production by source')}</h2><span class="bl-src">RTE éCO2mix · TWh</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:340px"><canvas id="bl-src"></canvas></div><div class="bl-c" style="height:340px"><canvas id="bl-mon"></canvas></div></div></section>
      <section class="bl-blk"><div class="bl-t"><h2>${T('Prix', 'Prices')}</h2><span class="bl-src">ENTSO-E day-ahead · €/MWh</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:340px"><canvas id="bl-spot"></canvas></div><div class="bl-c" style="height:340px"><canvas id="bl-neg"></canvas></div></div>
        <div class="bl-mini bl-mini-row">${[[N(sp.avg, 1) + ' €', T('spot moyen', 'average spot')], [N(sp.neg_h, 0) + ' h', T('à prix négatif', 'at a negative price')], [N(sp.high_h, 0) + ' h', T('au-dessus de 100 €/MWh', 'above 100 €/MWh')],
          [N(sp.max_day_avg, 0) + ' €', T('journée la plus chère', 'dearest day') + ' (' + (sp.max_day ? new Date(sp.max_day + 'T12:00:00Z').toLocaleDateString(T('fr-FR', 'en-GB'), { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '–') + ')']].map(([v, l]) => `<div><b>${v}</b>${l}</div>`).join('')}</div></section>
      <section class="bl-blk" id="bl-spiral"></section>
      <section class="bl-blk"><div class="bl-t"><h2>${T('Nucléaire et renouvelables · facteurs de charge', 'Nuclear and renewables · load factors')}</h2><span class="bl-src">RTE éCO2mix · Energy-Charts · ${T('production ÷ (capacité × heures)', 'output ÷ (capacity × hours)')}</span></div>
        <div class="bl-c" style="height:340px"><canvas id="bl-lf"></canvas></div><p class="bl-foot" id="bl-lf-note" style="margin:6px 0 0"></p></section>
      <div class="bl-cols">
        <section class="bl-blk"><div class="bl-t"><h2>${T('Consommation', 'Consumption')}</h2><span class="bl-src">RTE éCO2mix · TWh ${T('par mois', 'per month')}</span></div><div class="bl-c" style="height:280px"><canvas id="bl-load"></canvas></div></section>
        <section class="bl-blk"><div class="bl-t"><h2>${T('Échanges par frontière', 'Exchanges by border')}</h2><span class="bl-src">Energy-Charts · ${T('solde physique, TWh', 'physical balance, TWh')}</span></div><div class="bl-c" style="height:280px"><canvas id="bl-bord"></canvas></div></section>
        <section class="bl-blk"><div class="bl-t"><h2>${T('Émissions de la production', 'Emissions from production')}</h2><span class="bl-src">RTE · ${T('émissions directes', 'direct emissions')}</span></div><div class="bl-c" style="height:280px"><canvas id="bl-co2"></canvas></div></section>
        <section class="bl-blk"><div class="bl-t"><h2>${T('Capacités installées', 'Installed capacity')}</h2><span class="bl-src">Energy-Charts · GW ${T('fin d’année', 'end of year')}</span></div><div id="bl-cap"></div></section>
      </div>
      <section class="bl-blk" id="bl-rm"></section>
      <section class="bl-blk"><div class="bl-t"><h2>${T('Jalons réglementaires de l’année', 'Regulatory milestones of the year')}</h2><a class="bl-src" href="#intel/regulation" data-route="intel/regulation">${T('Veille réglementaire ›', 'Regulatory watch ›')}</a></div><ul class="bl-reg" id="bl-reg"></ul></section>
      <p class="bl-foot">${T('Méthode : sommes des données quotidiennes de RTE (éCO2mix consolidé puis temps réel) et des prix day-ahead ENTSO-E. Vérifié sur 2025 contre le Bilan électrique de RTE : nucléaire ', 'Method: sums of RTE’s daily data (éCO2mix consolidated then real time) and ENTSO-E day-ahead prices. Checked on 2025 against RTE’s Bilan électrique: nuclear ')}${N(D.check_2025.nuclear[0], 1)} TWh (RTE ${N(D.check_2025.nuclear[1], 1)}), ${T('production', 'production')} ${N(D.check_2025.production[0], 1)} (${N(D.check_2025.production[1], 1)}), ${T('solde exportateur', 'net exports')} ${N(D.check_2025.net_export[0], 1)} (${N(D.check_2025.net_export[1], 1)}), spot ${N(D.check_2025.spot[0], 1)} € (${N(D.check_2025.spot[1], 0)}), ${T('heures négatives', 'negative hours')} ${N(D.check_2025.neg_h[0], 0)} (${N(D.check_2025.neg_h[1], 0)}). ${T('La consommation est brute (RTE publie aussi une consommation corrigée de la météo) ; toutes les bioénergies comptent comme bas carbone ; les heures au-dessus de 100 € sont comptées sur les pas publiés (heure, puis quart d’heure depuis octobre 2025), RTE en compte 1 807 en 2025 contre 1 829 ici. Les émissions sont le taux de CO₂ d’éCO2mix appliqué à la production : 10,0 Mt en 2025, RTE publie 10,9 Mt dans son bilan (périmètre plus large).', 'Consumption is raw (RTE also publishes a weather-corrected figure); all bioenergy counts as low-carbon; hours above 100 € are counted on the published steps (hour, then quarter-hour since October 2025), RTE counts 1,807 in 2025 against 1,829 here. Emissions are éCO2mix’s CO₂ rate applied to production: 10.0 Mt in 2025, RTE’s review gives 10.9 Mt (wider scope).')}</p>
      ${annualSec()}`;
    host.querySelectorAll('.bl-y').forEach(b => b.addEventListener('click', () => { year = b.dataset.y; render(); }));
    charts(A, B, live, vs);
    // the spiral of every hourly price since 2019, with the review's year as a filter (js/spiral.js)
    if (window.PKSpiral) PKSpiral.mount(document.getElementById('bl-spiral'), { year });
    rteCharts();
    residual();
    annualFill();
  }

  // the renewable support next to its chart (owner 6 Dec. 2026: one full-width chart of four bars looked huge next to
  // the rest): the last known year, the latest forecast, solar's share of it and the support per MWh consumed (CRE
  // total ÷ RTE gross consumption of the same year, data/history/rte_bilan_figures.json)
  function cspeMini() {
    const ys = Object.keys(CS.years).sort(), tot = y => { const r = CS.years[y]; const o = r.observed || r.forecast; return o ? o.total_power : null; };
    const known = ys.filter(y => CS.years[y].observed), k = known[known.length - 1], f = ys[ys.length - 1];
    const fo = CS.years[f].observed || CS.years[f].forecast;
    const ld = RF && RF.years && k && RF.years[k] && RF.years[k].loadGrossTWh;
    const cells = [];
    if (k) cells.push([N(tot(k) / 1000, 1) + T(' Md€', ' bn €'), T(`en ${k} (connu)`, `in ${k} (known)`)]);
    if (f && f !== k) cells.push([N(tot(f) / 1000, 1) + T(' Md€', ' bn €'), T(`prévu en ${f}`, `forecast for ${f}`)]);
    if (fo && fo.solar != null) cells.push([N(100 * fo.solar / fo.total_power, 0) + ' %', T(`pour le solaire en ${f}`, `for solar in ${f}`)]);
    if (ld) cells.push([N(tot(k) / ld, 1) + ' €/MWh', T(`par MWh consommé en ${k}`, `per MWh consumed in ${k}`)]);
    return `<div class="bl-mini">${cells.map(([v, l]) => `<div><b>${v}</b>${l}</div>`).join('')}</div>`;
  }

  // the annual balance since 2015, moved from the former France system page (beta only, owner 4 Dec. 2026): the same
  // table, filled by the same code (js/fr-system.js _frsAnnualTable, RTE daily history data/history/rte/fr_daily.json)
  const beta = () => document.documentElement.classList.contains('pk-beta');
  const ANN = { 'RTE history not available.': 'Historique RTE indisponible.', Year: 'Année', Consumption: 'Consommation', Production: 'Production', Nuclear: 'Nucléaire',
    Hydro: 'Hydraulique', Wind: 'Éolien', Solar: 'Solaire', Fossil: 'Fossiles', 'Net export': 'Solde exportateur', Renewable: 'Renouvelables', 'CO₂ g/kWh': 'CO₂ g/kWh', 'Peak GW': 'Pointe GW' };
  function annualSec() {
    if (!beta() || typeof _frsAnnualTable !== 'function') return '';
    return `<div class="hist-section hist-section-strong bl-annual" id="hs-bl-annual">
        <div class="hist-section-header open" onclick="toggleStrongSection('hs-bl-annual')"><div class="hist-section-title">${T('Bilan annuel depuis 2015', 'Annual balance since 2015')}<span class="pk-hs-meta">${T('TWh par an', 'TWh per year')}</span></div>
          <svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div>
        <div class="hist-section-body open" id="hs-body-bl-annual">
          <div class="table-wrap" style="margin-bottom:8px"><div class="table-header"><span class="table-title">${T('Bilan annuel', 'Annual balance')}</span><span class="source-badge">TWh · RTE éCO2mix</span></div>
            <div id="bl-annual"><div class="loading-row" style="padding:14px"><span class="spinner"></span></div></div></div>
          <p class="bl-foot" style="margin:6px 0 0">${T('Source : RTE éCO2mix, données nationales (historique consolidé puis temps réel, ODRÉ, licence ouverte Etalab). Énergie annuelle = somme des moyennes journalières × 24 h ; l’année en cours est partielle (nombre de jours entre parenthèses). Fossiles = gaz + charbon + fioul ; renouvelables = hydraulique + éolien + solaire + bioénergies, en part de la production ; CO₂ = intensité de la production française selon RTE (émissions directes), moyenne des jours ; pointe = consommation la plus haute de l’année.', 'Source: RTE éCO2mix national data (consolidated history then real time, ODRÉ, Etalab open licence). Annual energy = sum of daily averages × 24 h; the current year is partial (number of days in brackets). Fossil = gas + coal + oil; renewable = hydro + wind + solar + bioenergy, as a share of production; CO₂ = RTE’s intensity of French generation (direct emissions), mean of the days; peak = highest consumption of the year.')}</p>
        </div></div>`;
  }
  function annualFill() {
    if (!document.getElementById('bl-annual')) return;
    _frsAnnualTable('bl-annual', { t: s => T(ANN[s] || s, s), num: v => v == null ? '–' : N(v, 1), days: T('j', 'd'), pct: T('\u202f%', '%') });
  }

  function opts(extra) { return Object.assign({ responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: true, position: 'bottom', labels: { color: '#B8C9D9', boxWidth: 10, font: { size: 11 } } } },
    scales: { x: { ticks: { color: '#7A93AB', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,.04)' } }, y: { ticks: { color: '#7A93AB', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,.05)' } } } }, extra || {}); }
  // the charts of the previous drawing, destroyed before the page is written again (they would pile up otherwise)
  function clearCharts(host) { if (window.Chart && Chart.getChart) host.querySelectorAll('canvas').forEach(c => { const o = Chart.getChart(c); if (o) o.destroy(); }); }
  function mk(id, cfg, pkw) { const c = document.getElementById(id); if (!c || !window.Chart) return; const old = Chart.getChart(c); if (old) old.destroy(); if (pkw) c.dataset.pkw = pkw; new Chart(c, cfg); }

  // what only RTE publishes, over the years it has published (scripts/fetch_rte_bilan.py): consumption gross and corrected
  // for the weather (ODRÉ), emissions on three scopes, renewables stopped at negative prices, net value of exports
  function rteCharts() {
    const F = RF && RF.years; if (!F) return;
    const ys = Object.keys(F).sort(), yr = ys.filter(y => F[y].report);
    const ax = t => ({ ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: t, color: '#7A93AB' } });
    const bar = (lab, k, c, src) => ({ label: lab, data: yr.map(y => (src || F)[y] ? (src || F)[y][k] : null), backgroundColor: c, borderRadius: 3 });
    const ly = ys.filter(y => F[y].loadCorrTWh != null);
    mk('bl-rte-load', { type: 'line', data: { labels: ly, datasets: [
      { label: T('Consommation brute', 'Gross consumption'), data: ly.map(y => F[y].loadGrossTWh), borderColor: '#9FB4C7', backgroundColor: '#9FB4C7', borderWidth: 2, pointRadius: 2, tension: 0 },
      { label: T('Corrigée du climat', 'Weather-corrected'), data: ly.map(y => F[y].loadCorrTWh), borderColor: '#FBBF24', backgroundColor: '#FBBF24', borderWidth: 2, pointRadius: 2, tension: 0 }] },
      options: opts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: '#B8C9D9', boxWidth: 10 } }, title: { display: true, text: T('Consommation, TWh', 'Consumption, TWh'), color: '#B8C9D9' } }, scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: ax('TWh') } }) });
    mk('bl-rte-co2', { type: 'bar', data: { labels: yr, datasets: [bar(T('Production, cycle de vie', 'Production, life cycle'), 'lcaMt', '#D4BE96'), bar(T('Consommation française, directes', 'French consumption, direct'), 'consMt', '#E07B39'), bar(T("Évitées à l'étranger par les exportations", 'Avoided abroad by exports'), 'avoidedMt', '#14D3A9')] },
      options: opts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: '#B8C9D9', boxWidth: 10 } }, title: { display: true, text: T('Émissions, MtCO₂', 'Emissions, MtCO₂'), color: '#B8C9D9' } }, scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: ax('MtCO₂') } }) });
    const C = (RC && RC.years) || {}, cy = Object.keys(C).sort();
    mk('bl-rte-curt', { type: 'bar', data: { labels: cy, datasets: [
      { label: T('Éolien', 'Wind'), data: cy.map(y => C[y].wind), backgroundColor: '#14D3A9', stack: 'c', borderRadius: 3 },
      { label: T('Solaire', 'Solar'), data: cy.map(y => C[y].solar), backgroundColor: SOLAR, stack: 'c', borderRadius: 3 },
      { label: T('Total (sans détail)', 'Total (no split)'), data: cy.map(y => C[y].wind == null ? C[y].total : null), backgroundColor: '#9FB4C7', stack: 'c', borderRadius: 3 }] },
      options: opts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: '#B8C9D9', boxWidth: 10 } }, title: { display: true, text: T('Renouvelables arrêtés aux prix négatifs, TWh', 'Renewables stopped at negative prices, TWh'), color: '#B8C9D9' } }, scales: { x: { stacked: true, ticks: { color: '#7A93AB' }, grid: { display: false } }, y: Object.assign(ax('TWh'), { stacked: true }) } }) });
    mk('bl-rte-exp', { type: 'bar', data: { labels: yr, datasets: [bar(T('Valeur nette des exportations', 'Net value of exports'), 'exportBn', '#7FC8F8')] },
      options: opts({ plugins: { legend: { display: false }, title: { display: true, text: T('Valeur nette des exportations, Md€', 'Net value of exports, bn €'), color: '#B8C9D9' } }, scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: ax(T('Md€', 'bn €')) } }) });
    if (CS && CS.years) {
      const cys = Object.keys(CS.years).sort();
      const isFc = y => !(CS.years[y].observed);
      const part = (y, ks) => { const r = CS.years[y]; const o = r && (r.observed || r.forecast); return o ? ks.reduce((a, k2) => a + (o[k2] || 0), 0) / 1000 : null; };
      // the site's fuel colours (js/pk-chart-system.js): per-bar colours are not recoloured by the palette plugin
      const FU = (window.PK_PAL && PK_PAL.fuel) || { wind: '#14D3A9', windOff: '#0B8F7E', solar: '#FBBF24', biomass: '#4E8A2C' };
      const TECH = [[['onshore'], T('Éolien terrestre', 'Onshore wind'), FU.wind], [['offshore'], T('Éolien en mer', 'Offshore wind'), FU.windOff], [['solar'], T('Solaire', 'Solar'), FU.solar],
        [['bio', 'other'], T('Bioénergies et autres', 'Bioenergy and other'), FU.biomass]];
      mk('bl-cspe', { type: 'bar', data: { labels: cys.map(y => isFc(y) ? y + T(' (prévu)', ' (forecast)') : y), datasets: TECH.map(([ks, l, c]) => (
        { label: l, data: cys.map(y => part(y, ks)), backgroundColor: cys.map(y => isFc(y) ? c + '59' : c), borderColor: cys.map(y => isFc(y) ? c : 'transparent'), borderWidth: cys.map(y => isFc(y) ? 1 : 0), stack: 's', maxBarThickness: 46 })) },
        options: opts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: '#B8C9D9', boxWidth: 10 } }, title: { display: true, text: T('Soutien par filière, Md€ (plein : connu · pâle : prévu)', 'Support by source, bn € (solid: known · pale: forecast)'), color: '#B8C9D9' } },
          scales: { x: { stacked: true, ticks: { color: '#7A93AB' }, grid: { display: false } }, y: Object.assign(ax(T('Md€', 'bn €')), { stacked: true }) } }) });
    }
  }

  function charts(A, B, live, vs) {
    const prevLbl = live ? T('même période ', 'same period ') + (+year - 1) : String(+year - 1);
    // production by source, this year against the comparison
    mk('bl-src', { type: 'bar', data: { labels: SRC.map(s => L(s[1])), datasets: [
      { label: year, data: SRC.map(s => A.by_source[s[0]]), backgroundColor: SRC.map(s => s[2]), borderRadius: 3 },
      { label: prevLbl, data: SRC.map(s => B ? B.by_source[s[0]] : null), backgroundColor: SRC.map(s => s[2] + '55'), borderRadius: 3 },
      ...(live && D.current.forecast && year === String(D.current.year) ? [{ label: T(`${year}, fin d’année prévue`, `${year}, year-end forecast`), data: SRC.map(s => D.current.forecast.by_source[s[0]]), backgroundColor: 'rgba(251,191,36,.12)', borderColor: '#FBBF24', borderWidth: 1, borderRadius: 3 }] : [])] },
      options: opts({ indexAxis: 'y', scales: { x: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: 'TWh', color: '#7A93AB' } }, y: { ticks: { color: '#B8C9D9' }, grid: { display: false } } } }) });
    // monthly: only the current year and the one before carry months
    // the running year: the months left (the month in course included) drawn from the year-end forecast, faded with a
    // yellow edge after the known months (Tom 2 Nov. 2026)
    const FM = year === String(D.current.year) && D.current.forecast && D.current.forecast.months || null;
    const M0 = D.months[year], P = D.months[String(+year - 1)];
    const M = FM ? Object.assign({}, ...Object.keys(M0 || {}).filter(m => !FM[m]).map(m => ({ [m]: M0[m] })), FM) : M0;
    const mons = M ? Object.keys(M).sort() : [], PJ = m => !!(FM && FM[m]);
    const fade = (c, m) => PJ(m) ? c + '55' : c, edge = m => PJ(m) ? '#FBBF24' : 'transparent';
    const box = id => { const c = document.getElementById(id); if (c) c.closest('.bl-c').hidden = !mons.length; };
    ['bl-mon', 'bl-spot', 'bl-neg', 'bl-lf', 'bl-load'].forEach(box);
    if (mons.length) {
      const at = (src, m, k) => { const r = src && src[(+m.slice(0, 4) - (src === P ? 1 : 0)) + m.slice(4)]; return r ? r[k] : null; };
      const lab = mons.map(m => m);   // ISO months: the regulatory milestones find their place
      const tick = { color: '#7A93AB', font: { size: 11 }, callback: (v, i) => MON()[+lab[i].slice(5, 7) - 1] };
      mk('bl-mon', { type: 'bar', data: { labels: lab, datasets: SRC.filter(s => s[0] !== 'oil' && s[0] !== 'coal').map(s => ({ label: L(s[1]), data: mons.map(m => M[m][s[0]]), backgroundColor: mons.map(m => fade(s[2], m)), borderColor: mons.map(edge), borderWidth: mons.map(m => PJ(m) ? 1 : 0), stack: 'p' })) },
        options: opts({ scales: { x: { stacked: true, ticks: tick, grid: { display: false } }, y: { stacked: true, ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('TWh par mois', 'TWh per month'), color: '#7A93AB' } } } }) }, 'bilan-prod');
      mk('bl-spot', { type: 'line', data: { labels: lab, datasets: [
        { label: year, data: mons.map(m => M[m].spot), borderColor: '#14D3A9', borderWidth: 2.4, pointRadius: 2, tension: 0,
          segment: { borderColor: c => PJ(mons[c.p1DataIndex]) ? '#FBBF24' : undefined, borderDash: c => PJ(mons[c.p1DataIndex]) ? [5, 4] : undefined } },
        { label: String(+year - 1), data: mons.map(m => at(P, m, 'spot')), borderColor: '#7A93AB', borderDash: [4, 3], borderWidth: 1.6, pointRadius: 0, tension: 0 }] },
        options: opts({ scales: { x: { ticks: tick, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('spot moyen du mois, €/MWh', 'monthly average spot, €/MWh'), color: '#7A93AB' } } } }) }, 'bilan-spot');
      // negative-price hours month by month, against the year before
      mk('bl-neg', { type: 'bar', data: { labels: lab, datasets: [
        { label: year, data: mons.map(m => M[m].neg_h), backgroundColor: mons.map(m => fade('#7FC8F8', m)), borderColor: mons.map(edge), borderWidth: mons.map(m => PJ(m) ? 1 : 0), borderRadius: 2 },
        { label: String(+year - 1), data: mons.map(m => at(P, m, 'neg_h')), backgroundColor: 'rgba(127,200,248,.3)', borderRadius: 2 }] },
        options: opts({ scales: { x: { ticks: tick, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('heures à prix négatif', 'negative-price hours'), color: '#7A93AB' } } } }) }, 'bilan-neg');
      // side by side charts start at the same height: the spot chart carries the milestone labels on top, the negative hours follow it
      const alignNeg = () => { const a = Chart.getChart(document.getElementById('bl-spot')), n = Chart.getChart(document.getElementById('bl-neg'));
        if (!a || !n || !a.chartArea || !n.chartArea || Math.abs(a.chartArea.top - n.chartArea.top) < 1) return;
        const pad = n.options.layout && n.options.layout.padding, cur = pad && typeof pad === 'object' ? pad.top || 0 : +pad || 0;
        n.options.layout = Object.assign({}, n.options.layout, { padding: { top: Math.max(0, cur + a.chartArea.top - n.chartArea.top) } }); n.update('none'); };
      [400, 1500].forEach(t => setTimeout(alignNeg, t));
      // load factors: monthly output over installed capacity × hours; capacity at the end of the year, or of the year before when not yet known
      // capacity of a month: interpolated between the end of the year before and the end of the year (a fleet grows during the year);
      // the end of the year before alone while the year's figure is not published
      const capEnd = y => D.years[y] && (D.years[y].capacity || D.years[y].capacityEst), gwOf = (c, k) => !c ? null : k === 'wind' ? (c.wind_on || 0) + (c.wind_off || 0) : c[k];
      const capAt = (y, m, k) => { const c0 = gwOf(capEnd(String(+y - 1)), k), c1 = gwOf(capEnd(y), k), f = (+m.slice(5, 7) - 0.5) / 12; return c0 && c1 ? c0 + (c1 - c0) * f : c1 || c0 || null; };
      const hrs = m => { const y = +m.slice(0, 4), mo = +m.slice(5, 7), full = new Date(Date.UTC(y, mo, 0)).getUTCDate(); const to = D.to || ''; return 24 * (to.slice(0, 7) === m ? +to.slice(8, 10) : full); };
      const lf = (src, m, yy, k) => { const r = src && src[m], gw = capAt(yy, m, k); if (!r) return null; return gw && r[k] != null ? Math.round(r[k] * 1e6 / (gw * hrs(m))) / 10 : null; };   // TWh·10⁶ ÷ (GW·10³ × h) × 100, one decimal
      const pm = m => (+m.slice(0, 4) - 1) + m.slice(4);
      const LFS = [['nuclear', T('Nucléaire', 'Nuclear'), '#9B6BC4'], ['wind', T('Éolien', 'Wind'), '#14D3A9'], ['solar', T('Solaire', 'Solar'), SOLAR]];   // = PK_PAL.fuel
      mk('bl-lf', { type: 'line', data: { labels: lab, datasets: LFS.flatMap(([k, n, c]) => [
        { label: n + ' ' + year, data: mons.map(m => PJ(m) ? null : lf(M, m, year, k)), borderColor: c, borderWidth: 2.2, pointRadius: 2, tension: 0 },
        { label: n + ' ' + (+year - 1), data: mons.map(m => lf(P, pm(m), String(+year - 1), k)), borderColor: c, borderDash: [4, 3], borderWidth: 1.3, pointRadius: 0, tension: 0 }]) },
        options: opts({ scales: { x: { ticks: tick, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: '#7A93AB', callback: v => v + ' %' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('facteur de charge', 'load factor'), color: '#7A93AB' } } } }) }, 'bilan-load-factors');
      const ln = document.getElementById('bl-lf-note'), known = !!(D.years[year] && D.years[year].capacity), est = D.years[year] && D.years[year].capacityEst, p0 = capEnd(String(+year - 1));
      const dW = est && p0 ? (est.wind_on || 0) + (est.wind_off || 0) - (p0.wind_on || 0) - (p0.wind_off || 0) : null, dS = est && p0 ? est.solar - p0.solar : null;
      if (ln) ln.textContent = known || !est ? T(`Capacité installée (Energy-Charts) interpolée mois par mois entre deux fins d’année ; le mois en cours compte jusqu’au dernier jour publié.`, `Installed capacity (Energy-Charts) interpolated month by month between two year-ends; the current month counts up to the last day published.`)
        : T(`Capacité installée (Energy-Charts) interpolée mois par mois entre deux fins d’année ; fin ${year} pas encore publiée, estimée au rythme moyen des deux dernières années (éolien +${N(dW, 1)} GW, solaire +${N(dS, 1)} GW) ; le mois en cours compte jusqu’au dernier jour publié.`,
          `Installed capacity (Energy-Charts) interpolated month by month between two year-ends; end-${year} not published yet, estimated at the mean pace of the last two years (wind +${N(dW, 1)} GW, solar +${N(dS, 1)} GW); the current month counts up to the last day published.`);
      mk('bl-load', { type: 'bar', data: { labels: lab, datasets: [
        { label: year, data: mons.map(m => M[m].load), backgroundColor: mons.map(m => fade('#7FC8F8', m)), borderColor: mons.map(edge), borderWidth: mons.map(m => PJ(m) ? 1 : 0), borderRadius: 2 },
        { label: String(+year - 1), data: mons.map(m => at(P, m, 'load')), backgroundColor: 'rgba(127,200,248,.3)', borderRadius: 2 }] },
        options: opts({ scales: { x: { ticks: tick, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' } } } }) });
    }
    // borders: positive = net export to the neighbour
    const bd = A.borders, bp = live ? D.current.prev_borders_same_period : (D.years[String(+year - 1)] || {}).borders;
    const bc = document.getElementById('bl-bord'); if (bc) bc.closest('.bl-c').hidden = !bd;
    if (bd) { const ks = Object.keys(BORDER).filter(k => bd[k] != null);
      mk('bl-bord', { type: 'bar', data: { labels: ks.map(k => L(BORDER[k])), datasets: [{ label: year, data: ks.map(k => bd[k]), backgroundColor: '#14D3A9', borderRadius: 3 }, { label: prevLbl, data: ks.map(k => bp ? bp[k] : null), backgroundColor: 'rgba(20,211,169,.3)', borderRadius: 3 }] },
        options: opts({ indexAxis: 'y', scales: { x: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('TWh exportés (net)', 'TWh exported (net)'), color: '#7A93AB' } }, y: { ticks: { color: '#B8C9D9' }, grid: { display: false } } } }) }); }
    // emissions every year since 2015 (the current year to date, marked)
    const ys = Object.keys(D.years).sort();
    mk('bl-co2', { type: 'bar', data: { labels: ys.map(y => y === String(D.current.year) ? y + '*' : y), datasets: [
      { label: T('Mt CO₂', 'Mt CO₂'), data: ys.map(y => D.years[y].co2_mt), backgroundColor: ys.map(y => y === year ? '#F07B6B' : 'rgba(240,123,107,.45)'), borderRadius: 3 },
      ...(live && D.current.forecast && D.current.forecast.co2_mt != null ? [{ label: T(`${year}, fin d’année prévue`, `${year}, year-end forecast`), data: ys.map(y => y === String(D.current.year) ? D.current.forecast.co2_mt : null), backgroundColor: 'rgba(251,191,36,.12)', borderColor: '#FBBF24', borderWidth: 1, borderRadius: 3 }] : []),
      { type: 'line', label: 'g/kWh', data: ys.map(y => D.years[y].co2_g_kwh), borderColor: '#E6EDF3', borderWidth: 1.6, pointRadius: 2, yAxisID: 'y1', tension: 0 }] },
      options: opts({ scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: 'Mt', color: '#7A93AB' } },
        y1: { position: 'right', ticks: { color: '#B8C9D9' }, grid: { display: false }, title: { display: true, text: 'g/kWh', color: '#B8C9D9' } } } }) });
    // capacity: end of the year shown (or the latest known), change on the year before
    const capY = A.capacity ? year : Object.keys(D.years).filter(y => D.years[y].capacity).sort().pop(), C = capY && D.years[capY].capacity, C0 = capY && (D.years[String(+capY - 1)] || {}).capacity;
    const capEl = document.getElementById('bl-cap');
    if (capEl) capEl.innerHTML = C ? `<table class="bl-tab"><thead><tr><th>${T('Filière', 'Source')}</th><th>${T('fin', 'end')} ${capY}</th><th>${T('sur un an', 'on the year')}</th></tr></thead><tbody>` +
      [['nuclear', SRC[0][1]], ['solar', SRC[3][1]], ['wind_on', ['Éolien terrestre', 'Onshore wind']], ['wind_off', ['Éolien en mer', 'Offshore wind']], ['hydro', SRC[1][1]], ['gas', SRC[5][1]], ['bio', SRC[4][1]]]
        .map(([k, n]) => `<tr><td>${L(n)}</td><td>${N(C[k], 1)} GW</td><td class="${(C[k] - ((C0 || {})[k] || 0)) > 0.05 ? 'bl-up' : ''}">${C0 ? S(C[k] - C0[k], 1, ' GW') : '–'}</td></tr>`).join('') + '</tbody></table>' +
      (capY !== year ? `<p class="bl-note">${T('Capacités de fin ' + capY + ' : celles de ' + year + ' sont publiées en début d’année suivante.', 'End-' + capY + ' capacity: ' + year + '’s is published early next year.')}</p>` : '')
      : `<p class="bl-note">${T('Pas de données de capacité pour cette année.', 'No capacity data for this year.')}</p>`;
    // the year's milestones
    const reg = document.getElementById('bl-reg');
    if (reg && window.PKReg) PKReg.load().then(j => { const its = ((j && j.items) || []).filter(it => it.date.slice(0, 4) === year);
      reg.innerHTML = its.length ? its.map(it => `<li><span>${new Date(it.date + 'T12:00:00Z').toLocaleDateString(T('fr-FR', 'en-GB'), { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span><a href="#intel/regulation?m=${esc(it.id)}">${esc(L(it.title))}</a></li>`).join('') : `<li class="bl-note">${T('Aucun jalon recensé cette année.', 'No milestone listed this year.')}</li>`; });
  }
  // Production, supplier and residual mixes (EEX, keeper of the guarantee-of-origin registry) next to RTE's production
  // mix as PowerKlock computes it: where they differ and why
  function residual() {
    const el = document.getElementById('bl-rm'); if (!el || !RM) { if (el) el.hidden = true; return; }
    const ys = Object.keys(RM.years).sort(), y = RM.years[year] ? year : ys[ys.length - 1], E = RM.years[y], P = (D.years[y] || {}).mix_ex_ps, ex = E.eex || {};
    const rows = [['nuclear', ['Nucléaire', 'Nuclear']], ['hydro', ['Hydraulique (hors STEP)', 'Hydro (excl. pumped storage)']], ['wind', ['Éolien', 'Wind']], ['solar', ['Solaire', 'Solar']], ['bio', ['Biomasse', 'Biomass']],
      ['gas', ['Gaz', 'Gas']], ['coal', ['Charbon', 'Coal']], ['oil', ['Fioul', 'Oil']]];
    const ren = m => m ? ['hydro', 'wind', 'solar', 'bio'].reduce((a, k) => a + (m[k] || 0), 0) : null;
    const cell = (v, d = 2) => v == null ? '–' : N(v, d) + ' %';
    el.hidden = false;
    el.innerHTML = `<div class="bl-t"><h2>${T('Mix de production, de fourniture et mix résiduel', 'Production, supplier and residual mix')} ${y}</h2><a class="bl-src" href="${esc(E.file || RM.page)}" target="_blank" rel="noopener">EEX · ${T('registre des garanties d’origine', 'guarantee-of-origin registry')} ↗</a></div>
      ${y !== year ? `<p class="bl-note">${T(`EEX publie le mix d’une année en juin de l’année suivante : voici ${y}.`, `EEX publishes a year’s mix in June of the next year: here is ${y}.`)}</p>` : ''}
      <p class="bl-p">${ex.go_cancelled_twh != null ? T(`${N(ex.go_cancelled_twh, 1)} TWh de garanties d’origine annulées en France pour des offres vertes (${N(ex.go_issued_twh, 1)} TWh émises${ex.go_expired_twh != null ? ', ' + N(ex.go_expired_twh, 1) + ' TWh expirées' : ''}) : la part renouvelable passe de ${N(E.production.renewable, 1)} % dans la production à ${N(E.residual.renewable, 1)} % dans l’électricité vendue sans garantie (mix résiduel), et le nucléaire de ${N(E.production.nuclear, 1)} % à ${N(E.residual.nuclear, 1)} %.`,
        `${N(ex.go_cancelled_twh, 1)} TWh of guarantees of origin cancelled in France for green offers (${N(ex.go_issued_twh, 1)} TWh issued${ex.go_expired_twh != null ? ', ' + N(ex.go_expired_twh, 1) + ' TWh expired' : ''}): the renewable share goes from ${N(E.production.renewable, 1)} % in production to ${N(E.residual.renewable, 1)} % in electricity sold without a guarantee (residual mix), nuclear from ${N(E.production.nuclear, 1)} % to ${N(E.residual.nuclear, 1)} %.`)
        : T(`La part renouvelable passe de ${N(E.production.renewable, 1)} % dans la production à ${N(E.residual.renewable, 1)} % dans le mix résiduel.`, `The renewable share goes from ${N(E.production.renewable, 1)} % in production to ${N(E.residual.renewable, 1)} % in the residual mix.`)}</p>
      <div class="bl-rmgrid"><div style="overflow-x:auto;min-width:0"><table class="bl-tab"><thead><tr><th>${T('Filière', 'Source')}</th><th>${T('Production RTE<br>(PowerKlock)', 'RTE production<br>(PowerKlock)')}</th><th>${T('Production<br>EEX', 'EEX<br>production')}</th><th>${T('Écart', 'Gap')}</th><th>${T('Fourniture<br>EEX', 'EEX<br>supplier')}</th><th>${T('Résiduel<br>EEX', 'EEX<br>residual')}</th></tr></thead><tbody>` +
        rows.map(([k, n]) => { const a = P && P[k], b = E.production[k], g = a != null && b != null ? a - b : null;
          return `<tr><td>${L(n)}</td><td>${cell(a)}</td><td>${cell(b)}</td><td class="${g != null && Math.abs(g) > 0.3 ? 'bl-up' : ''}">${g == null ? '–' : S(g, 2, ' pt')}</td><td>${cell(E.supplier[k])}</td><td>${cell(E.residual[k])}</td></tr>`; }).join('') +
        `<tr class="bl-tot"><td>${T('Renouvelable', 'Renewable')}</td><td>${cell(ren(P), 1)}</td><td>${cell(E.production.renewable, 1)}</td><td></td><td>${cell(E.supplier.renewable, 1)}</td><td>${cell(E.residual.renewable, 1)}</td></tr>
         <tr><td>CO₂ (g/kWh)</td><td>${N((D.years[y] || {}).co2_g_kwh, 1)}</td><td>${N(E.production.co2_g_kwh, 1)}</td><td></td><td>${N(E.supplier.co2_g_kwh, 1)}</td><td>${N(E.residual.co2_g_kwh, 1)}</td></tr></tbody></table></div>
      <div class="bl-c" style="height:280px"><canvas id="bl-rmc"></canvas></div></div>
      <details class="bl-why"><summary>${T('D’où viennent les écarts entre RTE et EEX ?', 'Where do the gaps between RTE and EEX come from?')}</summary><ul>
        <li>${T('<b>Même source.</b> EEX calcule le mix de production avec les données de RTE, que PowerKlock utilise aussi.', '<b>Same source.</b> EEX computes the production mix from RTE’s data, which PowerKlock also uses.')}</li>
        <li>${T('<b>Le pompage-turbinage (STEP) est exclu par EEX</b> : c’est de l’énergie stockée, pas produite. Inclus, l’hydraulique gagnerait environ 1 point (6,7 TWh en 2025) ; hors STEP, les deux mix concordent à 0,2 point près par filière.', '<b>Pumped storage is excluded by EEX</b>: it is stored energy, not production. Included, hydro would gain about 1 point (6.7 TWh in 2025); without it the two mixes agree within 0.2 point per source.')}</li>
        <li>${T(`<b>Données définitives contre provisoires.</b> EEX part des données consolidées de RTE (${N(ex.production_twh, 1)} TWh en ${y}) ; PowerKlock somme les données quotidiennes, dont les derniers mois sont encore provisoires (${N((D.years[y] || {}).production_ex_ps, 1)} TWh hors STEP).`, `<b>Final against provisional data.</b> EEX starts from RTE’s consolidated data (${N(ex.production_twh, 1)} TWh in ${y}); PowerKlock sums the daily data, whose last months are still provisional (${N((D.years[y] || {}).production_ex_ps, 1)} TWh excluding pumped storage).`)}</li>
        <li>${T('<b>Fioul : seul écart notable restant</b> (0,15 % ici, 0,29 % chez EEX en 2025), sans doute un classement différent de quelques centrales (turbines à combustion, cogénérations au fioul). À vérifier.', '<b>Oil: the only notable gap left</b> (0.15 % here, 0.29 % at EEX in 2025), probably a different classification of a few plants (combustion turbines, oil-fired cogeneration). To be checked.')}</li>
        <li>${T('<b>Le CO₂ n’est pas calculé pareil.</b> Les volumes concordent, l’écart vient des facteurs d’émission : EEX applique des facteurs par filière (méthode européenne de l’AIB), éCO2mix des facteurs par centrale (dont la cogénération). Hypothèse à confirmer auprès d’EEX.', '<b>CO₂ is not computed the same way.</b> Volumes agree; the gap comes from the emission factors: EEX applies factors per source (the AIB’s European method), éCO2mix factors per plant (cogeneration included). A hypothesis to confirm with EEX.')}</li>
        <li>${T('<b>Mix de fourniture</b> = production corrigée des échanges physiques hors de la zone AIB et des garanties d’origine émises, expirées et annulées. <b>Mix résiduel</b> = mix de fourniture moins les garanties annulées en France pour les offres vertes, calculé du 1er avril au 31 mars suivant : c’est le mix que doivent afficher les fournisseurs pour l’électricité achetée sans garantie.', '<b>Supplier mix</b> = production corrected for physical exchanges outside the AIB area and for guarantees of origin issued, expired and cancelled. <b>Residual mix</b> = supplier mix minus guarantees cancelled in France for green offers, computed from 1 April to the next 31 March: the mix suppliers must show for electricity bought without a guarantee.')}</li></ul></details>`;
    const yy = ys.filter(k => RM.years[k].production.renewable != null);
    mk('bl-rmc', { type: 'line', data: { labels: yy, datasets: [
      { label: T('Renouvelable · production', 'Renewable · production'), data: yy.map(k => RM.years[k].production.renewable), borderColor: '#14D3A9', borderWidth: 2.2, pointRadius: 2, tension: 0 },
      { label: T('Renouvelable · mix résiduel', 'Renewable · residual mix'), data: yy.map(k => RM.years[k].residual.renewable), borderColor: '#14D3A9', borderDash: [4, 3], borderWidth: 1.6, pointRadius: 2, tension: 0 },
      { label: T('GO annulées en France (TWh)', 'GOs cancelled in France (TWh)'), type: 'bar', data: yy.map(k => (RM.years[k].eex || {}).go_cancelled_twh ?? null), backgroundColor: 'rgba(251,191,36,.35)', yAxisID: 'y1' }] },
      options: opts({ scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: '%', color: '#7A93AB' } },
        y1: { position: 'right', ticks: { color: '#FBBF24' }, grid: { display: false }, title: { display: true, text: 'TWh', color: '#FBBF24' } } } }) });
  }

  // ── the review of one country (not France): production by source, renewable and low-carbon shares, prices, against the
  // year before; the same figures for the ten countries side by side ──
  function renderZone(host, zk) {
    const Z = ZD.zones[zk], y0 = String(ZD.year), yrs = Object.keys(Z.years).sort().reverse();
    if (!zyear || !Z.years[zyear]) zyear = Z.years[y0] ? y0 : yrs[0];   // a zone whose series stops earlier opens on its last year
    const yr = zyear, live = yr === y0 && Z.to.slice(0, 4) === y0, A = Z.years[yr], B = live ? Z.prev_same_period : Z.years[String(+yr - 1)];
    const nm = L(ZNAME[zk] || [zk, zk]), sp = A.spot || {}, bsp = (B && B.spot) || {};
    const to = new Date(Z.to + 'T12:00:00Z').toLocaleDateString(T('fr-FR', 'en-GB'), { day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(/^1 /, T('1er ', '1 '));   // « 1er décembre » in French
    const vs = live ? T(`même période de ${+yr - 1}`, `same period of ${+yr - 1}`) : String(+yr - 1);
    // red rises, green falls, grey when the change is under 0.5 % of the earlier figure (rule C)
    const dir = p => p == null || !isFinite(p) || Math.abs(p) < 0.5 ? '' : p > 0 ? 'bl-up' : 'bl-dn';
    const chg = (a, b, d = 1, u = ' %') => { const p = pct(a, b); return p == null ? '' : `<span class="${dir(p)}">${S(p, d, u)}</span>`; };
    const pts = (a, b) => a == null || b == null ? '' : `<span class="${dir(rd(a, b))}">${S(a - b, 1, ' pt')}</span>`;
    // hours: no earlier year in the history (the first year), no change shown
    const hrs = k => B ? `<span class="${dir(rd(sp[k] || 0, bsp[k] || 0))}">${S((sp[k] || 0) - (bsp[k] || 0), 0, ' h')}</span> vs ${vs}` : '–';
    const kpi = (l, v, u, c) => `<div class="bl-k"><span class="bl-kl">${l}</span><span class="bl-kv">${v}<small>${u}</small></span><span class="bl-kc">${c}</span></div>`;
    const dS = k => A.by_source[k] - ((B && B.by_source[k]) || 0);
    const movers = ZF.map(([k, n]) => [n, dS(k)]).filter(x => isFinite(x[1])).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
    const pp = pct(A.production, B && B.production);
    const sent = B ? T(`${nm} : production ${pp >= 0 ? 'en hausse' : 'en baisse'} de ${N(Math.abs(pp), 1)} % (${N(A.production, 1)} TWh) ; `, `${nm}: production ${pp >= 0 ? 'up' : 'down'} ${N(Math.abs(pp), 1)} % (${N(A.production, 1)} TWh); `) +
      movers.map(([n, d]) => `${L(n).toLowerCase()} ${S(d, 1, ' TWh')}`).join(', ') + '. ' +
      T(`Renouvelable ${N(A.renew_share, 1)} % de la production. Spot moyen ${N(sp.avg, 1)} €/MWh (${S(pct(sp.avg, bsp.avg), 0, ' %')}), ${N(sp.neg_h, 0)} heures à prix négatif.`,
        `Renewables ${N(A.renew_share, 1)} % of production. Average spot ${N(sp.avg, 1)} €/MWh (${S(pct(sp.avg, bsp.avg), 0, ' %')}), ${N(sp.neg_h, 0)} negative-price hours.`) : '';
    const peers = Object.keys(ZD.zones).map(k => [k, ZD.zones[k].years[yr]]).filter(x => x[1]).sort((a, b) => (b[1].renew_share || 0) - (a[1].renew_share || 0));
    host.setAttribute('translate', 'no');
    clearCharts(host);
    host.innerHTML = `
      <div class="bl-head"><div><h1 class="bl-h1">${T('Bilan électrique', 'Power system review')} ${yr} · ${esc(nm)}${live ? T(', à date', ', to date') : ''}</h1>
        <p class="bl-sub">${live ? T(`Du 1er janvier au ${to}, comparé à la même période de ${+yr - 1}.`, `From 1 January to ${to}, against the same period of ${+yr - 1}.`) : B ? T(`L’année ${yr} comparée à ${+yr - 1}.`, `The year ${yr} against ${+yr - 1}.`) : T(`L’année ${yr}, la première de l’historique : pas d’année précédente à comparer.`, `The year ${yr}, the first in the history: no earlier year to compare with.`)}
          ${T('Production d’Energy-Charts, prix day-ahead d’ENTSO-E. Le bilan complet, avec les chiffres de RTE, existe pour la France : choisissez France en haut.', 'Production from Energy-Charts, day-ahead prices from ENTSO-E. The full review, with RTE’s figures, exists for France: choose France at the top.')}</p></div>
        <div class="bl-yrs">${yrs.map(y => `<button type="button" class="bl-y${y === yr ? ' on' : ''}" data-y="${y}">${y === y0 && Z.to.slice(0, 4) === y0 ? y + T(' à date', ' to date') : y}</button>`).join('')}</div></div>
      <div class="bl-kpis">
        ${kpi(T('Production', 'Production'), N(A.production, 1), 'TWh', B ? `${chg(A.production, B.production)} vs ${vs}` : '–')}
        ${kpi(T('Renouvelable', 'Renewable'), N(A.renew_share, 1), '%', `${pts(A.renew_share, B && B.renew_share)} · ${T('de la production', 'of production')}`)}
        ${kpi(T('Bas carbone', 'Low-carbon'), N(A.low_share, 1), '%', `${pts(A.low_share, B && B.low_share)} · ${T('avec le nucléaire', 'with nuclear')}`)}
        ${kpi(T('Spot moyen', 'Average spot'), N(sp.avg, 1), '€/MWh', `${chg(sp.avg, bsp.avg, 0)} · ${N(bsp.avg, 1)} € ${T('avant', 'before')}`)}
        ${kpi(T('Heures négatives', 'Negative hours'), N(sp.neg_h, 0), 'h', hrs('neg_h'))}
        ${kpi(T('Au-dessus de 100 €', 'Above 100 €'), N(sp.high_h, 0), 'h', hrs('high_h'))}
      </div>
      ${sent ? `<p class="bl-lead">${esc(sent)}</p>` : ''}
      <section class="bl-blk"><div class="bl-t"><h2>${T('Production par filière', 'Production by source')}</h2><span class="bl-src">Energy-Charts · TWh</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:340px"><canvas id="blz-src"></canvas></div><div class="bl-c" style="height:340px"><canvas id="blz-mon"></canvas></div></div></section>
      <section class="bl-blk"><div class="bl-t"><h2>${T('Prix', 'Prices')}</h2><span class="bl-src">ENTSO-E day-ahead · €/MWh</span></div>
        <div class="bl-cols"><div class="bl-c" style="height:300px"><canvas id="blz-spot"></canvas></div><div class="bl-c" style="height:300px"><canvas id="blz-neg"></canvas></div></div></section>
      <section class="bl-blk"><div class="bl-t"><h2>${T(`Les ${peers.length} pays en ${yr}`, `The ${peers.length} countries in ${yr}`)}</h2><span class="bl-src">${T('rangés par part renouvelable', 'ranked by renewable share')}</span></div>
        <div style="overflow-x:auto"><table class="bl-tab"><thead><tr><th>${T('Pays', 'Country')}</th><th>${T('Production', 'Production')} (TWh)</th><th>${T('Renouvelable', 'Renewable')}</th><th>${T('Bas carbone', 'Low-carbon')}</th><th>${T('Spot moyen', 'Average spot')} (€/MWh)</th><th>${T('Heures négatives', 'Negative hours')}</th></tr></thead><tbody>
        ${peers.map(([k, v]) => `<tr${k === zk ? ' class="bl-tot"' : ''}><td>${esc(L(ZNAME[k] || [k, k]))}</td><td>${N(v.production, 1)}</td><td>${N(v.renew_share, 1)} %</td><td>${N(v.low_share, 1)} %</td><td>${N(v.spot && v.spot.avg, 1)}</td><td>${N(v.spot && v.spot.neg_h, 0)}</td></tr>`).join('')}
        </tbody></table></div></section>
      <p class="bl-foot">${T('Méthode : production = moyenne journalière par filière d’Energy-Charts (Fraunhofer ISE, « public power », sans l’autoconsommation industrielle) × 24 h, sommée sur l’année ; jours complets seulement. Pour la France, cette source donne 534,5 TWh en 2025 contre 545,8 TWh chez RTE (périmètre plus large) : le bilan France reste celui de RTE. Prix : moyenne des moyennes journalières publiées (base) ; heures négatives et au-dessus de 100 € comptées sur les pas publiés. Renouvelable = hydraulique, biomasse, éolien, solaire ; bas carbone = renouvelable + nucléaire. L’hydraulique d’Energy-Charts comprend le turbinage des STEP, de l’énergie stockée et non produite : les parts renouvelables des pays qui en ont beaucoup (Autriche, Suisse) en sont un peu relevées.', 'Method: production = Energy-Charts’ daily mean by source (Fraunhofer ISE, “public power”, without industrial self-consumption) × 24 h, summed over the year; complete days only. For France this source gives 534.5 TWh in 2025 against 545.8 TWh at RTE (wider scope): the France review stays RTE’s. Prices: mean of the published daily averages (baseload); negative hours and hours above 100 € counted on the published steps. Renewable = hydro, biomass, wind, solar; low-carbon = renewable + nuclear. Energy-Charts’ hydro includes pumped-storage output, which is stored rather than produced energy: the renewable shares of countries with much of it (Austria, Switzerland) are slightly raised by it.')}</p>`;
    host.querySelectorAll('.bl-y').forEach(b => b.addEventListener('click', () => { zyear = b.dataset.y; render(); }));
    const ys = Object.keys(Z.years).sort(), M = MON();
    mk('blz-src', { type: 'bar', data: { labels: ys, datasets: ZF.map(([k, n, c]) => ({ label: L(n), data: ys.map(y => Z.years[y].by_source[k]), backgroundColor: c })) },
      options: opts({ scales: { x: { stacked: true, ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { stacked: true, ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('TWh par an', 'TWh per year'), color: '#7A93AB' } } } }) }, 'bilan-zone-src');
    const ms = Z.months[yr] || [];
    mk('blz-mon', { type: 'bar', data: { labels: M, datasets: ZF.map(([k, n, c]) => ({ label: L(n), data: ms.map(m => m ? m.by_source[k] : null), backgroundColor: c })) },
      options: opts({ scales: { x: { stacked: true, ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { stacked: true, ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T(`TWh par mois, ${yr}`, `TWh per month, ${yr}`), color: '#7A93AB' } } } }) }, 'bilan-zone-mon');
    const prev = Z.months[String(+yr - 1)] || [];
    mk('blz-spot', { type: 'line', data: { labels: M, datasets: [
      { label: String(yr), data: ms.map(m => m && m.spot.avg), borderColor: '#7FC8F8', borderWidth: 2.2, pointRadius: 2, tension: 0 },
      { label: String(+yr - 1), data: prev.map(m => m && m.spot.avg), borderColor: 'rgba(184,201,217,.6)', borderDash: [5, 4], borderWidth: 1.4, pointRadius: 0, tension: 0 }] },
      options: opts({ scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('€/MWh, moyenne du mois', '€/MWh, monthly mean'), color: '#7A93AB' } } } }) }, 'bilan-zone-spot');
    mk('blz-neg', { type: 'bar', data: { labels: M, datasets: [
      { label: String(yr), data: ms.map(m => m && m.spot.neg_h), backgroundColor: '#14D3A9' },
      { label: String(+yr - 1), data: prev.map(m => m && m.spot.neg_h), backgroundColor: 'rgba(184,201,217,.35)' }] },
      options: opts({ scales: { x: { ticks: { color: '#7A93AB' }, grid: { display: false } }, y: { ticks: { color: '#7A93AB' }, grid: { color: 'rgba(255,255,255,.05)' }, title: { display: true, text: T('heures à prix négatif', 'negative-price hours'), color: '#7A93AB' } } } }) }, 'bilan-zone-neg');
  }
  // the review follows the zone chosen at the top, while its page is open
  document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '') && document.getElementById('bilan-host') && document.getElementById('bilan-host').offsetParent) setTimeout(render, 60); });
  // a zone changed on another page: drawn again when the page is shown (its loader only runs the first time)
  if (window.PK && PK.onPage) PK.onPage('bilan', () => setTimeout(() => { if (drawn !== undefined && zoneKey() !== drawn) render(); }, 0));
  window.PKBilan = { render };
})();
