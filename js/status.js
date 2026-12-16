// ════════════════════════════════════════════════════════════════════
// status.js · data freshness for the whole site
// ────────────────────────────────────────────────────────────────────
// Every source PowerKlock shows, with its last update, the cadence it is
// expected to follow and a status: ok / late / error. Drives the badge in
// the top bar and the "Data status" page (General → Data status), so the
// team sees at a glance when a number is not current.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const H = 3600e3;
  const parisDay = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const parisHM = (d) => d.toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const fmt = (d) => d ? parisDay(d) + ' ' + parisHM(d) : '–';
  const getJSON = (f) => fetch(DATA_BASE + f + (f.includes('?') ? '&' : '?') + 't=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null);
  const exists = (f) => fetch(DATA_BASE + f + '?t=' + Date.now(), { method: 'HEAD' }).then(r => r.ok).catch(() => false);
  // Business days between d and now (PowerKlock publishes on trading days only).
  function businessHours(d) {
    let h = 0, t = new Date(d.getTime());
    while (t < Date.now()) { const wd = t.getUTCDay(); if (wd !== 0 && wd !== 6) h++; t = new Date(t.getTime() + H); }
    return h;
  }

  // kind: 'repo' = file written by GitHub Actions; 'live' = read by the browser from the provider.
  const SOURCES = [
    { id: 'prices', label: 'Day-ahead prices (today)', provider: 'ENTSO-E A44', kind: 'repo', cadence: '05:00 and 12:00 UTC',
      async check() { const j = await getJSON('prices.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 14 * H, detail: j ? j.zones.length + ' zones' : '' }; } },
    { id: 'tomorrow', label: 'Day-ahead prices (tomorrow)', provider: 'ENTSO-E A44', kind: 'repo', cadence: 'after the 12:00 CET auction, fetched ~14:00',
      async check() {
        const t = new Date(Date.now() + 24 * H), ds = parisDay(t);
        const ok = await exists('history/daily/' + ds + '.json');
        const hm = +parisHM(new Date()).replace(':', '');
        // The 12:00 UTC run is often delayed by GitHub's scheduler: late only after 17:00 Paris.
        return { at: null, late: !ok && hm >= 1700, pending: !ok && hm < 1700, detail: ok ? ((!window.PKI18n || PKI18n.lang !== 'en') ? 'livraison du ' + ds + ' publiée' : 'delivery ' + ds + ' published') : (hm < 1700 ? ((!window.PKI18n || PKI18n.lang !== 'en') ? 'attendu après ~14:00' : 'expected after ~14:00') : ((!window.PKI18n || PKI18n.lang !== 'en') ? 'pas encore publié' : 'not published yet')) };
      } },
    { id: 'rte_pp', label: 'PP peak days', provider: 'RTE Signal API, else red Tempo days', kind: 'repo', cadence: 'several times a day around RTE’s signal',
      async check() { const j = await getJSON('rte_pp.json'); const d = j && (j.checked || j.updated) ? new Date(j.checked || j.updated) : null;
        return { at: j && j.updated ? new Date(j.updated) : null, late: !!(j && j.error) || (d && Date.now() - d > 30 * H), detail: j && j.error ? ((window.PKI18n && PKI18n.lang !== 'en') ? 'RTE refuse l’appel : ' : 'RTE refuses the call: ') + j.error : j && j.via === 'tempo' ? ((window.PKI18n && PKI18n.lang !== 'en') ? 'lu par les jours rouges Tempo ; API Signal : ' : 'read from the red Tempo days; Signal API: ') + (j.apiError || '–') : j ? Object.keys(j.days || {}).length + ' signalled days kept' : '' }; } },
    { id: 'genmix', label: 'Generation mix', provider: 'ENTSO-E A75', kind: 'repo', cadence: 'with day-ahead fetch',
      async check() { const j = await getJSON('genmix.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 14 * H }; } },
    { id: 'renewables', label: 'Wind & solar (actual + forecast)', provider: 'ENTSO-E A75 / A69', kind: 'repo', cadence: 'with day-ahead fetch',
      async check() { const j = await getJSON('renewables.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 14 * H }; } },
    { id: 'load', label: 'Load (ENTSO-E zones)', provider: 'ENTSO-E A65', kind: 'repo', cadence: 'with day-ahead fetch',
      async check() { const j = await getJSON('load.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 14 * H }; } },
    { id: 'crossborder', label: 'Cross-border flows (ENTSO-E zones)', provider: 'ENTSO-E A11', kind: 'repo', cadence: 'with day-ahead fetch',
      async check() {
        const j = await getJSON('crossborder.json'); const d = j && j.updated ? new Date(j.updated) : null;
        const any = j && j.countries && Object.values(j.countries).some(fl => (fl || []).some(f => f.imports || f.exports));
        return { at: d, late: d && Date.now() - d > 14 * H, error: j && !any, detail: j && !any ? 'feed returned no flow values' : '' };
      } },
    { id: 'commodities', label: 'Fuels, carbon, FX, nuclear availability', provider: 'Market data feed', kind: 'repo', cadence: 'trading days, 06:30 UTC',
      async check() { const j = await getJSON('commodities.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && businessHours(d) > 30 }; } },
    { id: 'forwards', label: 'Power forward curves', provider: 'Market data feed', kind: 'repo', cadence: 'trading days, 06:30 UTC',
      async check() { const j = await getJSON('fr_market.json'); const d = j && j.forwardCurveDate ? new Date(j.forwardCurveDate + 'T17:00:00Z') : null; return { at: d, late: d && businessHours(d) > 40, detail: j ? 'settlement ' + j.forwardCurveDate : '' }; } },
    { id: 'news', label: 'News feeds', provider: 'RSS (Montel, Euractiv…)', kind: 'repo', cadence: 'every 3 h + with day-ahead fetch',
      async check() { const j = await getJSON('news.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 14 * H, detail: j && j.items ? j.items.length + ' items' : '' }; } },
    { id: 'go', label: 'Guarantees of origin (broker quotes)', provider: 'Commerg', kind: 'repo', cadence: 'weekly, Friday',
      async check() {
        const txt = await fetch(DATA_BASE + 'go_prices.csv?t=' + Date.now()).then(r => r.ok ? r.text() : '').catch(() => '');
        const dates = txt.split('\n').slice(1).map(l => l.split(',')[1]).filter(Boolean).sort();
        const d = dates.length ? new Date(dates[dates.length - 1] + 'T12:00:00Z') : null;
        return { at: d, late: d && Date.now() - d > 10 * 24 * H };
      } },
    { id: 'goauct', label: 'Guarantees of origin (state auctions)', provider: 'EEX', kind: 'repo', cadence: 'monthly',
      async check() { const j = await getJSON('go_auctions.json'); const d = j && j.updated ? new Date(j.updated + (j.updated.length === 10 ? 'T12:00:00Z' : '')) : null; return { at: d, late: d && Date.now() - d > 40 * 24 * H }; } },
    { id: 'ecflows', label: 'Cross-border physical flows (11 countries)', provider: 'Energy-Charts', kind: 'repo', cadence: '05:40 and 15:40 UTC',
      async check() {
        const ym = pkTodayISO().slice(0, 7);
        const j = await getJSON('history/flows/' + ym + '.json');
        const d = j && j.updated ? new Date(j.updated) : null;
        return { at: d, late: !d || Date.now() - d > 30 * H, detail: j ? Object.keys(j.days || {}).length + ' days this month' : 'no file this month' };
      } },
    { id: 'eccap', label: 'Installed capacity', provider: 'Energy-Charts', kind: 'repo', cadence: 'daily (yearly figures)',
      async check() { const j = await getJSON('history/capacity.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: d && Date.now() - d > 8 * 24 * H, detail: j ? Object.keys(j.countries || {}).length + ' countries' : '' }; } },
    { id: 'rte', label: 'France generation (archive)', provider: 'RTE éCO2mix (ODRÉ)', kind: 'repo', cadence: '06:10 and 18:10 UTC',
      async check() {
        const ym = pkTodayISO().slice(0, 7);
        const j = await getJSON('history/rte/' + ym + '.json');
        const d = j && j.updated ? new Date(j.updated) : null;
        const days = j && j.days ? Object.keys(j.days).sort() : [];
        return { at: d, late: !d || Date.now() - d > 30 * H, detail: days.length ? 'up to ' + days[days.length - 1] + ' · today read live from ODRÉ' : 'no file this month' };
      } },
    { id: 'wxout', label: 'Weather outlook (5 weeks vs normal)', provider: 'Open-Meteo (GFS ensemble, ERA5)', kind: 'repo', cadence: 'daily 07:30 UTC',
      async check() { const j = await getJSON('weather_outlook.json'); const d = j && j.updated ? new Date(j.updated) : null; return { at: d, late: !d || Date.now() - d > 30 * H, detail: j && j.countries ? Object.keys(j.countries).length + ' countries' : '' }; } },
    { id: 'm0', label: 'France M0 reference prices (wind, solar)', provider: 'RTE (ODRÉ)', kind: 'repo', cadence: 'daily check, RTE publishes monthly',
      async check() {
        const j = await getJSON('m0.json'); const d = j && j.updated ? new Date(j.updated) : null;
        const last = j && j.months && j.months.length ? j.months[j.months.length - 1].month : null;
        const lag = last ? (Date.parse(pkTodayISO().slice(0, 7) + '-01') - Date.parse(last + '-01')) / (24 * H) : 999;
        return { at: d, late: !d || Date.now() - d > 3 * 24 * H || lag > 75, detail: last ? 'latest month ' + last : 'no file' };
      } },
    { id: 'e2m', label: 'France load & exchanges (real time)', provider: 'RTE éCO2mix', kind: 'live', cadence: 'every 15 min',
      async check() {
        if (!window.PK_E2M) return { error: true, detail: 'module not loaded' };
        const d = await PK_E2M.day(pkTodayISO());
        if (!d) return { error: true, detail: 'ODRÉ not reachable' };
        let i = -1; d.consommation.forEach((v, k) => { if (v != null) i = k; });
        if (i < 0) return { error: true, detail: 'nothing published today' };
        const off = window.pkGenAlign ? pkGenAlign.parisOffset(pkTodayISO()) : 2;
        const at = new Date(Date.parse(pkTodayISO() + 'T00:00:00Z') - off * H + (i + 1) * 15 * 60e3);
        return { at, late: Date.now() - at > 3 * H, detail: (i + 1) + '/96 quarter-hours' };
      } },
    { id: 'elia', label: 'Belgian imbalance prices', provider: 'Elia open data', kind: 'live', cadence: 'every 15 min',
      async check() {
        const j = await fetch('https://opendata.elia.be/api/explore/v2.1/catalog/datasets/ods162/records?select=datetime&order_by=datetime%20desc&limit=1').then(r => r.ok ? r.json() : null).catch(() => null);
        const r = j && j.results && j.results[0];
        if (!r) return { error: true, detail: 'Elia API not reachable' };
        const at = new Date(r.datetime);
        return { at, late: Date.now() - at > 2 * H };
      } },
    { id: 'meteo', label: 'Weather forecast', provider: 'Open-Meteo', kind: 'live', cadence: 'on request',
      async check() {
        if (typeof _wxForecast !== 'function') return { error: true, detail: 'module not loaded' };
        const r = await _wxForecast('FR', 1);
        return r ? { at: new Date(), detail: 'reachable' } : { error: true, detail: 'not reachable (rate limit or network)' };
      } },
  ];

  let last = null, running = null;
  function state(r) { return r.error ? 'error' : r.late ? 'late' : r.pending ? 'pending' : 'ok'; }

  function run() {
    if (running) return running;
    // A provider that does not answer within 10 s is reported, not waited for.
    const timeout = () => new Promise(res => setTimeout(() => res({ error: true, detail: 'no answer within 10 s' }), 10000));
    running = Promise.all(SOURCES.map(s => Promise.race([s.check(), timeout()]).catch(e => ({ error: true, detail: e.message || String(e) }))
      .then(r => Object.assign({ source: s }, r, { state: state(r) }))))
      .then(rs => { last = rs; running = null; renderBadge(); return rs; });
    return running;
  }

  function renderBadge() {
    const el = document.getElementById('pk-status-badge');
    if (!el || !last) return;
    const issues = last.filter(r => r.state === 'late' || r.state === 'error');
    const err = issues.some(r => r.state === 'error');
    el.classList.toggle('pk-status-warn', issues.length > 0 && !err);
    el.classList.toggle('pk-status-err', err);
    el.querySelector('.pk-status-txt').textContent = issues.length ? issues.length + (issues.length > 1 ? ' sources need attention' : ' source needs attention') : 'Data up to date';
    el.dataset.short = issues.length ? issues.length + ' ⚠' : 'OK';   // phones (index.html CSS)
    // set on an element already on the page, which the translation (js/i18n.js) does not read again: both languages here
    const fr = !window.PKI18n || PKI18n.lang !== 'en';
    el.title = issues.length ? issues.map(r => r.source.label + ': ' + (fr ? { late: 'en retard', error: 'en erreur' }[r.state] || r.state : r.state)).join('\n') + (fr ? '\nCliquer pour le détail' : '\nClick for details') : fr ? 'Toutes les sources sont à jour · cliquer pour le détail' : 'All sources up to date · click for details';
  }

  async function renderStatusPage() {
    const host = document.getElementById('status-sources');
    if (!host) return;
    host.innerHTML = '<tr><td colspan="6" style="color:var(--text3);padding:14px">Checking sources…</td></tr>';
    const rs = await run();
    const pill = s => `<span class="pk-st pk-st-${s}">${{ ok: 'Up to date', late: 'Late', error: 'Error', pending: 'Pending' }[s]}</span>`;
    host.innerHTML = rs.map(r => `<tr>
        <td class="l">${r.source.label}</td><td class="l">${r.source.provider}</td>
        <td class="l">${r.source.kind === 'live' ? 'browser, live' : 'repository'}</td>
        <td>${String(fmt(r.at)).split(' ').map(x => '<span style="white-space:nowrap">' + x + '</span>').join(' ')}</td><td class="l">${r.source.cadence}</td>
        <td class="l">${pill(r.state)}${r.detail ? ' <span style="color:var(--text3)">' + r.detail + '</span>' : ''}</td></tr>`).join('');
    document.getElementById('status-checked').textContent = ((!window.PKI18n || PKI18n.lang !== 'en') ? 'Vérifié le ' : 'Checked ') + fmt(new Date()) + ' (Paris)';

    // Feed problems found while loading data (js/data.js pkSanitizeZones…)
    const fi = document.getElementById('status-issues');
    const issues = window.PK_FEED_ISSUES || [];
    fi.innerHTML = issues.length ? issues.map(i => `<li><b>${i.code}</b> · ${i.date} · ${i.issue} — excluded from tables, KPIs and charts.</li>`).join('')
      : '<li style="color:var(--text3)">No feed problem detected in the data loaded on this page.</li>';
    // errors met by this browser since the page was opened (js/net.js)
    const er = window.PK_ERRORS || [];
    if (er.length) fi.insertAdjacentHTML('beforeend', er.slice(-10).map(e => `<li><b>Error</b> · ${String(e.at).slice(11, 16)} UTC · ${String(e.page).replace(/[<>&"]/g, '')} · ${String(e.msg).replace(/[<>&"]/g, '')} <span style="color:var(--text3)">${String(e.where).replace(/[<>&"]/g, '')}</span></li>`).join(''));

    // History depth per zone (daily files, via summary.json)
    const cov = document.getElementById('status-coverage');
    const s = typeof fetchSummary === 'function' ? await fetchSummary() : null;
    if (!s || !s.zones) { cov.innerHTML = '<tr><td colspan="4" style="color:var(--text3)">summary.json not available</td></tr>'; return; }
    const rows = Object.entries(s.zones).map(([z, ser]) => {
      const days = (ser || []).filter(e => e.avg != null).map(e => e.d).sort();
      return { z, first: days[0], last: days[days.length - 1], n: days.length };
    }).filter(r => r.n).sort((a, b) => (a.first || '').localeCompare(b.first || '') || a.z.localeCompare(b.z));
    cov.innerHTML = rows.map(r => {
      const span = Math.round((Date.parse(r.last) - Date.parse(r.first)) / 864e5) + 1;
      return `<tr><td class="l"><b>${r.z}</b></td><td>${r.first}</td><td>${r.last}</td><td>${r.n.toLocaleString('en-GB')} days${r.n < span ? ' <span style="color:var(--warn)">(' + (span - r.n) + ' missing)</span>' : ''}</td></tr>`;
    }).join('');
  }

  window.PKStatus = { run, renderStatusPage, SOURCES };
  // First check shortly after boot, then every 10 minutes.
  setTimeout(run, 8000);
  setInterval(run, 10 * 60e3);
})();

// ── Holes in the data (scripts/check_data_gaps.py → data/data_gaps.json, every 2 hours) ──
//    what is missing inside the histories, since when, how it gets repaired, and what came back
(function () {
  const esc = PK.esc;   // js/pk-core.js
  const when = s => s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '–';
  const NAME = { prices: 'Day-ahead prices', generation: 'France production by source', rte: 'RTE éCO2mix', commodities: 'Fuels and carbon', forwards: 'Power forwards', drivers: 'What drives the price', cr: 'Parks under CR (ODRÉ)', activation: 'Activation prices', pricecheck: 'Prices vs second source', flows: 'Cross-border flows', batteries: 'Grid batteries', gencheck: 'France production vs second source', mktcheck: 'Brent, EUR/USD vs second source', storage: 'Storage' };
  // the job (scripts/check_data_gaps.py) writes each line in English (what, repair) and in French (what_fr, repair_fr);
  // a line written before it did (still in "Filled in the last 30 days") is rewritten here, the frequent ones
  const FRW = [[/^(\d{4}-\d{2}-\d{2}): no day-ahead file$/, '$1 : pas de fichier day-ahead'],
    [/^(\d{4}-\d{2}-\d{2}): no day-ahead price for (.+)$/, '$1 : pas de prix day-ahead pour $2'],
    [/^(\d{4}-\d{2}-\d{2}): (\S+) day-ahead (\S+) €\/MWh here, (\S+) at Energy-Charts$/, (m, d, z, a, b) => `${d} : day-ahead ${z} ${a.replace('.', ',')} €/MWh ici, ${b.replace('.', ',')} chez Energy-Charts`],
    [/^(\d{4}-\d{2}-\d{2}): RTE éCO2mix incomplete \((.+)\)$/, (m, d, l) => `${d} : RTE éCO2mix incomplet (${l.split(', ').map(x => ({ nuclear: 'nucléaire', wind: 'éolien', solar: 'solaire', load: 'consommation' }[x] || x)).join(', ')})`],
    [/^(\d{4}-\d{2}-\d{2}): no RTE éCO2mix day$/, '$1 : pas de journée RTE éCO2mix'],
    [/^(\d{4}-\d{2}-\d{2}): no mFRR activation price$/, '$1 : pas de prix d’activation mFRR'],
    [/^What drives the price: last spot week ends on (\S+)$/, 'Ce qui fait le prix : la dernière semaine spot se termine le $1'],
    [/^What drives the price: last forward week ends on (\S+)$/, 'Ce qui fait le prix : la dernière semaine forward se termine le $1'],
    [/^auto: retried every 20-30 min, then the history repair$/, 'auto : nouvel essai toutes les 20 à 30 min, puis réparation de l’historique'],
    [/^auto: next fetch$/, 'auto : prochaine collecte'], [/^auto: asked again to ENTSO-E$/, 'auto : redemandé à ENTSO-E'],
    [/^auto: the daily job refetches 14 days$/, 'auto : la tâche quotidienne relit 14 jours'],
    [/^flagged: RTE job \(3 runs a day\)$/, 'signalé : tâche RTE (3 passages par jour)'],
    [/^flagged: warehouse sync job \(after each data fetch\)$/, 'signalé : synchronisation de l’entrepôt (après chaque collecte)'],
    [/^older than 30 days: run the repair_prices workflow for this zone$/, 'plus de 30 jours : lancer la réparation repair_prices pour cette zone']];
  const fr = () => !!(window.PKI18n && PKI18n.lang !== 'en');
  const W = s => { if (!fr() || !s) return s; for (const [re, to] of FRW) if (re.test(s)) return s.replace(re, to); return s; };
  // a line in the page's language: the job's French when it wrote one, else the rewrite above
  const tx = (i, k) => fr() && i[k + '_fr'] ? i[k + '_fr'] : W(i[k]);
  async function render() {
    const host = document.getElementById('status-gaps'); if (!host) return;
    const j = await fetch(DATA_BASE + 'data_gaps.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!j) { host.innerHTML = '<div class="fuel-note">The check has not run yet.</div>'; return; }
    // group the open holes by dataset and repair, days listed compactly
    const G = {}; (j.open || []).forEach(i => { const k = i.dataset + '|' + i.repair; (G[k] = G[k] || []).push(i); });
    const rows = Object.entries(G).map(([k, L]) => { const ds = k.split('|')[0], since = L.reduce((a, i) => i.since < a ? i.since : a, L[0].since);
      L.sort((a, b) => a.id < b.id ? 1 : -1); const sample = L.slice(0, 4).map(i => esc(tx(i, 'what'))).join('<br>') + (L.length > 4 ? `<br><span class="fuel-note">… and ${L.length - 4} more</span>` : '');
      return `<tr><td class="l"><b>${esc(NAME[ds] || ds)}</b></td><td>${L.length}</td><td class="l" style="white-space:normal">${sample}</td><td>${when(since)}</td><td class="l" style="white-space:normal">${esc(tx(L.find(i => i.repair_fr) || L[0], 'repair'))}</td></tr>`; });
    const res = (j.resolved || []).slice(0, 12);
    host.innerHTML = `<div class="fuel-note" style="margin-bottom:8px">Checked ${when(j.updated)} (every 2 hours)${j.storage && j.storage.data_mb != null ? ` · data ${j.storage.data_mb} MB${j.storage.r2_gb != null ? `, R2 ${j.storage.r2_gb} GB of 10` : ''}` : ''}. ${j.open.length ? `<b style="color:var(--down)">${j.open.length} hole${j.open.length > 1 ? 's' : ''} open</b>` : '<b style="color:var(--up)">No hole</b>'}: a missing day, zone or slot inside a series biases every average and chart built on it.</div>` +
      (rows.length ? `<div style="overflow-x:auto"><table class="status-table"><thead><tr><th class="l">Data</th><th>Holes</th><th class="l">What is missing</th><th>First seen</th><th class="l">Repair</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '') +
      (res.length ? `<div class="table-header" style="margin-top:12px"><span class="table-title">Filled in the last 30 days</span></div><div style="overflow-x:auto"><table class="status-table"><thead><tr><th class="l">Data</th><th class="l">What was missing</th><th>First seen</th><th>Filled</th></tr></thead><tbody>${res.map(i => `<tr><td class="l">${esc(NAME[i.dataset] || i.dataset)}</td><td class="l" style="white-space:normal">${esc(tx(i, 'what'))}</td><td>${when(i.since)}</td><td>${when(i.resolvedAt)}</td></tr>`).join('')}</tbody></table></div>` : '');
  }
  window.PKGaps = { render };
  const go = () => { const h = document.getElementById('status-gaps'); if (!h) return; const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); render(); } }); io.observe(h); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();

// ── Press search: Google News and the alternative (scripts/news_compare.py → data/news_compare.json, every news run) ──
//    private (the site's admin, public.news_admin): how much of what Google News finds the alternative press search
//    (GDELT and outlets' feeds) finds too, so the owner can choose config/news_sources.json › press_search. The Veille
//    pages do not change.
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const fr = () => !window.PKI18n || PKI18n.lang !== 'en';
  const T = (f, e) => fr() ? f : e;
  const num = (v, d) => v == null ? '–' : Number(v).toLocaleString(fr() ? 'fr-FR' : 'en-GB', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const signed = (v, d, u) => v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d) + (u || '');
  const day = s => s ? new Date(s).toLocaleString(fr() ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '–';
  const TOPIC = { regulation: ['Régulation', 'Regulation'], support: ['Soutien', 'Support'], renewables: ['Renouvelables', 'Renewables'], markets: ['Marchés', 'Markets'],
    gas: ['Gaz', 'Gas'], deal: ['Transactions', 'Deals'], build: ['Projets', 'Projects'], geopolitics: ['Géopolitique', 'Geopolitics'], carbon: ['Carbone', 'Carbon'],
    power: ['Électricité', 'Power'], other: ['Autres', 'Other'] };
  const TRUST = { official: ['officiel', 'official'], press: ['presse', 'press'], state: ['média d’État', 'state media'], activist: ['média engagé', 'activist'],
    commercial: ['commercial', 'commercial'], association: ['association', 'association'], unverified: ['non vérifiée', 'unverified'] };
  const L = (m, k) => (m[k] || [k, k])[fr() ? 0 : 1];
  let admin = null;
  async function isAdmin() {
    if (admin != null) return admin;
    try { const A = window.PKAccount, cl = A && A.user && A.client && A.client(); if (!cl) return false; const { data } = await cl.rpc('is_news_admin'); admin = !!data; } catch (_) { return false; }
    return admin;
  }
  // a KPI with its change since the previous day of the history (pts) and which way is good
  const kpi = (label, v, prev, good, unit, note) => _fuelKpi(label, num(v, 1), unit || ' %', (v != null && prev != null ? signed(v - prev, 1, ' pts') + T(' vs veille', ' vs previous day') : T('pas encore de veille', 'no previous day yet')) + (note ? ' · ' + note : ''), null, good);
  const row = (name, x, k1, k2, k3, k4) => `<tr><td class="l">${esc(name)}</td><td>${num(x[k1])}</td><td>${num(x[k2], 1)} %</td><td>${num(x[k3])}</td><td>${num(x[k4], 1)} %</td></tr>`;
  const misses = (list, gn) => `<table class="status-table"><thead><tr><th>${T('Publié', 'Published')}</th><th class="l">${T('Média', 'Outlet')}</th><th class="l">${T('Titre', 'Title')}</th><th>${T('Articles', 'Articles')}</th></tr></thead><tbody>${(list || []).map(m =>
    `<tr><td>${day(m.date)}</td><td class="l">${esc(m.source)}<br><span style="color:var(--text3)">${esc(L(TRUST, m.trust))}${m.lang ? ' · ' + esc(m.lang.toUpperCase()) : ''}</span></td>` +
    `<td class="l" style="white-space:normal">${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener">${esc(m.title)}</a>` : esc(m.title)}` +
    `<br><span style="color:var(--text3)">${esc((m.topics || []).map(t => L(TOPIC, t)).join(', '))}${m.query ? ' · « ' + esc(m.query) + ' »' : ''}${gn && m.site_feeds ? ' · ' + T('dans les flux du site', 'in the site’s feeds') : ''}${m.via ? ' · ' + esc(m.via) : ''}</span></td><td>${m.n}</td></tr>`).join('') ||
    `<tr><td colspan="4" style="color:var(--text3)">${T('Aucun', 'None')}</td></tr>`}</tbody></table>`;
  async function render() {
    const sec = document.getElementById('hs-status-press'), host = document.getElementById('status-press');
    if (!sec || !host) return;
    if (!(await isAdmin())) { sec.style.display = 'none'; return; }
    sec.style.display = '';
    const j = await fetch(DATA_BASE + 'news_compare.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!j || !j.coverage) { host.innerHTML = `<div class="fuel-note">${T('La comparaison n’a pas encore tourné (data/news_compare.json).', 'The comparison has not run yet (data/news_compare.json).')}</div>`; return; }
    const c = j.coverage, d = j.delay || {}, h = j.history || [];
    const prev = h.length > 1 ? h[h.length - 2] : null, P = k => prev ? prev[k] : null;
    const mode = { google: 'Google News', alt: T('l’alternative', 'the alternative'), both: T('les deux', 'both') }[j.press_search] || j.press_search;
    const gap = d.gdelt_hours != null && d.gn_hours != null ? d.gdelt_hours - d.gn_hours : null;
    host.innerHTML = `<div class="fuel-note" style="margin-bottom:8px">${T('Le site montre aujourd’hui', 'The site shows')} <b>${esc(mode)}</b> (config/news_sources.json › press_search). ` +
      T(`Mêmes recherches, 7 derniers jours : ${num(c.gn_stories)} sujets Google News, ${num(c.alt_stories)} sujets de l’alternative (${num(c.alt_gdelt_articles)} articles GDELT, ${num(c.alt_feed_articles)} des flux). Mis à jour ${day(j.updated)}.`,
        `Same searches, last 7 days: ${num(c.gn_stories)} Google News stories, ${num(c.alt_stories)} stories from the alternative (${num(c.alt_gdelt_articles)} GDELT articles, ${num(c.alt_feed_articles)} from feeds). Updated ${day(j.updated)}.`) + '</div>' +
      `<div class="kpi-strip fuel-kpis" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:10px">${[
        kpi(T('Sujets Google News trouvés par l’alternative', 'Google News stories the alternative finds'), c.gn_found_pct, P('gn_found_pct'), 'up'),
        kpi(T('… ou par les flux du site', '… or the site’s own feeds'), c.gn_found_with_site_pct, P('gn_found_with_site_pct'), 'up'),
        kpi(T('Sujets de l’alternative absents de Google News', 'Alternative stories not in Google News'), c.alt_only_pct, P('alt_only_pct'), 'up'),
        _fuelKpi(T('Délai médian de capture, GDELT', 'Median capture delay, GDELT'), num(d.gdelt_hours, 1), ' h', gap != null ? signed(gap, 1, ' h') + T(' vs Google News', ' vs Google News') + ' (' + num(d.gn_hours, 1) + ' h)' : T('pas encore de mesure', 'not measured yet'), null, 'down')].join('')}</div>` +
      `<div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">${T('Couverture jour après jour', 'Coverage day by day')}</div><div class="fuel-card-sub">%</div></div></div><div style="position:relative;height:240px"><canvas id="status-press-chart" style="width:100%;height:240px"></canvas></div></div>` +
      `<div class="fuel-grid-2" style="margin-top:12px"><div style="overflow-x:auto"><table class="status-table"><thead><tr><th class="l">${T('Sujet', 'Topic')}</th><th>${T('Sujets GN', 'GN stories')}</th><th>${T('trouvés', 'found')}</th><th>${T('Sujets alt.', 'Alt. stories')}</th><th>${T('alt. seule', 'alt. only')}</th></tr></thead><tbody>` +
      Object.entries(j.by_topic || {}).map(([k, x]) => row(L(TOPIC, k), x, 'gn_stories', 'gn_found_pct', 'alt_stories', 'alt_only_pct')).join('') +
      Object.entries(j.by_lang || {}).map(([k, x]) => row(T('Langue ', 'Language ') + k.toUpperCase(), x, 'gn_stories', 'gn_found_pct', 'alt_stories', 'alt_only_pct')).join('') + '</tbody></table></div>' +
      `<div style="overflow-x:auto"><table class="status-table"><thead><tr><th class="l">${T('Fiabilité du média', 'Outlet trust')}</th><th>${T('Articles GN', 'GN articles')}</th><th>${T('trouvés', 'found')}</th><th>${T('Articles alt.', 'Alt. articles')}</th><th>${T('alt. seule', 'alt. only')}</th></tr></thead><tbody>` +
      Object.entries(j.by_trust || {}).map(([k, x]) => row(L(TRUST, k), x, 'gn_articles', 'gn_found_pct', 'alt_articles', 'alt_only_pct')).join('') + '</tbody></table>' +
      `<div class="fuel-note" style="margin-top:6px">${T('Même article (même média, même titre)', 'Same article (same outlet, same title)')} : ${num(c.gn_articles_same_pct, 1)} %${d.alt_minus_gn_hours != null ? T(` · capturé ${signed(d.alt_minus_gn_hours, 1, ' h')} par rapport à Google News (médiane de ${d.pairs})`, ` · captured ${signed(d.alt_minus_gn_hours, 1, ' h')} against Google News (median of ${d.pairs})`) : ''}</div></div></div>` +
      `<div class="table-header" style="margin-top:12px"><span class="table-title">${T('Les 20 plus gros manques de l’alternative (dans Google News)', 'The alternative’s 20 biggest misses (in Google News)')}</span></div><div style="overflow-x:auto">${misses(j.misses_gn, true)}</div>` +
      `<div class="table-header" style="margin-top:12px"><span class="table-title">${T('Les 20 sujets que seule l’alternative trouve', 'The 20 stories only the alternative finds')}</span></div><div style="overflow-x:auto">${misses(j.misses_alt, false)}</div>` +
      `<div class="fuel-note">${T('Sources : Google News (RSS), The GDELT Project (API DOC 2.0 et fichiers GKG, gdeltproject.org), flux RSS des médias · comparaison PowerKlock, mêmes recherches, 7 derniers jours.', 'Sources: Google News (RSS), The GDELT Project (DOC 2.0 API and GKG files, gdeltproject.org), outlets’ RSS feeds · PowerKlock comparison, same searches, last 7 days.')}</div>` +
      `<details class="pk-meth"><summary>${T('Méthode et sources', 'Method and sources')}</summary><div class="pk-meth-b"><p>${T(
        'Chaque heure, les mêmes recherches presse (config/news_sources.json) passent par Google News et par l’alternative : l’API DOC 2.0 de GDELT (les recherches regroupées par langue, chacune par son terme le plus parlant, une vingtaine de requêtes ; une toutes les 5,5 secondes, GDELT en accepte une toutes les 5 ; un refus fait attendre 10 s puis deux fois plus à chaque refus, 2 min au plus ; chaque article revient à la recherche que son titre satisfait ; titres, liens, média et heure où GDELT a vu l’article), les fichiers GKG que GDELT publie toutes les 15 minutes (titre de la page, lien, média, heure ; un article compte quand son titre répond à une recherche) et les flux RSS des médias que Google News apportait le plus souvent (config/news_alt.json ; titres, liens et description, robots.txt respecté ; un site qui refuse les robots d’IA donne titres et liens seulement, noai). Un sujet = les articles qui disent le même fait (règle news_digest.same_story, 72 h). Un sujet Google News est « trouvé » quand l’alternative a un article du même sujet ; « ou par les flux du site » : ou un des flux que le site lit déjà. Délai : de la publication (GDELT : l’heure où il a vu l’article) à la première capture ici. Les niveaux de fiabilité sont ceux du site ; les titres des médias noai ne vont à aucune étape d’IA. GDELT : usage libre, avec citation de The GDELT Project et un lien vers gdeltproject.org.',
        'Every hour the same press searches (config/news_sources.json) go through Google News and through the alternative: GDELT’s DOC 2.0 API (the searches grouped by language, each by its most telling term, about twenty requests; one every 5.5 seconds, GDELT accepts one every 5; a refusal waits 10 s, then twice as long at each refusal, 2 min at most; each article goes back to the search its title answers; titles, links, outlet and the time GDELT saw the article), the GKG files GDELT publishes every 15 minutes (page title, link, outlet, time; an article counts when its title answers a search) and the RSS feeds of the outlets Google News brought most often (config/news_alt.json; titles, links and description, robots.txt respected; a site that refuses AI crawlers gives titles and links only, noai). A story = the articles that report the same fact (rule news_digest.same_story, 72 h). A Google News story is “found” when the alternative has an article of the same story; “or the site’s own feeds”: or one of the feeds the site already reads. Delay: from publication (GDELT: the time it saw the article) to the first capture here. Trust levels are the site’s; noai outlets’ titles go to no AI step. GDELT: free use, citing The GDELT Project with a link to gdeltproject.org.')}</p></div></details>`;
    if (window._fuelChart && h.length) _fuelChart('status-press-chart', { type: 'line', data: { labels: h.map(x => x.date), datasets: [
      { label: T('Sujets GN trouvés par l’alternative', 'GN stories found by the alternative'), data: h.map(x => x.gn_found_pct), borderColor: '#7FC8F8', borderWidth: 2, pointRadius: 2, tension: 0 },
      { label: T('… ou par les flux du site', '… or the site’s feeds'), data: h.map(x => x.gn_found_with_site_pct), borderColor: '#14D3A9', borderWidth: 1.6, pointRadius: 2, tension: 0 },
      { label: T('Sujets de l’alternative absents de GN', 'Alternative stories not in GN'), data: h.map(x => x.alt_only_pct), borderColor: '#F5C542', borderWidth: 1.6, borderDash: [4, 3], pointRadius: 2, tension: 0 }] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('%', { min: 0, max: 100 }) } }) }, 'press-search-coverage');
  }
  window.PKPressCompare = { render };
  const go = () => { if (window.PK && PK.onPage) PK.onPage('status', () => setTimeout(render, 400)); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
