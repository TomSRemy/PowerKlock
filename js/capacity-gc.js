// ════════════════════════════════════════════════════════════════════
// France capacity mechanism — bilateral transactions of capacity
// guarantees (RTE registry on ODRÉ, open licence). Not read since 12 Dec. 2026: ODRÉ's robots.txt forbids scripts on
// its API and the registry has no other free source (RTE Data Portal keys needed); the pages say so (GC_STOPPED).
// One guarantee = pugc MW (0.1 MW); prices are converted to €/MW/year.
// Indexed trades without a fixed price are counted in volumes only.
// Shown on Électricité › Capacité (js/beta-capacity.js; until 6 Dec. 2026 in the France page's Market tab, js/france.js).
// ════════════════════════════════════════════════════════════════════
const _gcT = (fr, en) => (window.PKI18n && PKI18n.lang === 'en') ? en : fr;
const _gcN = (v, d) => v == null || !isFinite(v) ? '–' : Number(v).toLocaleString(_gcT('fr-FR', 'en-GB'), { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const GC_STOPPED = () => _gcT('Registre des garanties de capacité non lu depuis le 12 déc. 2026 : ODRÉ, qui le publie, interdit sa lecture par des scripts. Il reviendra avec l’accès au portail de données de RTE.',
  'Capacity guarantee registry not read since 12 Dec. 2026: ODRÉ, which publishes it, forbids scripts from reading it. It will come back with access to RTE’s data portal.');
async function _gcLoad() {
  return null;
}
function renderCapacityGcStopped(cid) { if (typeof noDataMsg === 'function' && document.getElementById(cid)) noDataMsg(cid, _gcT('Registre des garanties de capacité', 'Capacity guarantee registry'), GC_STOPPED()); }
const GC_COLORS = ['#7FC8F8', '#14D3A9', '#FBBF24', '#ED6965', '#C4A57B', '#8D99AE'];

// registered again once the registry can be read (GC_STOPPED): a chart without a source stays out of the catalogue
if (window.PKW && false) PKW.register({
  id: 'fr-capacity-gc', title: 'France capacity guarantees · OTC prices', category: 'prices', page: 'france', pageCanvas: 'fr-chart-gc',
  source: 'RTE registry (ODRÉ)', size: { w: 12, h: 5 },
  desc: 'Volume-weighted monthly price (log scale) of bilateral capacity guarantee trades per delivery year (€/MW/year), with traded volume.',
  async draw(cid) {
    const rows = await _gcLoad();
    if (!rows || !rows.length) { noDataMsg(cid, GC_STOPPED(), ''); return null; }
    const months = [...new Set(rows.map(r => r.d.slice(0, 7)))].sort();
    const years = [...new Set(rows.map(r => r.y))].sort();
    const ds = years.map((y, k) => {
      const col = GC_COLORS[k % GC_COLORS.length];
      const data = months.map(m => {
        const sel = rows.filter(r => r.y === y && r.d.startsWith(m) && r.price != null);
        const w = sel.reduce((s, r) => s + r.mw, 0);
        return w ? Math.round(sel.reduce((s, r) => s + r.mw * r.price, 0) / w) : null;
      });
      return _fuelLineDs(_gcT('Livraison ', 'Delivery ') + y, data, col, { pointRadius: 2, spanGaps: true, yAxisID: 'y' });
    });
    ds.push({ type: 'bar', label: _gcT('Volume échangé (MW)', 'Volume traded (MW)'), data: months.map(m => Math.round(rows.filter(r => r.d.startsWith(m)).reduce((s, r) => s + r.mw, 0))),
      backgroundColor: 'rgba(122,147,171,.25)', borderWidth: 0, yAxisID: 'y2', order: 10 });
    const fmtM = ym => { const [y, m] = ym.split('-'); return _gcT(['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])[+m - 1] + ' ' + y; };
    _fuelChart(cid, { type: 'line', data: { labels: months.map(fmtM), datasets: ds },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis(_gcT('€/MW/an', '€/MW/year'), { type: 'logarithmic', min: 50, ticks: { color: C_TX3, font: { size: 10 }, callback: v => [50, 100, 300, 1000, 3000, 10000, 30000, 100000, 300000].includes(v) ? _gcN(v) : '' } }), y2: _fuelAxis(_gcT('MW échangés', 'MW traded'), { position: 'right', grid: { display: false } }) },
        plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } }, zoom: ZOOM_CFG } }) }, 'fr-capacity-guarantees');
    return { sub: _gcN(rows.length) + _gcT(' transactions · ', ' trades · ') + fmtM(months[0]) + ' → ' + fmtM(months[months.length - 1]) };
  },
});

// Summary table per delivery year (Électricité › Capacité).
async function renderCapacityGcTable(hostId, short) {
  const host = document.getElementById(hostId); if (!host) return;
  const rows = await _gcLoad();
  if (!rows) { host.innerHTML = '<div class="fuel-note">' + GC_STOPPED() + '</div>'; return; }
  const last = rows.reduce((m, r) => r.d > m ? r.d : m, '');
  const cut = new Date(Date.parse(last) - 90 * 864e5).toISOString().slice(0, 10);
  const vw = sel => { const p = sel.filter(r => r.price != null), w = p.reduce((s, r) => s + r.mw, 0); return w ? p.reduce((s, r) => s + r.mw * r.price, 0) / w : null; };
  const f = v => v == null ? '–' : _gcN(Math.round(v));
  const years = [...new Set(rows.map(r => r.y))].sort().reverse();
  host.innerHTML = '<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">' + _gcT('Année de livraison', 'Delivery year') + '</th><th>' + _gcT('Transactions', 'Trades') + '</th><th>' + _gcT('Volume (GW)', 'Volume (GW)') +
    '</th><th>' + _gcT('Prix moyen pondéré, toutes transactions', 'VWAP all trades') + '</th><th>' + _gcT('Prix moyen pondéré, 90 derniers jours', 'VWAP last 90 days') + '</th><th>' + _gcT('Dernière transaction', 'Last trade') + '</th></tr></thead><tbody>' +
    years.map(y => { const s = rows.filter(r => r.y === y); return `<tr><td>${y}</td><td>${_gcN(s.length)}</td><td>${_gcN(s.reduce((a, r) => a + r.mw, 0) / 1000, 1)}</td><td>${f(vw(s))}</td><td>${f(vw(s.filter(r => r.d >= cut)))}</td><td>${s.reduce((m, r) => r.d > m ? r.d : m, '')}</td></tr>`; }).join('') +
    '</tbody></table></div><div class="fuel-note">' + (short ? _gcT('Source : registre des garanties de capacité de RTE (ODRÉ) · prix en €/MW/an.', 'Source: RTE capacity guarantee registry (ODRÉ) · prices in €/MW/year.')
      : _gcT('Prix en € par MW de capacité certifiée et par année de livraison (prix d’une garantie au registre ÷ 0,1 MW). Transactions de gré à gré seulement, contreparties anonymisées par RTE ; les transactions indexées sans prix fixe comptent dans les volumes, pas dans les prix. Les résultats des enchères centralisées (EPEX) ne sont pas dans ce registre.',
        'Prices in €/MW of certified capacity per delivery year (registry price per guarantee ÷ 0.1 MW). Bilateral trades only, parties anonymised by RTE; indexed trades without a fixed price count in volumes, not in prices. Central auction results (EPEX) are not in this registry.')) + '</div>';
}
