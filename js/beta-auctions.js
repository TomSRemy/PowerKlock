// ════════════════════════════════════════════════════════════════════
// BETA · the auction calendar (owner, 6 Dec. 2026), loaded by window.pkAuctions() (js/beta.js) only when a page that
// shows it opens: data/auction_calendar.json is never part of the first load.
//  · ENR & PPA › Garanties d'origine, Enchères France: « Prochaine enchère » in the key figures (js/go.js) and the
//    year's calendar in a section of its own (EEX « Calendar <year> » table, scripts/go_auction_calendar.py)
//  · Gaz & CO₂ › Prix spot: the next 5 EU ETS auctions, the full list folded (EEX calendars, scripts/fetch_ets_auction_calendar.py)
//  · Électricité › Capacité: the next capacity auction when an official date is published (none on 6 Dec. 2026)
//  · ENR & PPA › M0 & appels d'offres: the CRE tenders open now (scripts/fetch_cre_open_tenders.py)
//  · Veille › Évolutions et événements: every coming auction date among the events, kind « Enchère » (js/regulatory.js)
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (window.PKAuctions) return;
  const EN = () => !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN() ? en : fr);
  const LOC = () => (EN() ? 'en-GB' : 'fr-FR');
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const today = () => (typeof pkTodayISO === 'function' ? pkTodayISO() : new Date().toISOString().slice(0, 10));
  const dd = (iso, o) => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString(LOC(), Object.assign({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }, o || {})) : '–';
  const dw = iso => dd(iso, { weekday: 'short' });
  const mo = ym => ym ? new Date(ym + '-15T12:00:00Z').toLocaleDateString(LOC(), { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '–';
  const hm = s => String(s || '').replace('-', '–');
  const mt = v => v == null ? '–' : (v / 1e6).toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Mt';
  const L = e => (EN() ? e.label_en : e.label_fr) || '';
  const where = e => L(e).split(' · ').slice(1).join(' · ');
  const EEX_ETS = 'https://www.eex.com/en/trading-resources/trading-information/calendar';
  const EEX_GO = 'https://www.eex.com/en/markets/energy-certificates/french-auctions-power';
  const CRE_AO = 'https://www.cre.fr/documents/appels-doffres.html';
  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>';
  const wrap = h => '<div style="overflow-x:auto;max-width:100%">' + h + '</div>';

  let D = null;
  const list = type => ((D && D.auctions) || []).filter(e => e.type === type).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const ets = () => list('ets1').concat(list('ets2')).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const nextGo = () => list('go_fr').find(e => e.date >= today()) || null;
  const nextEts = n => ets().filter(e => e.date >= today()).slice(0, n);

  // ── GO page: the key figure (js/go.js reads nextGo) and the year's calendar ──
  function goPage() {
    try { if (typeof drawGoAuctionExtra === 'function') drawGoAuctionExtra(); } catch (_) { /* the GO results not loaded yet: go.js draws later */ }
    // the coming auctions and the two before them (the full year is in the source)
    const t = today(), from = new Date(Date.parse(t + 'T12:00:00Z') - 70 * 864e5).toISOString().slice(0, 10);
    const at = $('hs-go-fr'), rows = list('go_fr').filter(e => e.date >= from);
    if (!at || !rows.length || $('hs-go-cal')) return;
    const nx = nextGo(), years = [...new Set(rows.map(e => e.date.slice(0, 4)))].join(' – ');
    const tr = e => '<tr' + (nx && e === nx ? ' style="font-weight:700;color:var(--text)"' : e.date < t ? ' style="color:var(--text3)"' : '') + '>' +
      '<td class="l">' + esc(mo(e.auction_month)) + '</td><td class="l">' + esc(mo(e.production_month)) + '</td>' +
      '<td>' + esc(dd(e.open)) + ' ' + esc(e.open_time || '') + '</td><td>' + esc(dd(e.date)) + ' ' + esc(e.time || '') + '</td><td>' + esc(dd(e.matching)) + ' ' + esc(e.matching_time || '') + '</td></tr>';
    const body = '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title">' +
      T('Calendrier des enchères GO de l’État', 'French State GO auction calendar') + '</div><div class="fuel-card-sub">' +
      (nx ? T('Prochaine enchère : carnet d’ordres ouvert du ', 'Next auction: order book open from ') + esc(dd(nx.open)) + T(' au ', ' to ') + esc(dd(nx.date)) + ' ' + esc(nx.time) + T(', production de ', ', production of ') + esc(mo(nx.production_month)) : T('Aucune enchère à venir publiée', 'No coming auction published')) +
      '</div></div><span class="source-badge">EEX</span></div>' +
      wrap('<table class="fuel-table"><thead><tr><th style="text-align:left">' + T('Mois d’enchère', 'Auction month') + '</th><th style="text-align:left">' + T('Production', 'Production') + '</th><th>' +
        T('Ouverture du carnet', 'Order book opens') + '</th><th>' + T('Clôture du carnet', 'Order book closes') + '</th><th>' + T('Appariement', 'Matching') + '</th></tr></thead><tbody>' + rows.map(tr).join('') + '</tbody></table>') +
      '<div class="fuel-note" style="margin-bottom:0">' + T('Source : EEX, enchères françaises de garanties d’origine, calendrier ', 'Source: EEX, French auctions for guarantees of origin, calendar ') + esc(years) + T(' · heures de Paris.', ' · Paris time.') + '</div></div>' +
      '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b"><p>' +
      T('Lu chaque lundi sur la page EEX des enchères françaises de GO (tableau « Calendar &lt;année&gt; ») ; quand la page ne montre plus que l’année suivante, l’année en cours vient de l’information client EEX « Calendar &lt;année&gt; for French Auctions for Guarantees of Origin » (PDF de la même page). La date retenue est la clôture du carnet d’ordres (10 h), dernier moment pour enchérir. EEX écrit l’appariement « 12:00 AM » : lu à la lettre, minuit, avant la clôture de 10 h le même jour ; il est donc lu midi. Les résultats sont publiés au plus tard deux jours après.',
        'Read every Monday from the EEX page of the French GO auctions (« Calendar &lt;year&gt; » table); when the page shows only next year, the current year comes from the EEX customer information « Calendar &lt;year&gt; for French Auctions for Guarantees of Origin » (PDF on the same page). The date kept is the closure of the order book (10:00), the last moment to bid. EEX writes the matching « 12:00 AM »: read literally, midnight, before the 10:00 closure of the same day; it is therefore read as noon. Results come out at the latest two days later.') +
      ' <a href="' + EEX_GO + '" target="_blank" rel="noopener">EEX ↗</a></p></div></details>';
    at.insertAdjacentHTML('afterend', '<div class="hist-section hist-section-strong" id="hs-go-cal"><div class="hist-section-header open" onclick="toggleStrongSection(\'hs-go-cal\')"><div class="hist-section-title">' + ico +
      T('Calendrier des enchères', 'Auction calendar') + '<span class="pk-hs-meta">' + (nx ? T('prochaine : ', 'next: ') + esc(dd(nx.date)) : '') + ' · EEX</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-go-cal">' + body + '</div></div>');
  }

  // ── Gaz & CO₂ › Prix spot: the next 5 ETS auctions, the full list folded ──
  function etsRows(a) {
    return a.map(e => '<tr><td class="l">' + esc(dw(e.date)) + '</td><td>' + esc(hm(e.time)) + '</td><td class="l">' + esc(e.type === 'ets2' ? 'ETS2' : 'ETS1') + '</td><td class="l">' + esc(where(e)) + '</td><td>' + esc(mt(e.volume)) + '</td></tr>').join('');
  }
  const etsHead = () => '<thead><tr><th style="text-align:left">' + T('Jour', 'Day') + '</th><th>' + T('Enchère (Paris)', 'Bidding (Paris)') + '</th><th style="text-align:left">' + T('Système', 'Scheme') + '</th><th style="text-align:left">' + T('Plateforme', 'Platform') + '</th><th>' + T('Volume', 'Volume') + '</th></tr></thead>';
  function fuelsPage() {
    const body = $('hs-body-eua-0');
    if (!body || $('au-ets') || !ets().length) return;
    const all = ets().filter(e => e.date >= today()), n2 = all.filter(e => e.type === 'ets2'), first2 = n2.length ? n2[0].date : null;
    body.insertAdjacentHTML('beforeend', '<div class="chart-container fuel-card" id="au-ets" style="margin-top:14px"><div class="fuel-card-head"><div><div class="table-title">' +
      T('Prochaines enchères de quotas · EU ETS', 'Next allowance auctions · EU ETS') + '</div><div class="fuel-card-sub">' +
      T('Enchères primaires EEX, les 5 prochaines', 'EEX primary auctions, the next 5') + (first2 ? T(' · ETS2 (bâtiment, transport) à partir du ', ' · ETS2 (buildings, transport) from ') + esc(dd(first2)) : '') + '</div></div><span class="source-badge">EEX</span></div>' +
      wrap('<table class="fuel-table">' + etsHead() + '<tbody>' + etsRows(all.slice(0, 5)) + '</tbody></table>') +
      '<details class="pk-meth" id="au-ets-all"><summary>' + T('Toutes les enchères à venir', 'Every coming auction') + ' (' + all.length + ')</summary><div class="pk-meth-b" id="au-ets-all-b"></div></details>' +
      '<div class="fuel-note" style="margin-bottom:0">' + T('Source : calendriers des enchères EEX (ETS1 et ETS2), lus chaque mois · ', 'Source: EEX auction calendars (ETS1 and ETS2), read every month · ') +
      '<a href="' + EEX_ETS + '" target="_blank" rel="noopener">' + T('calendrier complet EEX ↗', 'full EEX calendar ↗') + '</a></div></div>');
    const d = $('au-ets-all');
    d.addEventListener('toggle', () => { const b = $('au-ets-all-b'); if (d.open && !b.innerHTML) b.innerHTML = wrap('<table class="fuel-table">' + etsHead() + '<tbody>' + etsRows(all) + '</tbody></table>'); });
  }

  // ── Électricité › Capacité: the next auction, if an official date is published ──
  function capacityPage() {
    const host = $('hs-body-capgc-prices');
    if (!host || $('au-capa')) return;
    const nx = list('capacity_fr').find(e => e.date >= today());
    host.insertAdjacentHTML('beforeend', '<div class="chart-container fuel-card" id="au-capa" style="margin-top:10px"><div class="fuel-card-head"><div><div class="table-title">' +
      T('Prochaine enchère de capacité', 'Next capacity auction') + '</div><div class="fuel-card-sub">' + T('Enchère centralisée organisée par RTE', 'Central auction run by RTE') + '</div></div><span class="source-badge">' + (nx ? 'RTE · CRE' : 'CRE') + '</span></div>' +
      (nx ? '<p style="margin:4px 0 8px"><b>' + esc(dd(nx.date)) + '</b> · ' + esc(L(nx)) + '</p><div class="fuel-note" style="margin-bottom:0">' + T('Source : ', 'Source: ') + '<a href="' + esc(nx.source_url) + '" target="_blank" rel="noopener">' + esc(nx.source_name || nx.source_url) + ' ↗</a></div>'
        : '<p style="margin:4px 0 8px">' + T('Pas encore de date officielle. La CRE prévoit, pendant la transition, une enchère un an avant chaque hiver de livraison (PL-1) jusqu’à 2029-2030 ; la date de la prochaine n’est publiée ni par RTE ni par la CRE (vérifié le 6 déc. 2026).',
          'No official date yet. During the transition the CRE plans one auction a year before each delivery winter (Y-1) up to 2029-2030; the date of the next one is published neither by RTE nor by the CRE (checked on 6 Dec. 2026).') + '</p>' +
          '<div class="fuel-note" style="margin-bottom:0">' + T('Source : CRE, délibération n° 2026-136 du 2 juillet 2026 · ', 'Source: CRE, decision no. 2026-136 of 2 July 2026 · ') + '<a href="https://www.cre.fr/fileadmin/Documents/Deliberations/2026/260702_2026-136_Mecanisme_de_capacite.pdf" target="_blank" rel="noopener">PDF ↗</a></div>') + '</div>');
  }

  // ── M0 & appels d'offres: the CRE tenders open now ──
  function m0Page() {
    const at = $('m0-ao'), C = D && D.cre_tenders;
    if (!at || !C || !(C.items || []).length || $('au-cre')) return;
    const card = at.closest('.chart-container') || at;
    const kindEN = { "Appel d'offres": 'Tender', 'Guichet de saisine': 'Referral window', 'Dialogue concurrentiel': 'Competitive dialogue' };
    const tag = x => EN() ? ({ 'Électricité': 'Power', 'Gaz': 'Gas', 'Métropole': 'Mainland', 'ZNI': 'Islands (ZNI)', 'PV': 'Solar', 'Éolien terrestre': 'Onshore wind', 'Éolien en mer': 'Offshore wind', 'Hydro électricité': 'Hydro', 'Autoconso': 'Self-consumption', 'Biométhane injecté': 'Biomethane', 'Autre filière': 'Other', 'Neutre': 'Technology-neutral', 'Gaz naturel': 'Natural gas' }[x] || x) : x;
    card.insertAdjacentHTML('afterend', '<div class="chart-container fuel-card" id="au-cre" style="margin-top:14px"><div class="fuel-card-head"><div><div class="table-title">' +
      T('Appels d’offres en cours', 'Tenders open now') + '</div><div class="fuel-card-sub">' + T('CRE, statut « En cours » · ', 'CRE, status « En cours » (open) · ') + C.items.length + T(' procédures, la plus récemment mise à jour en premier', ' procedures, the most recently updated first') + '</div></div><span class="source-badge">CRE</span></div>' +
      wrap('<table class="fuel-table"><thead><tr><th style="text-align:left">' + T('Procédure', 'Procedure') + '</th><th style="text-align:left">' + T('Type', 'Kind') + '</th><th>' + T('Mise à jour', 'Updated') + '</th></tr></thead><tbody>' +
        C.items.map(x => '<tr><td class="l" style="white-space:normal;min-width:220px"><a href="' + esc(x.url) + '" target="_blank" rel="noopener" style="color:var(--text);text-decoration:none">' + esc(x.title) + '</a></td><td class="l" style="white-space:normal">' +
          esc([T(x.kind, kindEN[x.kind] || x.kind)].concat(x.energy || [], x.territory ? [x.territory] : [], x.sectors || []).map(tag).join(' · ')) + '</td><td>' + esc(dd(x.updated)) + '</td></tr>').join('') + '</tbody></table>') +
      '<div class="fuel-note" style="margin-bottom:0">' + T('Source : CRE, page « Appels d’offres », lue chaque mercredi (dernière lecture le ', 'Source: CRE, « Appels d’offres » page, read every Wednesday (last read on ') + esc(dd(C.checked)) + T(') · titres en français · les dates de dépôt sont dans le cahier des charges de chaque procédure · ', ') · titles in French · submission dates are in each procedure’s specifications · ') +
      '<a href="' + CRE_AO + '" target="_blank" rel="noopener">CRE ↗</a>' + (C.partial ? T(' · liste partielle', ' · partial list') : '') + '</div></div>');
  }

  // ── Veille: the coming auctions as events of kind « enchere » (ETS grouped by day, next 60 days) ──
  const ETS_DAYS = 60;
  function agenda(t) {
    if (!D) return [];
    const out = list('go_fr').filter(e => e.date >= t).map(e => ({ id: 'au-go-' + e.auction_month, date: e.date, scope: 'FR', kind: 'enchere', theme: 'enr', tags: ['go'],
      title: [e.label_fr, e.label_en],
      // each text is shown only in its own language, so the current locale formats both
      text: ['Carnet d’ordres EEX ouvert du ' + dd(e.open) + ' ' + e.open_time + ' au ' + dd(e.date) + ' ' + e.time + ' (heure de Paris), appariement le ' + dd(e.matching) + ' à ' + e.matching_time + '.',
        'EEX order book open from ' + dd(e.open) + ' ' + e.open_time + ' to ' + dd(e.date) + ' ' + e.time + ' (Paris time), matching on ' + dd(e.matching) + ' at ' + e.matching_time + '.'],
      source: ['EEX', e.source_url || EEX_GO] }));
    const end = new Date(Date.parse(t + 'T12:00:00Z') + ETS_DAYS * 864e5).toISOString().slice(0, 10), by = {};
    ets().filter(e => e.date >= t && e.date <= end).forEach(e => { (by[e.type + e.date] = by[e.type + e.date] || []).push(e); });
    Object.values(by).forEach(a => {
      const e = a[0], two = e.type === 'ets2', vol = a.reduce((s, x) => s + (x.volume || 0), 0);
      const pf = a.map(x => x.label_fr.split(' · ')[1]).join(', '), pe = a.map(x => x.label_en.split(' · ')[1]).join(', ');
      out.push({ id: 'au-' + e.type + '-' + e.date, date: e.date, scope: 'EU', kind: 'enchere', theme: 'carbone', tags: ['co2'],
        title: [two ? 'Enchère de quotas ETS2 (EEX)' : 'Enchère de quotas EUA (EEX)', two ? 'ETS2 allowance auction (EEX)' : 'EUA auction (EEX)'],
        text: [pf + ' · ' + (vol / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' Mt · ' + hm(e.time) + ' (heure de Paris).', pe + ' · ' + (vol / 1e6).toLocaleString('en-GB', { maximumFractionDigits: 2 }) + ' Mt · ' + hm(e.time) + ' (Paris time).'],
        source: ['EEX', e.source_url || EEX_ETS] });
    });
    return out;
  }
  const note = () => T('Enchères : dates lues chez EEX (garanties d’origine de l’État, quotas ETS1 et ETS2 des ' + ETS_DAYS + ' prochains jours ; toutes les enchères de quotas sont dans Gaz & CO₂ › Prix spot).',
    'Auctions: dates read from EEX (French State guarantees of origin, ETS1 and ETS2 allowances of the next ' + ETS_DAYS + ' days; every allowance auction is under Gas & CO₂ › Spot prices).');

  function drawAll() { if (!D) return; [goPage, fuelsPage, capacityPage, m0Page].forEach(f => { try { f(); } catch (e) { console.warn('auctions', f.name, e); } }); }
  // ── Methodology: the paragraph exists only in the beta, so the beta adds it (after Guarantees of Origin, in each
  // language) instead of every visit carrying it (as js/beta-capacity.js does); js/beta.js loads this file there too ──
  const METH = [['Weekly AIB price indications', 'meth-auctions', 'Auction calendar', "One file, <code>data/auction_calendar.json</code>, read only by the pages that show it. <b>French State GO auctions</b>: the « Calendar &lt;year&gt; » table of the EEX French auctions page, read every Monday (the current year from EEX’s calendar PDF when the page shows only the next one); the date shown is the closure of the order book (10:00 Paris), with the opening and the matching; EEX writes the matching « 12:00 AM », read as noon since midnight would come before the closure. <b>EU ETS1 and ETS2 primary auctions</b>: the newest EEX <code>Auction_Calendar</code> Excel files, read on the 2nd of each month, the newest version kept for each scheme and year; day, bidding window (CET, the same as Paris), platform and volume. <b>Capacity</b>: no automatic source; a date is added by hand only when RTE or the CRE publishes it (none on 6 Dec. 2026). <b>CRE tenders open now</b>: the CRE « Appels d’offres » page, status « En cours », read every Wednesday (title, kind, last update, link; no deadlines). Events and changes lists the coming auctions under the kind « Auction » (allowances: the next 60 days, grouped by day)."],
    ['Indications de prix AIB hebdomadaires', 'meth-auctions-fr', 'Calendrier des enchères', "Un seul fichier, <code>data/auction_calendar.json</code>, lu seulement par les pages qui l’affichent. <b>Enchères de GO de l’État</b> : le tableau « Calendar &lt;année&gt; » de la page EEX des enchères françaises, lu chaque lundi (l’année en cours d’après le PDF de calendrier d’EEX quand la page ne montre plus que la suivante) ; la date affichée est la clôture du carnet d’ordres (10 h, heure de Paris), avec l’ouverture et l’appariement ; EEX écrit l’appariement « 12:00 AM », lu midi puisque minuit tomberait avant la clôture. <b>Enchères primaires EU ETS1 et ETS2</b> : les fichiers Excel <code>Auction_Calendar</code> les plus récents d’EEX, lus le 2 de chaque mois, la version la plus récente gardée pour chaque système et chaque année ; jour, créneau d’enchère (CET, comme Paris), plateforme et volume. <b>Capacité</b> : pas de source automatique ; une date n’est ajoutée à la main que si RTE ou la CRE la publie (aucune au 6 déc. 2026). <b>Appels d’offres CRE en cours</b> : la page « Appels d’offres » de la CRE, statut « En cours », lue chaque mercredi (titre, type, dernière mise à jour, lien ; pas de date limite). Évolutions et événements liste les enchères à venir sous le type « Enchère » (quotas : les 60 prochains jours, regroupés par jour)."]];
  function meth() {
    METH.forEach(([lead, id, h, html]) => {
      if ($(id)) return;
      const p = [...document.querySelectorAll('p.meth-p')].find(x => x.textContent.trim().startsWith(lead));
      if (p) p.insertAdjacentHTML('afterend', '<h3 class="meth-h3">' + h + '</h3><p class="meth-p" id="' + id + '">' + html + '</p>');
    });
  }
  meth();
  // the data only when a page asks for it (not for Methodology)
  let RP = null;
  const API = { data: () => D, nextGo, nextEts, agenda, note, draw: drawAll };
  Object.defineProperty(API, 'ready', { get: () => RP || (RP = fetch(base() + 'auction_calendar.json').then(r => r.ok ? r.json() : null).catch(() => null)
    .then(j => { D = j; drawAll(); return API; })) });
  window.PKAuctions = API;
  // a page drawn after the data came (Capacité builds its own page): draw again on the next page change
  window.addEventListener('hashchange', () => setTimeout(drawAll, 300));
})();
