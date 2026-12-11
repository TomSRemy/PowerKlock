// ════════════════════════════════════════════════════════════════════
// BETA HOME — « Accueil », loaded by js/beta.js only when the beta is on (owner, 29 Nov. 2026).
// One screen for someone who arrives: the morning point and the day's prices, the origination benchmarks,
// one card per section (its key figure and one of the site's own charts, drawn by the dashboard widgets of
// js/widgets.js, so nothing here is a new chart), the newsletter, and the news. Every figure comes from the
// data files the pages already read, with its date and source. Every card, tile and figure opens its page.
// Zone: the zone chosen at the top of the site (France by default); figures that exist for France only say so.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v, d = 1) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const get = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const getText = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const UP = '#ED6965', DOWN = '#14D3A9';   // rising prices in red, falling in green (STYLEGUIDE)
  const chg = (x, unit = ' %') => (x == null || isNaN(x) || Math.abs(x) < 0.05) ? '' : (x > 0 ? `<span style="color:${UP}">▲ +${num(x)}${unit}</span>` : `<span style="color:${DOWN}">▼ −${num(Math.abs(x))}${unit}</span>`);
  const edge = x => (x == null || Math.abs(x) < 0.05) ? 'var(--kpi-flat)' : (x > 0 ? UP : DOWN);
  const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
  const parisDay = (off = 0) => { const d = new Date(Date.now() + off * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); };
  const MONTHS = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const monthName = ym => MONTHS[+ym.slice(5, 7) - 1];
  // section colours: never red or green, which say « price up » and « price down »
  const COL = { elec: '#FFD166', gas: '#F4A261', ren: '#4CC9F0', flex: '#B197FC', sys: '#8FB3E8', ana: '#A3B1C2' };
  const IC = {
    elec: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>', gas: '<path d="M12 3c3 4 6 6.5 6 10.5A6 6 0 0 1 6 13.5C6 10 8 8.5 9 6c1 2 2 3 3 3.5C12 7 12 5 12 3z"/>',
    ren: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>',
    flex: '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>',
    sys: '<path d="M12 2.5 8 21.5M12 2.5l4 19M5 9h14M6.5 15h11"/>', ana: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>' };
  const chip = k => `<span class="pkh-chip" style="background:${COL[k]}22"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${COL[k]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg></span>`;

  // the zone chosen at the top of the site → the bidding zone of the price files
  const BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' };
  const zoneSel = () => { const s = document.getElementById('pk-zone'); const v = s && s.value; return !v || v === 'all' ? 'FR' : v.toUpperCase(); };
  const FWD = { FR: 'FR', DE: 'DE', NL: 'NL', GB: 'UK', UK: 'UK' };

  // ── the page ──
  const pg = document.createElement('div');
  pg.className = 'page'; pg.id = 'page-pkhome';
  pg.innerHTML = '<div class="pkh" id="pkh"><div class="pkh-load fuel-note">' + T('Chargement…', 'Loading…') + '</div></div>';
  main.appendChild(pg);

  const link = (route, inner, cls = '', extra = '') => `<a class="${cls}" href="#${route}" data-route="${route}"${extra}>${inner}</a>`;
  const tile = (route, label, val, unit, sub, col) => link(route, `<div class="kl">${label}</div><span class="kv">${val}</span><span class="ku">${unit}</span><div class="s">${sub}</div>`, 'pkh-st', ` style="border-left-color:${col}"`);
  const pair = (route, label, a, va, b, vb, more) => link(route, `<div class="kl">${label}</div><div class="p"><span><i>${a}</i><b>${va}</b></span><span><i>${b}</i><b>${vb}</b></span></div><span class="lk">${more} ›</span>`, 'pkh-oc');
  // MOCKUP (owner, decision D9, 10 Dec. 2026, not live): the sources of the mini-charts. A, the default: one line at the
  // foot of the page names them all. B, behind ?srcmock=b: one short source line under each chart, the foot keeps its links.
  const SRCB = /[?&]srcmock=b\b/.test(location.search);
  const SRC = { elec: 'ENTSO-E', gas: T('données de marché', 'market data'), ren: 'RTE · ENTSO-E', flex: T('ENTSO-E, calcul PowerKlock', 'ENTSO-E, PowerKlock calculation'),
    sys: 'RTE éCO2mix', ana: T('PowerKlock d’après EEX, ENTSO-E, RTE', 'PowerKlock from EEX, ENTSO-E, RTE') };
  const card = (k, route, name, desc, val, unit, lab, wid, params, cap, extraCls = '') =>
    `<a class="pkh-rub ${extraCls}" style="--c:${COL[k]}" href="#${route}" data-route="${route}"><div class="rh">${chip(k)}<div><div class="rn">${name}</div><div class="rd">${desc}</div></div><span class="ro">${T('Ouvrir', 'Open')} →</span></div>` +
    (val != null ? `<div class="rv"><span class="kv">${val}</span><span class="ku">${unit}</span></div>` : '') + `<div class="rl">${lab}</div>` +
    `<div class="rc-w"><canvas id="pkh-c-${k}" data-wid="${wid}" data-p='${JSON.stringify(params || {})}'></canvas></div>` +
    (SRCB ? `<div class="rc">${cap.replace(/ · (ENTSO-E|RTE)$/, '')}<br><span class="pkh-src">${T('Source', 'Source')} : <span translate="no">${SRC[k] || ''}</span></span></div></a>` : `<div class="rc">${cap}</div></a>`);

  // the page PowerKlock opens on, chosen here without an account (also in Settings › Display), kept in this browser
  const lsG = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const startSeg = () => { const v = lsG('pk-start') || 'home';
    return `<div class="pkh-start" role="group" aria-label="${T('Page d’ouverture', 'Start page')}"><span>${T('Ouvrir le site sur', 'Open the site on')}</span>` +
      [['home', T('Accueil', 'Home')], ['today', T('Aujourd’hui', 'Today')], ['dashboards', T('Mes tableaux', 'My dashboards')]].map(([k, l]) =>
        `<button type="button" data-pkh-start="${k}" aria-pressed="${k === v}" class="${k === v ? 'on' : ''}">${l}</button>`).join('') + '</div>'; };
  // favourite zones (decision D11, js/scope.js PKFav): their spot first, marked ★; a reader with none is asked once, discreetly
  const favs = () => (window.PKFav ? PKFav.list() : []);
  let favOpen = false;
  const askN = () => { let n = +(lsG('pk-fav-prompt-n') || 0);
    try { if (!sessionStorage.getItem('pk-fav-seen')) { sessionStorage.setItem('pk-fav-seen', '1'); localStorage.setItem('pk-fav-prompt-n', String(++n)); } } catch (_) {}
    return n; };
  const favBar = () => {
    const f = favs();
    if (!window.PKFav) return '';
    if (!f.length && !favOpen && (lsG('pk-fav-prompt') === 'off' || askN() > 3)) return '';   // dismissed, or seen on three visits already
    if (!f.length) return `<div class="pkh-fav pkh-fav-ask" data-pkh-fav><div class="pkh-fav-q"><b>${T('Vos zones', 'Your zones')}</b> ${T('Choisissez 1 à 3 zones : leurs prix passent en premier ici, sur Aujourd’hui, dans les filtres de zone et les alertes.', 'Choose 1 to 3 zones: their prices come first here, on Today, in the zone filters and the alerts.')}</div>`
      + `<div class="pkh-fav-p"></div><button type="button" class="pkh-fav-x" data-pkh-fav-x>${T('Plus tard', 'Later')}</button></div>`;
    return `<div class="pkh-fav" data-pkh-fav><button type="button" class="pkh-fav-ed" data-pkh-fav-ed aria-expanded="${favOpen}"><span class="pk-fav-star" aria-hidden="true">★</span>${T('Mes zones', 'My zones')} · ${T('modifier', 'change')}</button>${favOpen ? '<div class="pkh-fav-p"></div>' : ''}</div>`;
  };
  const favWire = () => { const p = document.querySelector('#pkh .pkh-fav-p'); if (p && window.PKFav) PKFav.picker(p, favs(), l => { favOpen = true; PKFav.set(l); }); };
  let built = false, building = false, again = false;
  async function build() {
    if (building) { again = true; return; } building = true;
    const today = parisDay(0), tomorrow = parisDay(1), yesterday = parisDay(-1), ym = today.slice(0, 7), Y = today.slice(0, 4);
    const [dT, dTm, dY, mon, nl, fm, com, ppa, m0, bess, goCsv, goA, load, hist, negP, ci] = await Promise.all([
      get('data/history/daily/' + today + '.json'), get('data/history/daily/' + tomorrow + '.json'), get('data/history/daily/' + yesterday + '.json'),
      get('data/history/monthly/' + ym + '.json'), get('data/newsletter.json'), get('data/fr_market.json'), get('data/commodities.json'),
      get('data/history/ppa_benchmark.json'), get('data/m0.json'), get('data/history/bess_da.json'), getText('data/go_prices.csv'),
      get('data/go_auctions.json'), get('data/load.json'), get('data/newsletter_history.json'), get('data/history/neg_profile.json'), get('data/carbon_insights.json')]);
    const zc = zoneSel(), bz = BZ[zc] || zc;
    const zDay = (d, z = bz) => d && d.zones && (d.zones[z] || null);
    const ztm = zDay(dTm);
    const zOpt = document.querySelector('#pk-zone option:checked');
    const zName = zc === 'FR' ? 'France' : ((zOpt && zOpt.textContent.trim()) || (() => { try { return new Intl.DisplayNames([EN ? 'en' : 'fr'], { type: 'region' }).of(zc); } catch (_) { return zc; } })());
    const isFR = bz === 'FR';
    const frOnly = isFR ? '' : ' · <span class="pkh-fr">' + T('France', 'France') + '</span>';
    const pct = (a, b) => (a != null && b) ? (a - b) / b * 100 : null;
    // the favourites' spot first (★), then the zone chosen at the top when it is not one of them
    const FV = favs(), spotTile = (code, name, fav) => { const a = zDay(dT, code), b = zDay(dY, code); return a ? tile('markets/spot', (fav ? '<span class="pk-fav-star" aria-hidden="true">★</span>' : '') + T('Spot ', 'Spot ') + esc(name), num(a.avg), '€/MWh', chg(pct(a.avg, b && b.avg)) + ' ' + T('vs veille', 'vs day before'), edge(pct(a.avg, b && b.avg))) : ''; };
    const spots = FV.length ? FV.map(c => spotTile(c, c === 'FR' ? 'France' : PKFav.name(c), true)).join('') + (FV.includes(bz) ? '' : spotTile(bz, zName, false)) : spotTile(bz, zName, false);

    // ── the morning point ──
    const brief = (nl && (EN ? nl.brief_en : nl.brief) || '').split(/(?<=\.)\s+/);
    // a sentence with a weekly change over 100 % reads as an error on the front page: it stays in the full point
    const safe = brief.filter(s => !/\+\s?\d{3,}\s?%/.test(s));
    const title = safe[0] || '', lead = safe.slice(1, 3).join(' '), ctx = safe.slice(3, 6).join(' ');
    const dayLabel = new Date(today + 'T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

    // ── forwards of the zone (EEX), France when the zone has none ──
    const fc = {}; ((fm && fm.forwardCurve) || []).forEach(c => { fc[c.tenor] = c; });
    const fwdOK = !!FWD[zc] && FWD[zc] === 'FR';   // the front page file carries France; other countries: their page
    const fw = (lab, k) => { const c = fc[k]; return c ? tile('markets/forwards', lab + (fwdOK ? '' : ' · ' + T('France', 'France')), num(c.value, 2), '€/MWh', chg(c.varD1Pct) + ' · ' + dm(c.date), edge(c.varD1Pct)) : ''; };
    const m1 = fc['M+1'], mlab = m1 && m1.contract ? m1.contract.replace(/^FR\s+/, '').replace(/\s+base$/, '') : 'M+1';
    const cal = k => { const c = fc[k]; return c && c.contract ? c.contract.replace(/^FR\s+/, '').replace(/\s+base$/, '').replace('Cal', 'Cal ') : k; };

    // ── origination ──
    let ppaD = null; if (ppa && ppa.days) { const ks = Object.keys(ppa.days).sort(); ppaD = { d: ks[ks.length - 1], v: ppa.days[ks[ks.length - 1]] }; }
    const m0m = m0 && m0.months ? (m0.months.filter(x => x.complete).slice(-1)[0] || m0.months.slice(-1)[0]) : null;
    const goRows = goCsv.trim().split('\n').map(l => l.split(',')); const goH = goRows.shift() || [];
    const gi = n => goH.indexOf(n); // the latest quote is the latest mail (its week), never parsed_date, which back-filled weeks share
    const lastD = goRows.reduce((m, x) => (x[gi('mail_date')] > m ? x[gi('mail_date')] : m), '');
    const goMid = yr => { const r = goRows.find(x => x[gi('mail_date')] === lastD && x[gi('product')] === 'GO AIB Renewable' && x[gi('year')] === yr); return r ? (+r[gi('bid')] + +r[gi('ask')]) / 2 : null; };
    const auc = goA && goA.auctions ? goA.auctions[goA.auctions.length - 1] : null;
    const aucP = t => { const x = auc && auc.by_technology.find(b => b.technology === t); return x ? x.price_eur_mwh : null; };
    const b2 = bess && bess.summary_ltm && bess.summary_ltm['2h'], b4 = bess && bess.summary_ltm && bess.summary_ltm['4h'];
    const yNext = String(+Y + 1), yNext2 = String(+Y + 2);
    // carbon footprint (owner, note 29): the reader's own last result from Outils › Empreinte carbone (this browser),
    // else tomorrow's French grid from data/carbon_insights.json (same convention as the two carbon pages)
    let cfL = null; try { cfL = JSON.parse(lsG('pk-cf-last') || 'null'); } catch (_) { cfL = null; }
    const ciConv = lsG('pk-co2-conv') === 'lca' ? 'lca' : 'rte', ciT = ci && ci.conv && ci.conv[ciConv] && ci.conv[ciConv].tomorrow;
    const hh = h => String(h).padStart(2, '0') + 'h';
    const ciGreen = ciT && ciT.green && ciT.green.length ? hh(ciT.green[0]) + '–' + hh(ciT.green[ciT.green.length - 1] + 1) : null;
    const cfTile = cfL && cfL.emL != null && cfL.mwh ? pair('tools/carbon', T('Empreinte carbone · votre site', 'Carbon footprint · your site'), T('t CO₂/an', 't CO₂/yr'), num(cfL.ciH * cfL.mwh / 1000, 1), 'g/kWh · ' + (cfL.conv === 'lca' ? T('GIEC', 'IPCC') : 'RTE'), num(cfL.ciH, 1), T('Calculer la vôtre', 'Work out yours'))
      : ciT ? pair('tools/carbon', T('Empreinte carbone · réseau ', 'Carbon footprint · grid ') + dm(ciT.day), T('g/kWh estimés · ', 'g/kWh est. · ') + (ciConv === 'lca' ? T('GIEC', 'IPCC') : 'RTE'), num(ciT.mean, 1), T('heures vertes', 'green hours'), ciGreen, T('Calculer la vôtre', 'Work out yours')) : '';

    // ── sections ──
    const monDays = (mon && mon.zones && mon.zones[bz] || []).filter(x => x.d <= today);
    const monAvg = monDays.length ? monDays.reduce((s, x) => s + x.avg, 0) / monDays.length : null;
    const monNeg = monDays.reduce((s, x) => s + (x.negH || 0), 0);
    const ser = k => com && com.series && com.series[k] && com.series[k].points ? com.series[k].points.slice(-1)[0] : null;
    const ttf = ser('ttf'), eua = ser('eua'), peg = ser('peg'), agsi = ser('agsi');
    const negY = negP && negP.zones && negP.zones[bz] && negP.zones[bz][Y] && negP.zones[bz][Y].mh ? negP.zones[bz][Y].mh.flat().reduce((s, v) => s + (+v || 0), 0) : null;
    const bm = bess && bess.months ? bess.months.slice(-1)[0] : null;
    const lf = load && load.countries && load.countries.FR, pkLoad = lf && lf.forecast ? Math.max(...lf.forecast.filter(x => x)) / 1000 : null;
    // France generation: the day's average since midnight by source (ENTSO-E, data/genmix.json), whose total is the
    // whole output. The market cockpit's mix (fr_market.json) is not summed: its « hydro » is run-of-river only, so its
    // total read 67.4 GW on 7 Dec. 2026 where RTE measured 70.7 GW; it stays as the fallback, nuclear only.
    const gm = fm && fm.generationMix, gx = await get('data/genmix.json'), gxF = gx && gx.countries && gx.countries.FR;
    const gxDay = gx && gx.updated ? new Date(gx.updated).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) : null;
    const genLine = gxF && gxF.total > 0 && gxF.nuclear > 0
      ? T('production ', 'generation ') + dm(gxDay) + T(' : ', ': ') + num(gxF.total / 1000) + ' GW, ' + T('dont nucléaire ', 'of which nuclear ') + num(gxF.nuclear / 1000) + ' · ENTSO-E'
      : gm && gm.nuclear ? T('nucléaire ', 'nuclear ') + dm(fm.generationMixDate) + T(' : ', ': ') + num(gm.nuclear) + ' GW' : '';

    // ── news ──
    const top = ((nl && nl.top) || []).slice().sort((a, b) => ((b.tags || []).includes('fr') ? 1 : 0) - ((a.tags || []).includes('fr') ? 1 : 0)).slice(0, 3);
    const ag = ((nl && nl.agenda) || []).slice(0, 2), cons = ((nl && nl.cons) || []).slice(0, 2);
    const eds = hist && hist.days ? Object.keys(hist.days).filter(d => d < today).sort().reverse().slice(0, 4) : [];   // today's is the hero
    const wd = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });

    const host = document.getElementById('pkh');
    host.innerHTML = `
<div class="pkh-hero"><div class="pkh-hg">
 <div><div class="pkh-top"><div class="kl">${esc(dayLabel)} · ${T('le point du matin', 'the morning point')}</div>${startSeg()}</div>
  <h1 class="pkh-h1">${esc(title)}</h1><p class="pkh-lead">${esc(lead)}</p>
  <div class="pkh-chips">
   ${spots}
   ${fw(mlab, 'M+1')}${fw(cal('Y+1'), 'Y+1')}${fw(cal('Y+2'), 'Y+2')}
  </div>
  ${favBar()}
  ${ctx ? link('today', `<div class="kl" style="color:var(--accent)">${T('Le contexte', 'The context')}</div><p>${esc(ctx)}</p>`, 'pkh-ctx') : ''}
  ${link('today', T('Lire le point du matin', 'Read the morning point') + ' ›', 'pkh-more')}
 </div>
 <div class="pkh-orig"><div class="pkh-oh"><b>${T('Repères d’origination', 'Origination benchmarks')}</b><span>${T('calculés ou relevés chaque jour · France', 'computed or read every day · France')}</span></div><div class="pkh-og">
  ${ppaD && ppaD.v.solar ? pair('tools/ppa', 'PPA ' + esc((ppaD.v.tenor || '').replace(/-/g, '–').replace(/–\d{4}–/, '–')) + ' · €/MWh', T('solaire', 'solar'), num(ppaD.v.solar.ppa, 2), T('éolien', 'wind'), num(ppaD.v.wind && ppaD.v.wind.ppa, 2), T('Pricer PPA', 'PPA pricer')) : ''}
  ${m0m ? pair('renewables/capture', T('Capture · ', 'Capture · ') + monthName(m0m.month), T('solaire', 'solar'), num(m0m.solarRatio * 100, 0) + ' %', T('éolien', 'wind'), num(m0m.windRatio * 100, 0) + ' %', T('Capture', 'Capture')) : ''}
  ${m0m ? pair('renewables/m0', 'M0 ' + monthName(m0m.month) + ' · €/MWh', T('solaire', 'solar'), num(m0m.solarM0), T('éolien', 'wind'), num(m0m.windM0), T('M0 & AO CRE', 'M0 & CRE tenders')) : ''}
  ${goMid(yNext) != null ? pair('markets/go', T('GO renouvelables · €/MWh', 'Renewable GOs · €/MWh'), 'Cal ' + yNext, num(goMid(yNext), 2), 'Cal ' + yNext2, num(goMid(yNext2), 2), T('GO prix Europe', 'GO EU prices')) : ''}
  ${auc ? pair('markets/go/auctions', T('Enchère GO France · ', 'French GO auction · ') + monthName(auc.auction_month), T('solaire', 'solar'), num(aucP('Solar'), 2), T('éolien', 'wind'), num(aucP('Wind'), 2), T('Enchères France', 'French auctions')) : ''}
  ${b2 ? pair('markets/bess', T('Batterie · k€/MW/an', 'Battery · k€/MW/yr'), '2 h', num(b2.pf), '4 h', num(b4 && b4.pf), T('Batteries', 'Batteries')) : ''}
  ${cfTile}
 </div></div>
</div></div>
<div class="pkh-bento">
 <div class="pkh-s8">${card('elec', 'markets/spot/overview', T('Électricité', 'Power'), T('Spot, prix négatifs, terme', 'Spot, negative prices, forwards'),
   num(monAvg), '€/MWh', T('spot ', 'spot ') + esc(zName) + ', ' + T('moyenne de ', 'average of ') + monthName(ym) + (ztm ? ' · ' + T('demain ', 'tomorrow ') + num(ztm.avg) + ' €/MWh' : '') + ' · ' + num(monNeg, 2).replace(/,00$|\.00$/, '') + ' h ' + T('à prix ≤ 0 ce mois', 'at prices ≤ 0 this month'),
   'da-intraday', { group: 'core' }, T('Prix day-ahead du jour, au quart d’heure · 7 zones · ENTSO-E', 'Today’s day-ahead prices by quarter-hour · 7 zones · ENTSO-E'), 'pkh-big')}</div>
 <div class="pkh-s4">${card('gas', 'markets/fuels', T('Gaz & CO₂', 'Gas & CO₂'), T('TTF, EUA, spreads', 'TTF, EUA, spreads'),
   ttf ? num(ttf[1]) : null, '€/MWh', T('gaz TTF day-ahead ', 'TTF gas day-ahead ') + dm(ttf && ttf[0]) + (eua ? ' · EUA ' + num(eua[1]) + ' €/t' : '') + (peg ? ' · PEG ' + num(peg[1]) : '') + (agsi ? ' · ' + T('stockage UE ', 'EU storage ') + num(agsi[1]) + ' %' : ''),
   'fuel-eua-ttf', { period: '3M' }, T('EUA & TTF · 3 derniers mois', 'EUA & TTF · last 3 months'), 'pkh-big')}</div>
 <div class="pkh-s4">${card('ren', 'renewables/capture', T('ENR & PPA', 'RES & PPA'), T('PPA, capture, M0, GO', 'PPA, capture, M0, GOs'),
   negY != null ? num(negY, 0) : null, 'h', T('à prix ≤ 0 € depuis janvier · ', 'at prices ≤ 0 € since January · ') + esc(zName),
   'ren-cr', { zone: isFR ? 'FR' : bz, window: '1Y', style: 'bar' }, T('Taux de capture éolien et solaire · 12 derniers mois', 'Wind and solar capture rates · last 12 months'))}</div>
 <div class="pkh-s4">${card('flex', 'markets/bess', T('Flexibilité', 'Flexibility'), T('Batteries, spreads, écarts', 'Batteries, spreads, imbalance'),
   bm && bm['2h'] ? num(bm['2h'].pf) : null, T('k€/MW/an', 'k€/MW/yr'), T('batterie 2 h, ', '2 h battery, ') + (bm ? monthName(bm.m) : '') + T(' en rythme annuel', ' at an annual rate') + frOnly,
   'bess-spreads', { zone: isFR ? 'FR' : bz, n: '30' }, T('Spreads batterie TB1 à TB4 · 30 derniers jours', 'Battery spreads TB1 to TB4 · last 30 days'))}</div>
 <div class="pkh-s4">${card('sys', 'system/overview', T('Système', 'Power system'), T('Production, consommation, échanges', 'Generation, demand, flows'),
   pkLoad ? num(pkLoad) : null, 'GW', T('pointe de consommation prévue aujourd’hui · RTE', 'peak demand forecast today · RTE') + (genLine ? '<br>' + genLine : '') + frOnly,
   'fr-sys-prod', { day: 'latest' }, T('Production par source et consommation, aujourd’hui · GW · RTE', 'Generation by source and demand, today · GW · RTE'), 'pkh-sys')}</div>
 <div class="pkh-s7">${card('ana', 'markets/drivers', T('Analyse', 'Analysis'), T('Ce qui fait le prix, bilan, comparateur', 'What drives the price, review, comparator'),
   null, '', T('Ce qui a fait bouger le spot et les échéances cette semaine, facteur par facteur', 'What moved the spot and the maturities this week, factor by factor'),
   'drivers-sankey', {}, T('Fondamentaux → échéances', 'Fundamentals → maturities'), 'pkh-ana')}</div>
 <div class="pkh-s5"><div class="pkh-box pkh-news">${link('intel/news', '<span translate="no">Around the <span style="color:var(--accent)">Klock</span></span>', 'pkh-atk-n')}
  <div class="rd" style="margin:2px 0 10px">${T('Actualités, textes officiels et agenda de l’énergie · France et Europe', 'Energy news, official texts and agenda · France and Europe')}</div>
  ${top.map(t => `<a class="pkh-hl" href="${esc(t.link)}" target="_blank" rel="noopener"><span class="hs">${esc(t.source)}</span>${esc(t.title)}</a>`).join('')}</div></div>
</div>
<!-- (owner, note 239) the news « Around the Klock » sits next to Analysis, the newsletter « 7 O’Klock » below -->
<div class="pkh-atk">
 <div class="pkh-rub pkh-nl" style="--c:var(--accent)"><div class="rn pkh-nl-n" translate="no">7 O’Klock</div>
  <div class="rd" style="font-size:13px;margin-top:4px">${T('Le point du matin par e-mail, du lundi au vendredi à 7 h. PowerBrunch, l’analyse de la semaine, le lundi.', 'The morning point by e-mail, Monday to Friday at 7. PowerBrunch, the week’s analysis, on Monday.')}</div>
  <div class="kl" style="margin-top:14px">${T('Les dernières éditions', 'The latest editions')}</div>
  ${eds.map(d => `<div class="pkh-ed"><b>${esc(wd(d))}</b><span>${T(esc(((hist.days[d].brief || '').split(/(?<=\.)\s/)[0] || '').slice(0, 130)), 'The morning point, written in French')}</span></div>`).join('')}
  <button type="button" class="pkh-sub" data-pkh-sub>${T('S’abonner', 'Subscribe')}</button></div>
 <div class="pkh-box"><div class="kl">${T('Prochaines échéances', 'Coming dates')}</div>
  ${ag.map(a => `<div class="pkh-dl"><b>${dm(a.date)}</b><span>${esc((a.title || [])[EN ? 1 : 0])}<i>${T('agenda', 'agenda')} · ${esc(((a.text || [])[EN ? 1 : 0] || '').slice(0, 110))}</i></span></div>`).join('')}
  ${cons.map(x => `<a class="pkh-dl" href="${esc(x.link)}" target="_blank" rel="noopener"><b>${dm(x.deadline)}</b><span>${esc(x.title.slice(0, 100))}${x.title.length > 100 ? '…' : ''}<i>${T('consultation', 'consultation')} · ${esc(T(x.source, String(x.source || '').replace(/\bMinistère\b/g, 'Ministry').replace(/Énergies et climat/g, 'Energy and climate')))}</i></span></a>`).join('')}
  ${link('dashboards', `<div class="kl" style="margin-top:14px">${T('Mes tableaux de bord', 'My dashboards')}</div><div class="rd" style="font-size:13.5px;margin-top:4px">${T('Composez votre écran avec n’importe quel graphique du site.', 'Build your own screen with any chart of the site.')} <span style="color:var(--accent);font-weight:600">${T('Ouvrir', 'Open')} ›</span></div>`, 'pkh-dash')}</div>
</div>
<div class="pkh-foot">${SRCB ? T('Les sources des repères et des tuiles : ENTSO-E, RTE (ODRÉ), CRE, AGSI, Commerg · chaque chiffre porte sa date', 'Sources of the benchmarks and tiles: ENTSO-E, RTE (ODRÉ), CRE, AGSI, Commerg · every figure carries its date') : T('Sources : ENTSO-E, RTE (ODRÉ), CRE, AGSI, Commerg · chaque chiffre porte sa date', 'Sources: ENTSO-E, RTE (ODRÉ), CRE, AGSI, Commerg · every figure carries its date')} · ${link('methodology', T('Méthodologie', 'Methodology'))} · ${link('status', T('État des données', 'Data status'))}</div>`;
    built = true; building = false;
    favWire();
    if (again) { again = false; built = false; build(); return; }
    drawWidgets();
  }

  // the site's own charts, by the dashboard widgets (js/widgets.js), compact: small legend, few ticks
  const CAP = () => (window.PKBeta && PKBeta.fsCaption && PKBeta.fsCaption()) || 11;   // axes and legends: the type scale's caption size
  async function drawWidgets() {
    if (!window.PKW) return;
    for (const cv of document.querySelectorAll('#pkh canvas[data-wid]')) {
      const wid = cv.dataset.wid; let p = {}; try { p = JSON.parse(cv.dataset.p || '{}'); } catch (_) {}
      // Analysis: the Sankey of « What drives the price » (js/drivers.js), as on the mockup the owner chose
      if (wid === 'drivers-sankey') { const box = cv.parentElement; box.classList.add('pkh-html', 'pkh-sk'); cv.remove();
        let ok = false; try { ok = window.PKDrivers && PKDrivers.mini ? await PKDrivers.mini(box) : false; } catch (e) { console.warn('home sankey', e); }
        if (!ok) box.closest('.pkh-rub').querySelector('.rc-w').remove(); continue; }
      const w = PKW.get(wid); if (!w) { cv.closest('.rc-w').remove(); continue; }
      try {
        if (w.kind === 'html') { const box = cv.parentElement; box.classList.add('pkh-html'); cv.remove(); await w.html(box, PKW.params(wid, p)); continue; }
        await PKW.draw(wid, cv.id, p);
        const ch = window.Chart && Chart.getChart(cv);
        if (ch) {
          const o = ch.options;
          if (o.plugins && o.plugins.legend) o.plugins.legend.labels = Object.assign({}, o.plugins.legend.labels, { font: { size: CAP() }, boxWidth: 10, boxHeight: 2, padding: 8 });
          Object.values(o.scales || {}).forEach(s => { s.ticks = Object.assign({}, s.ticks, { maxTicksLimit: 5, autoSkip: true, maxRotation: 0 }); if (s.title) s.title.display = false; });
          // a long legend would crush the chart: the caption under it names the series, the page shows them all
          if (o.plugins && o.plugins.legend && ch.data.datasets.length > 7) o.plugins.legend.display = false;
          // Power system (owner, note 239: « pas très lisible »): the main sources keep a legend, the axis says GW,
          // the small ones (oil, coal, pumping…) stay drawn and are named on the page
          if (wid === 'fr-sys-prod' && o.plugins && o.plugins.legend) {
            // the legend reads the names as shown (French or English): both are listed
            const MAIN = new Set(['Nuclear', 'Hydro', 'Wind', 'Wind onshore', 'Solar', 'Gas', 'Consumption',
              'Nucléaire', 'Hydraulique', 'Éolien', 'Éolien terrestre', 'Solaire', 'Gaz', 'Consommation']);
            const en = t => String(t == null ? '' : t).trim();
            o.plugins.legend.display = true;
            // set one by one: copying Chart.js option objects wholesale breaks its resolver on wide screens
            const lb = o.plugins.legend.labels;
            lb.font = { size: CAP() }; lb.boxWidth = 10; lb.boxHeight = 8; lb.padding = 7; lb.filter = it => MAIN.has(en(it && it.text));
            const y = o.scales && o.scales.y;
            if (y) { y.ticks.font = { size: CAP() }; y.ticks.callback = v => v + ' GW'; }
            if (o.scales && o.scales.x) o.scales.x.ticks.font = { size: CAP() };
          }
          ch.data.datasets.forEach(d => { if ((d.type || ch.config.type) === 'line') { d.pointRadius = 0; d.pointHoverRadius = 3; } });
          // dates on the x axis as dd/mm, so five of them fit in a card
          const xs = o.scales && o.scales.x, lab = ch.data.labels || [];
          if (xs && typeof lab[0] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(lab[0])) xs.ticks.callback = function (v) { const l = String(this.getLabelForValue(v)); return /^\d{4}-\d{2}-\d{2}/.test(l) ? l.slice(8, 10) + '/' + l.slice(5, 7) : l; };
          ch.update('none');
        }
      } catch (e) { console.warn('home widget', wid, e); }
    }
  }

  // a click anywhere on a card opens its page; links inside (news, consultations) keep their own target
  pg.addEventListener('click', e => {
    const st = e.target.closest('[data-pkh-start]');
    if (st) { const k = st.dataset.pkhStart; try { localStorage.setItem('pk-start', k); } catch (_) {}
      pg.querySelectorAll('[data-pkh-start]').forEach(b => { const on = b === st; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      // the label says it is saved for a moment, in place: nothing moves
      const lab = st.parentElement.querySelector('span'); lab.textContent = T('Enregistré sur ce navigateur ✓', 'Saved on this browser ✓'); lab.classList.add('pkh-start-ok');
      clearTimeout(startSeg.t); startSeg.t = setTimeout(() => { lab.textContent = T('Ouvrir le site sur', 'Open the site on'); lab.classList.remove('pkh-start-ok'); }, 2500); return; }
    if (e.target.closest('[data-pkh-fav-x]')) { try { localStorage.setItem('pk-fav-prompt', 'off'); } catch (_) {} favOpen = false; const b = pg.querySelector('[data-pkh-fav]'); if (b) b.remove(); return; }
    if (e.target.closest('[data-pkh-fav-ed]')) { favOpen = !favOpen; const b = pg.querySelector('[data-pkh-fav]'); if (b) { b.outerHTML = favBar(); favWire(); } return; }
    if (e.target.closest('[data-pkh-sub]')) { e.preventDefault(); if (window.PKSetup) PKSetup.settings('newsletter'); }
  });
  // drawn when the page is shown, again when the zone changes
  const show = () => { if (pg.classList.contains('active') && !built) build(); };
  new MutationObserver(show).observe(pg, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) { built = false; if (pg.classList.contains('active')) build(); } });
  window.addEventListener('load', show);
  document.addEventListener('pk-fav-change', () => { built = false; if (pg.classList.contains('active')) build(); });
  PKBeta.home = { rebuild: () => { built = false; build(); } };
})();
