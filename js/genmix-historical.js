/* ════════════════════════════════════════════════════════════════════════════
   genmix-historical.js · PowerKlock
   ─────────────────────────────────────────────────────────────────────────────
   Genmix Historical view · period-aggregated multi-zone analysis.

   Architecture (mirrors genmix.js + genmix-daily.js for the Daily side):
   ── Section 1 · Historical Board (hs-gmh-main / gmh-* IDs)
        ├── KPI strip 6 cards (FR ↔ EU symmetry on aggregates)
        ├── Multi-zone period-aggregated table (Avg load / Energy TWh / % REN / etc.)
        └── Click on a zone row → drill expand with 4 sub-tabs
            ├── Profile : period evolution of daily-avg load (line)
            ├── Mix     : period-aggregated fuel mix (donut / bar / treemap)
            ├── Carbon  : period evolution of daily-avg CO₂ intensity
            └── Seasonal: weekly heatmap (day × hour) — period-typical shape

   ── Section 2 · Historical Cross-zone (hs-gmhcz / gmhcz-* IDs)
        ├── KPI strip 5 cards (period-level cross-zone snapshot)
        ├── pk-tabbar with 4 views: Ranking / Heatmap / Trends / Spread vs FR
        ├── Content area (chart per view)
        ├── Analyst banner (amber market-read, per-view)
        └── Cross-zone summary table (always visible)

   Data layer note:
   Every figure is aggregated from the stored ENTSO-E A75 archive
   (data/genmix daily files). Without archive for the period, the views say
   so; nothing is estimated from the live snapshot.
   ════════════════════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ════════════════════════════════════════════════════════════════
  // STATE
  // ════════════════════════════════════════════════════════════════
  window._gmhPeriod = window._gmhPeriod || '3M';
  window._gmhOpenZone = null;
  window._gmhDrillTab = window._gmhDrillTab || 'profile';
  window._gmhDrillMixMode = window._gmhDrillMixMode || 'donut';
  window._gmhDrillCarbonCmp = window._gmhDrillCarbonCmp || 'y-1';
  window._gmhcz = window._gmhcz || { view: 'ranking', metric: 'ren', ref: 'FR' };

  // ════════════════════════════════════════════════════════════════
  // DATA LAYER · period-aggregated synthesis
  // ════════════════════════════════════════════════════════════════

  // Number of days for each period bucket
  const PERIOD_DAYS = { '7D': 7, '1M': 30, '3M': 91, '6M': 182, 'YTD': 145, '1Y': 365, '2Y': 730, '5Y': 1825, 'All': 4170 };
  // Custom From/To range support (mirrors Prices historical date range)
  function _gmhDays(period) {
    if (period === 'custom' && window._gmhRange && window._gmhRange.from && window._gmhRange.to) {
      const d = Math.round((new Date(window._gmhRange.to) - new Date(window._gmhRange.from)) / 86400000);
      return d > 0 ? d : 1;
    }
    return PERIOD_DAYS[period];
  }
  function _gmhEndDate() {
    if (window._gmhPeriod === 'custom' && window._gmhRange && window._gmhRange.to) return new Date(window._gmhRange.to);
    return new Date();
  }
  function _gmhStartDate() {
    if (window._gmhPeriod === 'custom' && window._gmhRange && window._gmhRange.from) return new Date(window._gmhRange.from);
    const s = new Date(_gmhEndDate().getTime());
    s.setDate(s.getDate() - (_gmhDays(window._gmhPeriod) || 91));
    return s;
  }

  // Real board aggregation from the archive (per-fuel arrays). One fetch per
  // sampled day, all zones in that day accumulated together. Mirrors the
  // per-zone _gmhBuildRealAgg but produces the whole board in a single pass.
  async function _gmhBuildRealBoardData(period) {
    const fuels = (typeof GM_STACK_FUELS !== 'undefined') ? GM_STACK_FUELS : ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
    const META = window.GM_FUEL_META || {};
    const fmt = (typeof _gmFmtDate === 'function') ? _gmFmtDate : (d => d.toISOString().slice(0, 10));
    const end = _gmhEndDate();
    const D = _gmhDays(period) || 4170;
    const start = new Date(end.getTime()); start.setDate(start.getDate() - D);
    // Generation arrays exist only for some days (see Renewables coverage):
    // aggregate exactly those days instead of sampling one day per week,
    // which mostly hit days without data.
    const fromISO = fmt(start), toISO = fmt(end);
    let dates = [];
    if (typeof _renDaysWithGen === 'function') {
      const lists = await Promise.all(['FR', 'DE_LU', 'ES', 'BE', 'NL'].map(z => _renDaysWithGen(z)));
      dates = [...new Set([].concat(...lists))].filter(d => d >= fromISO && d <= toISO).sort();
    }
    const stepDays = 1;
    const acc = {}; // zone -> accumulators
    const files = await Promise.all(dates.map(d => (typeof _gmFetchDaily === 'function') ? _gmFetchDaily(d) : null));
    for (let i = 0; i < dates.length; i++) {
      const j = files[i];
      if (!j || !j.zones) continue;
      Object.keys(j.zones).forEach(z => {
        const zd = j.zones[z];
        if (!zd || (typeof _gmHasArrays === 'function' && !_gmHasArrays(zd))) return;
        const N = Math.max.apply(null, fuels.map(f => Array.isArray(zd[f]) ? zd[f].length : 0).concat([1]));
        let nReal = 0; for (let s = N - 1; s >= 0; s--) { if (fuels.reduce((a, f) => a + ((zd[f] && zd[f][s]) || 0), 0) > 0) { nReal = s + 1; break; } }
        if (nReal < 1) nReal = N;
        if (!acc[z]) { acc[z] = { fuelTWh: {}, loadSumGW: 0, samples: 0, co2sum: 0, co2n: 0 }; fuels.forEach(f => acc[z].fuelTWh[f] = 0); }
        const a = acc[z]; let dayMeanMW = 0, num = 0, den = 0;
        fuels.forEach(f => {
          const arr = Array.isArray(zd[f]) ? zd[f] : []; let s = 0; for (let k = 0; k < nReal; k++) s += (arr[k] || 0);
          const meanMW = s / nReal;
          a.fuelTWh[f] += meanMW * 24 * stepDays / 1e6; // block energy (TWh)
          dayMeanMW += meanMW; num += meanMW * (META[f] ? META[f].co2 : 0); den += meanMW;
        });
        a.loadSumGW += dayMeanMW / 1000; a.samples++; if (den > 0) { a.co2sum += num / den; a.co2n++; }
      });
    }
    const out = {};
    Object.keys(acc).forEach(z => {
      const a = acc[z]; if (!a.samples) return;
      const totalTWh = fuels.reduce((s, f) => s + a.fuelTWh[f], 0) || 0.001;
      const ren = a.fuelTWh.wind + a.fuelTWh.solar + a.fuelTWh.hydro + a.fuelTWh.biomass;
      const lowC = ren + a.fuelTWh.nuclear;
      const dom = fuels.slice().sort((x, y) => a.fuelTWh[y] - a.fuelTWh[x])[0];
      const p = {}; fuels.forEach(f => p[f] = a.fuelTWh[f]);
      p.totalTWh = totalTWh; p.energyTWh = totalTWh;
      p.renPct = ren / totalTWh * 100; p.fosPct = a.fuelTWh.fossil / totalTWh * 100; p.lowCPct = lowC / totalTWh * 100;
      p.co2 = a.co2n ? a.co2sum / a.co2n : 0; p.dom = dom;
      p.avgLoadGW = a.loadSumGW / a.samples;
      p.dRenY1 = null; p.dCo2Y1 = null; p._real = true; p._samples = a.samples;   // no Y-1 archive yet
      out[z] = p;
    });
    return out;
  }

  // The period data come only from the stored archive (_gmhBuildRealBoardData, cached in _gmhBoardCache). There is
  // no estimate from the live snapshot any more (the owner, 5 Dec. 2026: no invented monthly multipliers, Y-1 gaps or
  // hourly shapes): without archive, the views say so.
  function _gmhKey() {
    const period = window._gmhPeriod || '3M';
    return period === 'custom' ? `custom:${window._gmhRange ? window._gmhRange.from : ''}:${window._gmhRange ? window._gmhRange.to : ''}` : period;
  }
  function _gmhBuildPeriodData() {
    const c = window._gmhBoardCache;
    return (c && c.key === _gmhKey() && c.data) || {};
  }
  const _GMH_NODATA = 'No archived data for this period.';
  function _gmhNoData(host) {
    if (host) host.innerHTML = `<div style="padding:20px;color:var(--tx3);font-family:'JetBrains Mono',monospace;font-size:11px">${_GMH_NODATA}</div>`;
  }

  // ════════════════════════════════════════════════════════════════
  // PUBLIC API · period setter (called from sticky bar)
  // ════════════════════════════════════════════════════════════════
  window.gmhSetPeriod = function (period) {
    window._gmhPeriod = period;
    window._gmhRange = null; // pills and custom range are mutually exclusive (like Prices)
    const fEl = document.getElementById('gmh-date-from'); if (fEl) fEl.value = '';
    const tEl = document.getElementById('gmh-date-to'); if (tEl) tEl.value = '';
    document.querySelectorAll('#gm-gf-hist-period .pk-gf-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.w === period);
    });
    _gmhRenderAll();
  };
  // Custom From/To range (mirrors Prices historical date range)
  window.gmhSetCustomRange = function () {
    const from = document.getElementById('gmh-date-from')?.value;
    const to = document.getElementById('gmh-date-to')?.value;
    if (!from || !to) return;
    if (from > to) return;
    window._gmhRange = { from, to };
    window._gmhPeriod = 'custom';
    document.querySelectorAll('#gm-gf-hist-period .pk-gf-btn').forEach(b => b.classList.remove('active'));
    window._gmHistDate = to; // Stack drill day = range end
    if (window._gmhOpenZone && typeof window._gmhOpenDrill === 'function') window._gmhOpenDrill(window._gmhOpenZone);
    _gmhRenderAll();
  };

  // ── Sortable headers (mirrors Prices historical) ──
  function _gmhSortVal(z, key, pdata) {
    const p = pdata[z] || {};
    const NAMES = window.GM_ZONE_NAMES || window._GMD_ZONE_NAMES || {};
    switch (key) {
      case 'code': return z;
      case 'country': return NAMES[z] || z;
      case 'load': return p.avgLoadGW || 0;
      case 'energy': return p.energyTWh || 0;
      case 'renPct': return p.renPct || 0;
      case 'wind': return p.wind || 0;
      case 'solar': return p.solar || 0;
      case 'fossil': return p.fossil || 0;
      case 'dom': return p.dom || '';
      case 'co2': return p.co2 || 0;
      case 'dRenY1': return p.dRenY1 == null ? -Infinity : p.dRenY1;
      default: return p.avgLoadGW || 0;
    }
  }
  window.gmhSortTable = function (key) {
    const numericDefaultDesc = !(key === 'code' || key === 'country' || key === 'dom');
    if (window._gmhSortKey === key) {
      window._gmhSortDir = window._gmhSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      window._gmhSortKey = key;
      window._gmhSortDir = numericDefaultDesc ? 'desc' : 'asc';
    }
    _gmhRenderBoard();
  };

  // ── Zones filter — same design/behaviour as the Prices zone filter,
  //    historical-owned (state _gmhZoneFilter), no link to Prices or to the daily board. ──
  function _gmhAllBoardZones() {
    return (window._gmhAllZones || []).slice();
  }
  window.gmhApplyZoneFilter = function (set) {
    const all = _gmhAllBoardZones();
    if (!set) window._gmhZoneFilter = null;
    else if (set.size >= all.length) window._gmhZoneFilter = null;
    else window._gmhZoneFilter = set;
    const lbl = document.getElementById('gm-gf-hist-zones-label');
    if (lbl) lbl.textContent = window._gmhZoneFilter ? `${window._gmhZoneFilter.size} / ${all.length} zones` : 'All zones';
    _gmhBuildZoneChips();
    _gmhRenderAll();
  };
  window.gmhToggleZoneChip = function (z) {
    window._gmhZoneTouched = true;
    const all = _gmhAllBoardZones();
    const set = window._gmhZoneFilter ? new Set(window._gmhZoneFilter) : new Set(all);
    if (set.has(z)) set.delete(z); else set.add(z);
    window.gmhApplyZoneFilter(set);
  };
  window.gmhSelectAllZones = function () { window._gmhZoneTouched = true; window.gmhApplyZoneFilter(null); };
  window.gmhClearZones = function () { window._gmhZoneTouched = true; window.gmhApplyZoneFilter(new Set()); };
  window.gmhSelectNeighbours = function () {
    window._gmhZoneTouched = true;
    const all = _gmhAllBoardZones();
    window.gmhApplyZoneFilter(new Set(['FR', 'DE_LU', 'BE', 'NL', 'ES', 'CH', 'IT_NORD', 'GB'].filter(z => all.includes(z))));
  };
  function _gmhBuildZoneChips() {
    const container = document.getElementById('gmh-zone-filter-chips');
    if (!container) return;
    const active = window._gmhZoneFilter;
    const zones = _gmhAllBoardZones().sort((a, b) => a.localeCompare(b));
    const flagOf = z => (window.FLAG_MAP && window.FLAG_MAP[z]) || '';
    const nameOf = z => (window.GM_ZONE_NAMES && window.GM_ZONE_NAMES[z]) || z;
    const checkSvg = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#14D3A9" stroke-width="3" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>';
    container.innerHTML = zones.map(z => {
      const isOn = !active || active.has(z);
      return `<button onclick="gmhToggleZoneChip('${z}')" style="display:flex;align-items:center;gap:5px;width:100%;padding:4px 8px;border-radius:5px;font-size:11px;cursor:pointer;border:none;text-align:left;background:${isOn ? 'rgba(0,212,168,.06)' : 'transparent'};color:${isOn ? '#14D3A9' : 'rgba(255,255,255,.35)'}">
          <span style="width:12px;height:12px;border-radius:2px;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1.5px solid ${isOn ? '#14D3A9' : 'rgba(255,255,255,.15)'};background:${isOn ? 'rgba(0,212,168,.2)' : 'transparent'}">${isOn ? checkSvg : ''}</span>
          <span style="font-size:10px;font-weight:700;font-family:'JetBrains Mono',monospace;color:${isOn ? 'var(--acc)' : 'rgba(255,255,255,.4)'};min-width:56px">${flagOf(z)} ${z}</span>
          <span>${nameOf(z)}</span>
        </button>`;
    }).join('');
  }
  window.gmhToggleZonePanel = function () {
    let panel = document.getElementById('gmh-zone-filter-panel');
    if (panel) { panel.remove(); return; }
    const btn = document.getElementById('gm-gf-hist-zones');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    panel = document.createElement('div'); panel.id = 'gmh-zone-filter-panel';
    panel.style.cssText = `position:fixed;z-index:9999;top:${r.bottom + 6}px;left:${Math.max(8, r.left)}px;background:var(--bg2);border:1px solid var(--bd);border-radius:8px;padding:10px;min-width:300px;max-height:80vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.7)`;
    panel.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span style="font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--tx3)">Filter zones</span>
          <div style="display:flex;gap:4px">
            <button onclick="gmhSelectAllZones()" style="font-size:10px;color:var(--acc);background:rgba(20,211,169,0.12);border:1px solid rgba(0,212,168,.3);border-radius:4px;cursor:pointer;padding:2px 7px;font-weight:600">All</button>
            <button onclick="gmhClearZones()" style="font-size:10px;color:var(--tx3);background:var(--bg3);border:1px solid var(--bd);border-radius:4px;cursor:pointer;padding:2px 7px">None</button>
          </div>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button onclick="gmhSelectNeighbours()" style="font-size:10px;color:#C4A57B;background:rgba(196,165,123,0.15);border:1px solid rgba(196,165,123,0.3);border-radius:4px;cursor:pointer;padding:2px 8px">🇫🇷 Neighbours</button>
        </div>
      </div>
      <div id="gmh-zone-filter-chips" style="display:flex;flex-direction:column;gap:2px"></div>`;
    document.body.appendChild(panel);
    _gmhBuildZoneChips();
    setTimeout(() => { const close = (e) => { if (!panel.contains(e.target) && e.target !== btn && !btn.contains(e.target)) { panel.remove(); document.removeEventListener('click', close); } }; document.addEventListener('click', close); }, 0);
  };

  // ════════════════════════════════════════════════════════════════
  // SECTION 1 · HISTORICAL BOARD render
  // ════════════════════════════════════════════════════════════════
  function _gmhRenderBoard() {
    const period = window._gmhPeriod || '3M';
    const key = _gmhKey();
    // Sort/filter re-renders reuse the cached real aggregation (no refetch)
    if (window._gmhBoardCache && window._gmhBoardCache.key === key) {
      _gmhPaintBoard(window._gmhBoardCache.data, period);
      return;
    }
    const tb = document.getElementById('gmh-table-tbody');
    if (tb) tb.innerHTML = `<tr><td colspan="11" style="text-align:center;color:var(--tx3);padding:20px;font-size:11px">Aggregating archived data…</td></tr>`;
    _gmhBuildRealBoardData(period).then(data => {
      window._gmhBoardCache = { key, data };
      _gmhPaintBoard(data, period);
      _gmhRenderCrossZone();   // the cross-zone section reads the same archive aggregation
    }).catch(() => { if (tb) tb.innerHTML = `<tr><td colspan="11" style="text-align:center;color:var(--tx3);padding:20px;font-size:11px">Could not aggregate archived data</td></tr>`; });
  }
  function _gmhPaintBoard(pdata, period) {
    window._gmhAllZones = Object.keys(pdata); // full list (for the zone filter panel)
    // the site's zone (top bar) filters the board until the zone panel is used: the archive can take
    // longer to aggregate than js/scope.js waits, so the board applies it itself when it first paints
    const sz = window.PKScope && PKScope.zone && PKScope.zone();
    if (sz && !window._gmhZoneTouched && !window._gmhZoneFilter && pdata[sz]) {
      window._gmhZoneFilter = new Set([sz]);
      const lbl = document.getElementById('gm-gf-hist-zones-label');
      if (lbl) lbl.textContent = `1 / ${window._gmhAllZones.length} zones`;
    }
    const zoneFilter = window._gmhZoneFilter || null;
    const zones = window._gmhAllZones.filter(z => !zoneFilter || zoneFilter.has(z));

    // Header dates · "23 Feb 2026 → 25 May 2026"
    const end = _gmhEndDate();
    const start = _gmhStartDate();
    const fmtD = d => d.toLocaleDateString(window.PKI18n && PKI18n.lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    const rangeText = `${fmtD(start)} → ${fmtD(end)} · ENTSO-E A75`;
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setText('gmh-main-header-date', rangeText);
    const periodLbl = period === 'custom' ? 'custom' : period;
    setText('gmh-table-label', `Historical generation mix · period ${periodLbl} · ${zones.length} zones`);
    const rangeLbl = document.getElementById('gm-gf-hist-range-label');
    if (rangeLbl) rangeLbl.textContent = `${fmtD(start)} → ${fmtD(end)}`;

    if (!zones.length) {
      const tb = document.getElementById('gmh-table-tbody');
      if (tb) tb.innerHTML = `<tr><td colspan="11" style="text-align:center;color:var(--tx3);padding:20px;font-size:11px">No archived data for this period. Run the genmix backfill to cover it.</td></tr>`;
      return;
    }

    // ── KPI strip ──
    const fr = pdata['FR'];
    if (fr) {
      setText('gmh-kpi-fr-load', fr.avgLoadGW.toFixed(2));
      const renEl = document.getElementById('gmh-kpi-fr-ren');
      if (renEl) renEl.innerHTML = `<span style="color:${_gmRen(fr.renPct)}">${fr.renPct.toFixed(1)}</span><span class="kpi-unit">%</span>`;
      const co2El = document.getElementById('gmh-kpi-fr-co2');
      if (co2El) co2El.innerHTML = `<span style="color:${_gmCo2(fr.co2)}">${Math.round(fr.co2)}</span><span class="kpi-unit">g/kWh</span>`;
      // Restore the unit span on load
      const loadEl = document.getElementById('gmh-kpi-fr-load');
      if (loadEl && !loadEl.querySelector('.kpi-unit')) loadEl.innerHTML = `${fr.avgLoadGW.toFixed(2)}<span class="kpi-unit">GW</span>`;
      setText('gmh-kpi-fr-load-meta', fr._samples ? `average of ${fr._samples} archived days in ${period}` : `over ${period}`);
      setText('gmh-kpi-fr-ren-meta', fr.dRenY1 == null ? 'no Y-1 archive' : `${fr.dRenY1 >= 0 ? '+' : ''}${fr.dRenY1.toFixed(1)} pts vs Y-1`);
      setText('gmh-kpi-fr-co2-meta', fr.dCo2Y1 == null ? 'no Y-1 archive' : `${fr.dCo2Y1 >= 0 ? '+' : ''}${Math.round(fr.dCo2Y1)} g/kWh vs Y-1`);
    }

    // EU weighted aggregates
    const totalLoad = zones.reduce((s, z) => s + pdata[z].avgLoadGW, 0);
    const totalEnergy = zones.reduce((s, z) => s + pdata[z].energyTWh, 0);
    const wRen = zones.reduce((s, z) => s + pdata[z].renPct * pdata[z].avgLoadGW, 0) / Math.max(totalLoad, 0.001);
    const wCo2 = zones.reduce((s, z) => s + pdata[z].co2 * pdata[z].avgLoadGW, 0) / Math.max(totalLoad, 0.001);
    const euLoadEl = document.getElementById('gmh-kpi-eu-load');
    if (euLoadEl) euLoadEl.innerHTML = `${totalLoad.toFixed(0)}<span class="kpi-unit">GW</span>`;
    const euRenEl = document.getElementById('gmh-kpi-eu-ren');
    if (euRenEl) euRenEl.innerHTML = `<span style="color:${_gmRen(wRen)}">${wRen.toFixed(1)}</span><span class="kpi-unit">%</span>`;
    const euCo2El = document.getElementById('gmh-kpi-eu-co2');
    if (euCo2El) euCo2El.innerHTML = `<span style="color:${_gmCo2(wCo2)}">${Math.round(wCo2)}</span><span class="kpi-unit">g/kWh</span>`;
    setText('gmh-kpi-eu-load-meta', `sum of ${zones.length} zone averages`);
    setText('gmh-kpi-eu-ren-meta', `load-weighted`);
    setText('gmh-kpi-eu-co2-meta', `load-weighted`);
    // no Y-1 archive yet: France against the panel average of the same period (the change first, kpi-tone colours it)
    if (fr) {
      const sgn = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
      if (fr.dRenY1 == null) setText('gmh-kpi-fr-ren-meta', `${sgn(fr.renPct - wRen, 1)} pts vs panel avg`);
      if (fr.dCo2Y1 == null) setText('gmh-kpi-fr-co2-meta', `${sgn(fr.co2 - wCo2, 0)} g vs panel avg`);
    }

    // ── Table rows ──
    const _hsKey = window._gmhSortKey || 'load';
    const _hsStr = (k) => k === 'code' || k === 'country' || k === 'dom';
    const _hsDir = window._gmhSortDir || (_hsStr(_hsKey) ? 'asc' : 'desc');
    const sortedZones = [...zones].sort((a, b) => {
      const va = _gmhSortVal(a, _hsKey, pdata), vb = _gmhSortVal(b, _hsKey, pdata);
      let c = (typeof va === 'string') ? va.localeCompare(vb) : (va - vb);
      return _hsDir === 'asc' ? c : -c;
    });
    const FUEL_META = window.GM_FUEL_META || {};
    const FLAGS = window.FLAG_MAP || {};
    const tbody = document.getElementById('gmh-table-tbody');
    if (!tbody) return;
    const NAMES = window.GM_ZONE_NAMES || window._GMD_ZONE_NAMES || {};
    tbody.innerHTML = sortedZones.map(z => {
      const p = pdata[z];
      const dom = FUEL_META[p.dom] || { color: '#7A93AB', label: p.dom, emoji: '' };
      const flag = FLAGS[z] || '';
      const renColor = _gmRen(p.renPct);
      const co2Color = _gmCo2(p.co2);
      const dRenColor = p.dRenY1 == null ? 'var(--tx3)' : p.dRenY1 > 0 ? '#ED6965' : '#14D3A9';   // rise red, fall green
      return `<tr class="gmh-row" data-zone="${z}" style="cursor:pointer">
        <td style="text-align:left;padding:9px 12px;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;color:var(--tx2)">${flag} ${z}</td>
        <td style="text-align:left;padding:9px 12px;font-size:11px;color:var(--tx3)">${NAMES[z] || z}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:var(--tx);font-weight:600">${p.avgLoadGW.toFixed(2)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:var(--tx2)">${p.energyTWh.toFixed(1)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${renColor};font-weight:600">${p.renPct.toFixed(1)}%</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:var(--tx2)">${p.wind.toFixed(1)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:var(--tx2)">${p.solar.toFixed(1)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${p.fosPct > 30 ? '#ED6965' : 'var(--tx2)'}">${p.fossil.toFixed(1)}</td>
        <td style="text-align:left;padding:9px 12px;font-family:'JetBrains Mono',monospace"><span style="color:${dom.color}">${dom.emoji} ${dom.label}</span></td>
        <td style="text-align:center;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${co2Color};font-weight:600">${Math.round(p.co2)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${dRenColor};font-weight:600">${p.dRenY1 == null ? '–' : (p.dRenY1 >= 0 ? '+' : '') + p.dRenY1.toFixed(1)}</td>
      </tr>`;
    }).join('');

    // Click handlers
    tbody.querySelectorAll('.gmh-row').forEach(tr => {
      tr.addEventListener('click', () => _gmhToggleDrill(tr.dataset.zone));
    });

    // Re-open previously open zone after re-render
    if (window._gmhOpenZone && pdata[window._gmhOpenZone]) {
      _gmhOpenDrill(window._gmhOpenZone);
    }
  }

  // Drill toggle
  function _gmhToggleDrill(zone) {
    if (window._gmhOpenZone === zone) {
      _gmhCloseDrill();
    } else {
      _gmhCloseDrill();
      _gmhOpenDrill(zone);
    }
  }
  window._gmhToggleDrill = _gmhToggleDrill;

  function _gmhCloseDrill() {
    const existing = document.getElementById('gmh-detail-row');
    if (existing) existing.remove();
    document.querySelectorAll('#gmh-table-tbody tr.gmh-row').forEach(r => r.classList.remove('is-open'));
    window._gmhOpenZone = null;
  }
  window._gmhCloseDrill = _gmhCloseDrill;

  function _gmhOpenDrill(zone) {
    const pdata = _gmhBuildPeriodData();
    const p = pdata[zone];
    if (!p) return;

    const tbody = document.getElementById('gmh-table-tbody');
    const row = tbody?.querySelector(`tr.gmh-row[data-zone="${zone}"]`);
    if (!row) return;
    row.classList.add('is-open');
    window._gmhOpenZone = zone;

    const ZONE_NAMES = window.GM_ZONE_NAMES || window._GMD_ZONE_NAMES || {};
    const FLAGS = window.FLAG_MAP || {};
    const country = ZONE_NAMES[zone] || zone;
    const flag = FLAGS[zone] || '';
    const period = window._gmhPeriod;

    const renC = _gmRen(p.renPct);
    // no Y-1 archive: the zone against the panel average of the same period (load-weighted), kpi-tone colours the change
    const pz = Object.values(pdata), pL = pz.reduce((s, x) => s + x.avgLoadGW, 0) || 0.001;
    const panRen = pz.reduce((s, x) => s + x.renPct * x.avgLoadGW, 0) / pL, panCo2 = pz.reduce((s, x) => s + x.co2 * x.avgLoadGW, 0) / pL;
    const sgn = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
    const co2C = _gmCo2(p.co2);

    const detail = document.createElement('tr');
    detail.id = 'gmh-detail-row';
    detail.innerHTML = `
      <td colspan="11" style="padding:0;background:#141a22;border-bottom:2px solid var(--bd2)">
        <div id="gmh-detail-inner" style="padding:14px 16px">

          <div class="pk-section-header">
            <div class="pk-section-header-text">
              <div class="pk-eyebrow">
                Genmix Historical <span class="pk-sep">·</span> ${flag} ${zone} <span class="pk-sep">·</span> Single-zone detail
              </div>
              <div class="pk-section-title">${country}</div>
              <div class="pk-section-subtitle">period ${period} · ${p.energyTWh.toFixed(1)} TWh total · ENTSO-E</div>
            </div>
            <div class="pk-section-header-actions">
              <button class="pk-btn-primary" onclick="event.stopPropagation();gmDrillFullscreen('hist')" title="Fullscreen">⛶ Fullscreen</button>
              <button class="pk-btn-ghost" onclick="event.stopPropagation();_gmhCloseDrill()" title="Close detail">✕ Close</button>
            </div>
          </div>

          <!-- KPI strip 6 cards · zone-specific period aggregates -->
          <div class="kpi-strip" id="gmh-drill-kpi-strip" style="grid-template-columns:repeat(6,1fr);margin-bottom:14px;margin-top:14px">
            <div class="kpi-card" data-good="down">
              <div class="kpi-label">Avg load</div>
              <div class="kpi-value">${p.avgLoadGW.toFixed(2)}<span class="kpi-unit">GW</span></div>
              <div class="kpi-meta">period average</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Energy</div>
              <div class="kpi-value">${p.energyTWh.toFixed(1)}<span class="kpi-unit">TWh</span></div>
              <div class="kpi-meta">over ${period}</div>
            </div>
            <div class="kpi-card" data-good="up" style="border-left-color:${renC}">
              <div class="kpi-label">% Renewable</div>
              <div class="kpi-value" style="color:${renC}">${p.renPct.toFixed(1)}<span class="kpi-unit">%</span></div>
              <div class="kpi-meta">${p.dRenY1 == null ? sgn(p.renPct - panRen, 1) + ' pts vs panel avg' : (p.dRenY1 >= 0 ? '+' : '') + p.dRenY1.toFixed(1) + ' pts vs Y-1'}</div>
            </div>
            <div class="kpi-card" data-good="up" style="border-left-color:#14D3A9">
              <div class="kpi-label">Wind</div>
              <div class="kpi-value">${p.wind.toFixed(1)}<span class="kpi-unit">TWh</span></div>
              <div class="kpi-meta">${(p.wind / p.totalTWh * 100).toFixed(1)}% share</div>
            </div>
            <div class="kpi-card" data-good="up" style="border-left-color:#FBBF24">
              <div class="kpi-label">Solar</div>
              <div class="kpi-value">${p.solar.toFixed(1)}<span class="kpi-unit">TWh</span></div>
              <div class="kpi-meta">${(p.solar / p.totalTWh * 100).toFixed(1)}% share</div>
            </div>
            <div class="kpi-card" data-good="down" style="border-left-color:${co2C}">
              <div class="kpi-label">Avg CO₂</div>
              <div class="kpi-value" style="color:${co2C}">${Math.round(p.co2)}<span class="kpi-unit">g/kWh</span></div>
              <div class="kpi-meta">${p.dCo2Y1 == null ? sgn(p.co2 - panCo2, 0) + ' g vs panel avg' : (p.dCo2Y1 >= 0 ? '+' : '') + Math.round(p.dCo2Y1) + ' g vs Y-1'}</div>
            </div>
          </div>

          <!-- Tabbar 4 sub-tabs -->
          <div class="pk-tabbar" id="gmh-drill-tabs-bar">
            <div class="pk-tabbar-left">
              <div id="gmh-drill-tabs" class="pk-tabbar-tabs"></div>
              <div id="gmh-drill-sub-toggle" class="pk-tabbar-subtoggle"></div>
            </div>
            <div class="pk-tabbar-right">
              <div id="gmh-drill-tab-chips" class="pk-tabbar-chips"></div>
            </div>
          </div>

          <div style="margin:8px 0 10px">
            <div id="gmh-drill-tab-eyebrow" style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;color:#14D3A9;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px"></div>
            <div id="gmh-drill-tab-title" style="font-family:'Inter',sans-serif;font-size:14px;font-weight:600;color:var(--tx);letter-spacing:-0.01em;line-height:1.2"></div>
          </div>

          <div id="gmh-drill-content" style="min-height:320px;margin-bottom:14px"></div>

          <div id="gmh-drill-banner-anchor"></div>

          <details style="margin-top:12px" open>
            <summary style="font-size:11px;font-weight:600;color:var(--tx2);cursor:pointer;letter-spacing:.05em;text-transform:uppercase;user-select:none;padding:6px 0">
              Breakdown table
            </summary>
            <div id="gmh-drill-breakdown" style="margin-top:8px;overflow-x:auto"></div>
          </details>
        </div>
      </td>`;
    row.after(detail);

    // Render initial tab
    _gmhDrillRenderTabs();
    _gmhDrillUpdateTabContext(window._gmhDrillTab);
    _gmhDrillDispatchRender(zone, p);
  }
  window._gmhOpenDrill = _gmhOpenDrill;

  // ════════════════════════════════════════════════════════════════
  // DRILL SUB-TABS
  // ════════════════════════════════════════════════════════════════
  const _GMH_DRILL_VIEWS = [
    { key: 'profile',  label: 'Profile',  icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 8 12 13 14 21 4"/></svg>' },
    { key: 'mix',      label: 'Mix',      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v9l6 3"/></svg>' },
    { key: 'carbon',   label: 'Carbon',   icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18a6 6 0 0 1 12 0"/><path d="M12 6v6"/></svg>' },
    { key: 'seasonal', label: 'Seasonal', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="3" x2="9" y2="21"/></svg>' },
    { key: 'stack',    label: 'Stack',    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 16l4-5 3 3 4-6"/></svg>' },
  ];

  function _gmhDrillRenderTabs() {
    const host = document.getElementById('gmh-drill-tabs');
    if (!host) return;
    const cur = window._gmhDrillTab || 'profile';
    host.innerHTML = _GMH_DRILL_VIEWS.map(v => `
      <button onclick="setGmhDrillTab('${v.key}')" style="display:flex;align-items:center;gap:6px;font-size:11px;padding:6px 12px;border-radius:4px;cursor:pointer;border:none;background:${v.key === cur ? 'var(--bg3)' : 'transparent'};color:${v.key === cur ? 'var(--text)' : 'var(--text3)'};font-family:'Inter',sans-serif;font-weight:500;letter-spacing:.03em;transition:all .15s">
        <span style="display:inline-flex;width:14px;height:14px">${v.icon}</span>${v.label}
      </button>`).join('');
  }

  function _gmhDrillUpdateTabContext(tab) {
    const subToggle = document.getElementById('gmh-drill-sub-toggle');
    if (!subToggle) return;
    const pkPill = window.pkPill || ((opts) => `<button onclick="${opts.onClick}" style="padding:4px 10px;font-size:10px;border-radius:14px;cursor:pointer;background:${opts.active ? 'rgba(20,211,169,0.15)' : 'transparent'};color:${opts.active ? '#14D3A9' : 'var(--tx3)'};border:1px solid ${opts.active ? 'rgba(20,211,169,0.4)' : 'var(--bd)'};font-family:'JetBrains Mono',monospace;font-weight:600">${opts.label}</button>`);

    let html = '';
    let label = '';

    if (tab === 'mix') {
      label = 'Mode';
      const modes = [
        { id: 'donut', label: 'Donut' },
        { id: 'bar', label: 'Stacked bar' },
        { id: 'treemap', label: 'Treemap' },
      ];
      const cur = window._gmhDrillMixMode || 'donut';
      html = modes.map(m => pkPill({ label: m.label, active: m.id === cur, onClick: `setGmhDrillMixMode('${m.id}')` })).join('');
    } else if (tab === 'carbon') {
      label = 'Compare';
      const modes = [
        { id: 'y-1', label: 'vs Y-1' },
        { id: 'lin', label: 'Linear trend' },
        { id: 'none', label: 'No overlay' },
      ];
      const cur = window._gmhDrillCarbonCmp || 'y-1';
      html = modes.map(m => pkPill({ label: m.label, active: m.id === cur, onClick: `setGmhDrillCarbonCmp('${m.id}')` })).join('');
    }

    if (html) {
      subToggle.innerHTML = `<span style="font-size:9px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em;font-weight:600;font-family:'JetBrains Mono',monospace;margin-right:4px">${label}</span>${html}`;
      subToggle.style.display = 'inline-flex';
    } else {
      subToggle.innerHTML = '';
      subToggle.style.display = 'none';
    }
  }

  function _gmhDrillSetTitle(tab, zone, period) {
    const eb = document.getElementById('gmh-drill-tab-eyebrow');
    const tt = document.getElementById('gmh-drill-tab-title');
    if (!tt) return;
    const viewLbl = (_GMH_DRILL_VIEWS.find(v => v.key === tab) || {}).label;
    const titles = {
      profile:  `Daily-average load over period ${period}`,
      mix:      `Period-aggregated fuel mix · ${(window._gmhDrillMixMode || 'donut').toUpperCase()}`,
      carbon:   `Daily-average CO₂ intensity over period ${period}`,
      seasonal: `Seasonal pattern · weekly heatmap (day × hour-of-day)`,
      stack:    `24h production stack · by technology`,
    };
    if (eb) eb.textContent = `${zone} · ${viewLbl} · ${period}`;
    tt.textContent = titles[tab] || titles.profile;
  }

  window.setGmhDrillTab = function (tab) {
    window._gmhDrillTab = tab;
    _gmhDrillRenderTabs();
    _gmhDrillUpdateTabContext(tab);
    const pdata = _gmhBuildPeriodData();
    const p = pdata[window._gmhOpenZone];
    if (p) _gmhDrillDispatchRender(window._gmhOpenZone, p);
  };
  window.setGmhDrillMixMode = function (m) {
    window._gmhDrillMixMode = m;
    _gmhDrillUpdateTabContext('mix');
    const pdata = _gmhBuildPeriodData();
    const p = pdata[window._gmhOpenZone];
    if (p) _gmhDrillDispatchRender(window._gmhOpenZone, p);
  };
  window.setGmhDrillCarbonCmp = function (c) {
    window._gmhDrillCarbonCmp = c;
    _gmhDrillUpdateTabContext('carbon');
    const pdata = _gmhBuildPeriodData();
    const p = pdata[window._gmhOpenZone];
    if (p) _gmhDrillDispatchRender(window._gmhOpenZone, p);
  };

  function _gmhDrillDispatchRender(zone, p) {
    const tab = window._gmhDrillTab || 'profile';
    const period = window._gmhPeriod;
    _gmhDrillSetTitle(tab, zone, period);
    // Stack tab → eCO2mix-style production stack for the selected historical day
    if (tab === 'stack') {
      const c = document.getElementById('gmh-drill-content');
      if (c) c.innerHTML = '<div style="color:var(--tx3);font-family:\'JetBrains Mono\',monospace;font-size:11px;padding:14px">Loading stack…</div>';
      if (typeof window.renderGenMixStack === 'function') window.renderGenMixStack('gmh-drill-content', zone, window._gmHistDate || null);
      const b = document.getElementById('gmh-drill-banner-anchor'); if (b) b.innerHTML = '';
      return;
    }
    if (!p) return;
    if (tab === 'mix' || tab === 'carbon' || tab === 'seasonal') {
      const host = document.getElementById('gmh-drill-content');
      if (host) host.innerHTML = '<div style="color:var(--tx3);font-family:\'JetBrains Mono\',monospace;font-size:11px;padding:14px">Aggregating real data for the period…</div>';
      const banner = document.getElementById('gmh-drill-banner-anchor');
      const none = () => { _gmhNoData(host); const bh = document.getElementById('gmh-drill-breakdown'); if (bh) bh.innerHTML = ''; if (banner) banner.innerHTML = ''; };
      _gmhBuildRealAgg(zone, period).then(real => {
        if (!real || !(real._samples > 0)) { none(); return; }   // no archive: say so, never an estimate
        if (tab === 'mix') _gmhDrillRenderMix(zone, real);
        else if (tab === 'carbon') _gmhDrillRenderCarbon(zone, real);
        else _gmhDrillRenderSeasonal(zone, real);
        if (banner) banner.innerHTML = _gmhDrillBuildBanner(tab, zone, real);
      }).catch(none);
      return;
    }
    _gmhDrillRenderProfile(zone, p);   // its banner is written once the archive series is read
  }

  // Real period aggregation from the stored archive (bounded ≤60 sampled days).
  // Returns a `p`-shaped object (per-fuel TWh, shares, co2, dailySeries, seasonalCells).
  async function _gmhBuildRealAgg(zone, period) {
    const D = _gmhDays(period) || 4170;
    let stepDays = (D <= 31) ? 1 : (D <= 210 ? 7 : 30);
    let count = Math.ceil(D / stepDays);
    if (count > 60) { stepDays = Math.ceil(D / 60); count = Math.ceil(D / stepDays); }
    const fuels = (typeof GM_STACK_FUELS !== 'undefined') ? GM_STACK_FUELS : ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
    const META = window.GM_FUEL_META || {};
    const today = new Date();
    const start = new Date(today.getTime()); start.setDate(start.getDate() - D);
    const fmt = (typeof _gmFmtDate === 'function') ? _gmFmtDate : (d => d.toISOString().slice(0, 10));
    const fuelTWh = {}; fuels.forEach(f => fuelTWh[f] = 0);
    const dailySeries = { date: [], co2: [] };
    const seas = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ s: 0, n: 0 })));
    let samples = 0, loadSumGW = 0;
    for (let i = 0; i < count; i++) {
      const dt = new Date(start.getTime()); dt.setDate(dt.getDate() + i * stepDays + Math.floor(stepDays / 2));
      if (dt > today) break;
      const ds = fmt(dt);
      const j = (typeof _gmFetchDaily === 'function') ? await _gmFetchDaily(ds) : null;
      const zd = j && j.zones && j.zones[zone];
      if (!zd || (typeof _gmHasArrays === 'function' && !_gmHasArrays(zd))) continue;
      const N = Math.max.apply(null, fuels.map(f => Array.isArray(zd[f]) ? zd[f].length : 0).concat([1]));
      let nReal = 0; for (let s = N - 1; s >= 0; s--) { if (fuels.reduce((a, f) => a + ((zd[f] && zd[f][s]) || 0), 0) > 0) { nReal = s + 1; break; } }
      if (nReal < 1) nReal = N;
      let dayMeanMW = 0, num = 0, den = 0;
      fuels.forEach(f => {
        const arr = Array.isArray(zd[f]) ? zd[f] : []; let s = 0; for (let k = 0; k < nReal; k++) s += (arr[k] || 0);
        const meanMW = s / nReal;
        fuelTWh[f] += meanMW * 24 * stepDays / 1e6; // block energy (TWh)
        dayMeanMW += meanMW; num += meanMW * (META[f] ? META[f].co2 : 0); den += meanMW;
      });
      dailySeries.date.push(dt.toLocaleDateString(window.PKI18n && PKI18n.lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: 'short', year: stepDays >= 28 ? '2-digit' : undefined }));
      dailySeries.co2.push(den > 0 ? num / den : 0);
      loadSumGW += dayMeanMW / 1000; samples++;
      const dow = (dt.getDay() + 6) % 7; // Mon = 0
      for (let s = 0; s < nReal; s++) { const hour = Math.floor(s / N * 24); const tot = fuels.reduce((a, f) => a + ((zd[f] && zd[f][s]) || 0), 0); seas[dow][hour].s += tot / 1000; seas[dow][hour].n++; }
    }
    const totalTWh = fuels.reduce((a, f) => a + fuelTWh[f], 0) || 0.001;
    const ren = fuelTWh.wind + fuelTWh.solar + fuelTWh.hydro + fuelTWh.biomass;
    const lowC = ren + fuelTWh.nuclear;
    const dom = fuels.slice().sort((a, b) => fuelTWh[b] - fuelTWh[a])[0];
    const avgCo2 = dailySeries.co2.length ? dailySeries.co2.reduce((a, b) => a + b, 0) / dailySeries.co2.length : 0;
    const p = {};
    fuels.forEach(f => p[f] = fuelTWh[f]);
    p.totalTWh = totalTWh;
    p.renPct = ren / totalTWh * 100; p.fosPct = fuelTWh.fossil / totalTWh * 100; p.lowCPct = lowC / totalTWh * 100;
    p.co2 = avgCo2; p.dom = dom;
    p.avgLoadGW = samples ? loadSumGW / samples : 0;
    p.dailySeries = dailySeries;
    p.seasonalCells = seas.map(row => row.map(c => (c.n ? c.s / c.n : 0)));
    p.dCo2Y1 = null;
    p._real = true; p._samples = samples;
    return p;
  }

  // ──── DRILL VIEWS ────

  // Real period profile: average daily generation (GW) sampled at an adaptive
  // step across the stored archive. Bounded fetches (≤ 60 buckets).
  async function _gmhBuildRealProfile(zone, period, step) {
    const D = _gmhDays(period) || 4170;
    let stepDays;
    if (step === 'D') stepDays = 1;
    else if (step === 'W') stepDays = 7;
    else if (step === 'M') stepDays = 30;
    else stepDays = (D <= 31) ? 1 : (D <= 210 ? 7 : 30); // auto
    let count = Math.ceil(D / stepDays);
    if (count > 60) { stepDays = Math.ceil(D / 60); count = Math.ceil(D / stepDays); }

    const fuels = (typeof GM_STACK_FUELS !== 'undefined') ? GM_STACK_FUELS : ['nuclear','hydro','biomass','wind','solar','fossil','other'];
    const today = new Date();
    const start = new Date(today.getTime()); start.setDate(start.getDate() - D);
    const fmt = (typeof _gmFmtDate === 'function') ? _gmFmtDate : (d => d.toISOString().slice(0, 10));
    const monthLbl = stepDays >= 28;

    const labels = [], load = [];
    for (let i = 0; i < count; i++) {
      const dt = new Date(start.getTime()); dt.setDate(dt.getDate() + i * stepDays + Math.floor(stepDays / 2));
      if (dt > today) break;
      const ds = fmt(dt);
      const j = (typeof _gmFetchDaily === 'function') ? await _gmFetchDaily(ds) : null;
      const zd = j && j.zones && j.zones[zone];
      if (!zd || (typeof _gmHasArrays === 'function' && !_gmHasArrays(zd))) continue;
      const N = Math.max.apply(null, fuels.map(f => Array.isArray(zd[f]) ? zd[f].length : 0).concat([1]));
      let sum = 0;
      for (let s = 0; s < N; s++) sum += fuels.reduce((a, f) => a + ((Array.isArray(zd[f]) ? zd[f][s] : 0) || 0), 0);
      load.push(sum / N / 1000); // mean slot total → GW
      const _gmhLoc = window.PKI18n && PKI18n.lang === 'en' ? 'en-GB' : 'fr-FR';
      labels.push(monthLbl ? dt.toLocaleDateString(_gmhLoc, { month: 'short', year: '2-digit' }) : dt.toLocaleDateString(_gmhLoc, { day: '2-digit', month: 'short' }));
    }
    const stepLbl = stepDays === 1 ? 'day' : (stepDays === 7 ? 'week' : (stepDays >= 28 ? 'month' : stepDays + 'd'));
    return { labels, load, stepLbl };
  }

  window.gmhSetProfileStep = function (step) {
    window._gmhProfileStep = step;
    const z = window._gmhOpenZone; if (!z) return;
    const p = _gmhBuildPeriodData()[z];
    _gmhDrillRenderProfile(z, p);
  };

  async function _gmhDrillRenderProfile(zone, p) {
    const host = document.getElementById('gmh-drill-content');
    const breakHost = document.getElementById('gmh-drill-breakdown');
    if (!host) return;

    const step = window._gmhProfileStep || 'auto';
    const pill = (k, lbl) => `<button onclick="gmhSetProfileStep('${k}')" style="font-size:10px;padding:3px 9px;border-radius:4px;cursor:pointer;border:1px solid ${step===k?'rgba(20,211,169,0.4)':'var(--bd)'};background:${step===k?'rgba(20,211,169,0.15)':'transparent'};color:${step===k?'#14D3A9':'var(--tx3)'};font-family:'JetBrains Mono',monospace;font-weight:600">${lbl}</button>`;
    host.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:5px;margin-bottom:8px">
        <span style="font-size:9px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em;font-weight:600;font-family:'JetBrains Mono',monospace;margin-right:2px">Pas</span>
        ${pill('auto','Auto')}${pill('D','Day')}${pill('W','Week')}${pill('M','Month')}
      </div>
      <div style="position:relative;width:100%;height:300px">
        <canvas id="gmh-drill-profile-canvas" style="width:100%;height:100%;display:block"></canvas>
        <div id="gmh-prof-loading" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--tx3);font-family:'JetBrains Mono',monospace;font-size:11px">Aggregating the archive…</div>
      </div>`;

    const series = await _gmhBuildRealProfile(zone, window._gmhPeriod, step);
    const loadEl = document.getElementById('gmh-prof-loading'); if (loadEl) loadEl.remove();
    const labels = series.labels;
    const data = series.load;
    const bannerEl = document.getElementById('gmh-drill-banner-anchor');
    if (!data.length) {
      _gmhNoData(host.querySelector('div[style*="height:300px"]'));
      if (breakHost) breakHost.innerHTML = ''; if (bannerEl) bannerEl.innerHTML = '';
      return;
    }
    if (bannerEl) bannerEl.innerHTML = _gmhDrillBuildBanner('profile', zone, { dailySeries: { load: data }, avgLoadGW: data.reduce((a, b) => a + b, 0) / data.length });

    const canvas = document.getElementById('gmh-drill-profile-canvas');
    if (window._gmhDrillProfileChart) { try { window._gmhDrillProfileChart.destroy(); } catch (_) {} }
    window._gmhDrillProfileChart = new Chart(canvas, {
      type: 'line',
      data: { labels, datasets: [{
        label: 'Daily avg load',
        data,
        borderColor: '#FBBF24', backgroundColor: 'rgba(251,191,36,0.10)',
        borderWidth: 2, fill: true, tension: 0, pointRadius: 0, pointHoverRadius: 4,
      }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          zoom: (typeof GM_ZOOM_OPTS !== 'undefined') ? GM_ZOOM_OPTS : undefined,
          tooltip: {
            backgroundColor: '#0A1018', titleColor: '#fff', bodyColor: '#B8C9D9',
            borderColor: '#1A2533', borderWidth: 1, padding: 8,
            titleFont: { family: 'JetBrains Mono', size: 10 },
            bodyFont: { family: 'JetBrains Mono', size: 10 },
            callbacks: { label: ctx => `Daily avg: ${ctx.parsed.y.toFixed(2)} GW` },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 },
          },
          y: {
            beginAtZero: false, grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 } },
            title: { display: true, text: 'Daily avg load · GW', color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9, weight: '600' } },
          },
        },
      },
    });
    if (typeof _gmZoomify === 'function') _gmZoomify(window._gmhDrillProfileChart, 'gmh-drill-profile-canvas');
    if (typeof addFullscreen === 'function') addFullscreen('gmh-drill-profile-canvas');

    // Breakdown
    if (breakHost) {
      const max = Math.max(...data);
      const min = Math.min(...data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const stdev = Math.sqrt(data.reduce((s, v) => s + (v - avg) ** 2, 0) / data.length);
      const idxMax = data.indexOf(max);
      const idxMin = data.indexOf(min);
      const cell = (txt, opts = {}) => `<td style="padding:9px 12px;${opts.right ? 'text-align:right;' : ''}font-family:'JetBrains Mono',monospace;color:${opts.color || 'var(--tx)'};${opts.dim ? 'color:var(--tx3);' : ''}">${txt}</td>`;
      const row = (label, val, unit, note, color) => `<tr style="border-top:1px solid var(--bd)">${cell(label)}${cell(val, { right: true, color })}${cell(unit, { right: true, dim: true })}${cell(note, { dim: true })}</tr>`;
      breakHost.innerHTML = `
        <table style="width:100%;border-collapse:collapse;font-size:11px">
          <thead><tr>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Metric</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Value</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Unit</th>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Note</th>
          </tr></thead>
          <tbody>
            ${row('Period avg',  avg.toFixed(2),    'GW',  'simple mean')}
            ${row('Period max',  max.toFixed(2),    'GW',  `on ${labels[idxMax]}`, '#14D3A9')}
            ${row('Period min',  min.toFixed(2),    'GW',  `on ${labels[idxMin]}`, '#ED6965')}
            ${row('Std dev',     stdev.toFixed(2),  'GW',  'day-over-day variability')}
            ${row('CV',          (stdev / avg * 100).toFixed(1), '%', 'σ / mean · stability')}
          </tbody>
        </table>`;
    }
  }

  function _gmhDrillRenderMix(zone, p) {
    const host = document.getElementById('gmh-drill-content');
    const breakHost = document.getElementById('gmh-drill-breakdown');
    if (!host) return;
    const mode = window._gmhDrillMixMode || 'donut';
    const FUEL_META = window.GM_FUEL_META || {};

    // Build a mix-style object with TWh values
    const STACK = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
    const totalTWh = p.totalTWh || 0.001;
    const mixObj = {};
    STACK.forEach(f => { mixObj[f] = (p[f] || 0) * 1000; }); // TWh → GWh for compat
    mixObj.total = totalTWh * 1000;

    host.innerHTML = `
      <div style="display:flex;gap:16px;align-items:stretch;flex-wrap:wrap">
        <div style="flex:1 1 55%;min-width:280px;position:relative;height:340px">
          <canvas id="gmh-drill-mix-canvas" style="width:100%;height:100%;display:block"></canvas>
          <div id="gmh-drill-mix-treemap" style="position:absolute;inset:0;display:none"></div>
        </div>
        <div style="flex:1 1 38%;min-width:240px;align-self:center" id="gmh-drill-mix-table"></div>
      </div>`;

    // Reuse existing renderers from genmix.js (they accept the same mix/st shape)
    const fakeSt = {
      total: mixObj.total,
      renPct: p.renPct, lowCPct: p.lowCPct, fosPct: p.fosPct, co2: p.co2,
      dom: p.dom,
      ren: p.wind + p.solar + p.hydro + p.biomass,
      nuc: p.nuclear, fos: p.fossil,
    };

    if (mode === 'donut' && typeof window._gmBuildDonut === 'function') {
      window._gmBuildDonut(mixObj, fakeSt, 'gmh-drill-mix-canvas', false);
    } else if (mode === 'bar' && typeof window._gmBuildBar === 'function') {
      window._gmBuildBar(mixObj, fakeSt, 'gmh-drill-mix-canvas', false);
    } else if (mode === 'treemap') {
      document.getElementById('gmh-drill-mix-canvas').style.display = 'none';
      const tHost = document.getElementById('gmh-drill-mix-treemap');
      tHost.style.display = 'block';
      _gmhMixTreemap(tHost, mixObj);
    }

    // Breakdown beside the chart · per-fuel TWh / avg GW / share / CO2
    const tableHost = document.getElementById('gmh-drill-mix-table');
    if (tableHost) {
      const days = _gmhDays(window._gmhPeriod) || 91;
      const rows = STACK.map(f => {
        const twh = p[f] || 0;
        if (twh < 0.01) return '';
        const meta = FUEL_META[f] || { color: '#7A93AB', label: f, emoji: '', co2: 0 };
        const share = (twh / totalTWh) * 100;
        const avgGW = (twh * 1000) / (days * 24);
        return `<tr style="border-top:1px solid var(--bd)">
          <td style="padding:9px 12px;font-family:'JetBrains Mono',monospace"><span style="color:${meta.color}">${meta.emoji} ${meta.label}</span></td>
          <td style="padding:9px 12px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx)">${twh.toFixed(2)}</td>
          <td style="padding:9px 12px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx2)">${avgGW.toFixed(2)}</td>
          <td style="padding:9px 12px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx2)">${share.toFixed(1)}%</td>
          <td style="padding:9px 12px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx3)">${meta.co2 || '--'}</td>
        </tr>`;
      }).filter(Boolean).join('');
      tableHost.innerHTML = `
        <table style="width:100%;border-collapse:collapse;font-size:11px">
          <thead><tr>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Source</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">TWh</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Avg GW</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">% Share</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">g CO₂/kWh</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    }
    if (breakHost) breakHost.innerHTML = '';
  }

  function _gmhMixTreemap(host, mix) {
    const STACK = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
    const FUEL_META = window.GM_FUEL_META || {};
    const items = STACK.map(f => ({ key: f, v: mix[f] || 0, color: FUEL_META[f]?.color, label: FUEL_META[f]?.label || f }))
      .filter(it => it.v > 0)
      .sort((a, b) => b.v - a.v);
    if (!items.length) { host.innerHTML = ''; return; }
    const total = items.reduce((s, it) => s + it.v, 0) || 1;
    const leading = items[0];
    const rest = items.slice(1);
    const restTotal = rest.reduce((s, it) => s + it.v, 0) || 1;

    host.innerHTML = `
      <div style="display:flex;gap:4px;width:100%;height:100%">
        <div style="flex:${leading.v / total};background:${leading.color};display:flex;align-items:center;justify-content:center;padding:10px;border-radius:6px">
          <div style="text-align:center;color:#0A1018">
            <div style="font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;letter-spacing:.04em;opacity:.85">${leading.label}</div>
            <div style="font-family:'JetBrains Mono',monospace;font-size:24px;font-weight:700;margin-top:4px">${(leading.v / total * 100).toFixed(1)}%</div>
          </div>
        </div>
        <div style="flex:${restTotal / total};display:flex;flex-direction:column;gap:4px">
          ${rest.map(it => `
            <div style="flex:${it.v / restTotal};background:${it.color};display:flex;align-items:center;justify-content:center;padding:6px;border-radius:6px">
              <div style="text-align:center;color:#0A1018">
                <div style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;opacity:.85">${it.label}</div>
                <div style="font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:700">${(it.v / total * 100).toFixed(1)}%</div>
              </div>
            </div>`).join('')}
        </div>
      </div>`;
  }

  function _gmhDrillRenderCarbon(zone, p) {
    const host = document.getElementById('gmh-drill-content');
    const breakHost = document.getElementById('gmh-drill-breakdown');
    if (!host) return;
    const cmp = window._gmhDrillCarbonCmp || 'y-1';

    host.innerHTML = `
      <div style="position:relative;width:100%;height:300px">
        <canvas id="gmh-drill-carbon-canvas" style="width:100%;height:100%;display:block"></canvas>
      </div>`;

    const labels = p.dailySeries.date;
    const data = p.dailySeries.co2;

    let overlayData = null;
    let overlayLabel = '';
    if (cmp === 'lin' || cmp === 'y-1') {   // no Y-1 archive: the trend of the period, never a shifted copy of it
      // Linear regression
      const n = data.length;
      const xs = Array.from({ length: n }, (_, i) => i);
      const xMean = (n - 1) / 2;
      const yMean = data.reduce((a, b) => a + b, 0) / n;
      let num = 0, den = 0;
      for (let i = 0; i < n; i++) { num += (xs[i] - xMean) * (data[i] - yMean); den += (xs[i] - xMean) ** 2; }
      const slope = den > 0 ? num / den : 0;
      const intercept = yMean - slope * xMean;
      overlayData = xs.map(x => intercept + slope * x);
      overlayLabel = 'Linear trend';
    }

    const datasets = [{
      label: 'Daily avg', data,
      borderColor: '#FBBF24', backgroundColor: 'rgba(251,191,36,0.10)',
      borderWidth: 2, fill: true, tension: 0, pointRadius: 0, pointHoverRadius: 4,
    }];
    if (overlayData) {
      datasets.push({
        label: overlayLabel, data: overlayData,
        borderColor: '#7A93AB', backgroundColor: 'transparent',
        borderWidth: 1.5, borderDash: [4, 3], fill: false, tension: 0, pointRadius: 0,
      });
    }

    const canvas = document.getElementById('gmh-drill-carbon-canvas');
    if (window._gmhDrillCarbonChart) { try { window._gmhDrillCarbonChart.destroy(); } catch (_) {} }
    window._gmhDrillCarbonChart = new Chart(canvas, {
      type: 'line', data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: true, position: 'top', align: 'end',
            labels: { color: '#4A6280', font: { size: 10, family: 'JetBrains Mono' }, boxWidth: 16, usePointStyle: true, pointStyle: 'line' } },
          zoom: (typeof GM_ZOOM_OPTS !== 'undefined') ? GM_ZOOM_OPTS : undefined,
          tooltip: {
            backgroundColor: '#0A1018', titleColor: '#fff', bodyColor: '#B8C9D9',
            borderColor: '#1A2533', borderWidth: 1, padding: 8,
            titleFont: { family: 'JetBrains Mono', size: 10 },
            bodyFont: { family: 'JetBrains Mono', size: 10 },
            callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(0)} g/kWh` },
          },
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } },
          y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 } },
            title: { display: true, text: 'g CO₂ / kWh', color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9, weight: '600' } } },
        },
      },
    });
    if (typeof _gmZoomify === 'function') _gmZoomify(window._gmhDrillCarbonChart, 'gmh-drill-carbon-canvas');
    if (typeof addFullscreen === 'function') addFullscreen('gmh-drill-carbon-canvas');

    if (breakHost) {
      const STACK = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
      const FUEL_META = window.GM_FUEL_META || {};
      const max = Math.max(...data); const min = Math.min(...data); const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const cleanDays = data.filter(v => v < 50).length;
      const dirtyDays = data.filter(v => v > 300).length;
      const cell = (txt, opts = {}) => `<td style="padding:9px 12px;${opts.right ? 'text-align:right;' : ''}font-family:'JetBrains Mono',monospace;color:${opts.color || 'var(--tx)'};${opts.dim ? 'color:var(--tx3);' : ''}">${txt}</td>`;
      const row = (label, val, unit, note, color) => `<tr style="border-top:1px solid var(--bd)">${cell(label)}${cell(val, { right: true, color })}${cell(unit, { right: true, dim: true })}${cell(note, { dim: true })}</tr>`;
      breakHost.innerHTML = `
        <table style="width:100%;border-collapse:collapse;font-size:11px">
          <thead><tr>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Metric</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Value</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Unit</th>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Note</th>
          </tr></thead>
          <tbody>
            ${row('Period avg', Math.round(avg), 'g/kWh', '24h weighted average')}
            ${row('Period min', Math.round(min), 'g/kWh', 'cleanest day', '#14D3A9')}
            ${row('Period max', Math.round(max), 'g/kWh', 'dirtiest day', '#ED6965')}
            ${row('vs Y-1', p.dCo2Y1 == null ? '–' : `${p.dCo2Y1 >= 0 ? '+' : ''}${Math.round(p.dCo2Y1)}`, 'g/kWh', p.dCo2Y1 == null ? 'no Y-1 archive' : p.dCo2Y1 < 0 ? 'cleaner YoY' : 'dirtier YoY', p.dCo2Y1 == null ? null : p.dCo2Y1 > 0 ? '#ED6965' : '#14D3A9')}
            ${row('Clean days', cleanDays, 'days', '<50 g/kWh in period')}
            ${row('Dirty days', dirtyDays, 'days', '>300 g/kWh in period')}
          </tbody>
        </table>
        <div style="margin-top:14px;border-top:1px solid var(--bd);padding-top:12px">
          <div style="font-family:'JetBrains Mono',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:var(--tx3);font-weight:600;margin-bottom:8px">Calculation assumptions</div>
          <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--tx2);line-height:1.6;margin-bottom:10px">
            <span style="color:var(--tx)">CI = Σ<sub>f</sub> [ generation<sub>f</sub> × FE<sub>f</sub> ] / Σ<sub>f</sub> generation<sub>f</sub></span><br>
            <span style="color:var(--tx3)">Attributional average, life-cycle scope. Aggregated over the selected period.</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px">
            <thead><tr>
              <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600">Technology</th>
              <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600">FE (g CO₂eq/kWh)</th>
              <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600">Data</th>
            </tr></thead>
            <tbody>
              ${STACK.map(f => { const m = FUEL_META[f] || { color: '#7A93AB', label: f, emoji: '', co2: 0 }; return `<tr style="border-top:1px solid var(--bd)">
                <td style="padding:9px 12px;font-family:'JetBrains Mono',monospace"><span style="color:${m.color}">${m.emoji} ${m.label}</span></td>
                <td style="padding:9px 12px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx)">${m.co2}</td>
                <td style="padding:9px 12px;font-family:'JetBrains Mono',monospace;color:var(--tx3)">ENTSO-E A75</td>
              </tr>`; }).join('')}
            </tbody>
          </table>
          <div style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--tx3);line-height:1.6">
            <span style="color:var(--tx2)">Sources:</span> generation = ENTSO-E Transparency (A75), PowerKlock archive. Emission factors = ADEME / IPCC (life-cycle medians). "Fossil" = gas/coal average, ENTSO-E.
          </div>
        </div>`;
    }
  }

  function _gmhDrillRenderSeasonal(zone, p) {
    const host = document.getElementById('gmh-drill-content');
    const breakHost = document.getElementById('gmh-drill-breakdown');
    if (!host) return;

    // Day-of-week × hour-of-day heatmap of the average generation read in the archive (no archive: no heatmap)
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const HOURS = Array.from({ length: 24 }, (_, h) => h);
    if (!(p.seasonalCells && p.seasonalCells.length === 7 && p.seasonalCells.some(r => r.some(v => v > 0)))) {
      _gmhNoData(host); if (breakHost) breakHost.innerHTML = ''; return;
    }
    const cells = p.seasonalCells;
    const vMin = Math.min(...cells.flat()); const vMax = Math.max(...cells.flat());

    const colorAt = (v) => {
      const t = (v - vMin) / Math.max(vMax - vMin, 0.001);
      // Cool-to-warm: navy → cyan → amber
      const r = Math.round(20 + t * 235); const g = Math.round(80 + t * 100); const b = Math.round(170 - t * 130);
      return `rgb(${r},${g},${b})`;
    };

    let html = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:10px;font-family:'JetBrains Mono',monospace"><thead><tr><th style="padding:10px 12px;text-align:left;color:var(--tx3)">Day</th>`;
    HOURS.forEach(h => { html += `<th style="padding:4px 2px;color:var(--tx3);font-weight:500">${String(h).padStart(2, '0')}</th>`; });
    html += `</tr></thead><tbody>`;
    DAYS.forEach((d, di) => {
      html += `<tr><td style="padding:9px 12px;color:var(--tx2);font-weight:600">${d}</td>`;
      HOURS.forEach((h, hi) => {
        const v = cells[di][hi];
        const bg = colorAt(v);
        html += `<td style="padding:4px 2px;text-align:center;background:${bg};color:#0A1018;font-weight:600;font-size:9px" title="${d} ${String(h).padStart(2, '0')}:00 · ${v.toFixed(1)} GW">${v.toFixed(0)}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table></div>`;
    html += `<div style="margin-top:10px;font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--tx3);line-height:1.5">Cell colour ∝ avg generation (GW). Cooler = lower, warmer = higher. Source: ENTSO-E A75, stored every day.</div>`;
    host.innerHTML = html;

    if (breakHost) {
      const peakD = cells.map(row => Math.max(...row));
      const offD = cells.map(row => Math.min(...row));
      const cell = (txt, opts = {}) => `<td style="padding:9px 12px;${opts.right ? 'text-align:right;' : ''}font-family:'JetBrains Mono',monospace;color:${opts.color || 'var(--tx)'};${opts.dim ? 'color:var(--tx3);' : ''}">${txt}</td>`;
      const rows = DAYS.map((d, i) => `<tr style="border-top:1px solid var(--bd)">${cell(d)}${cell(peakD[i].toFixed(2), { right: true })}${cell(offD[i].toFixed(2), { right: true })}${cell((peakD[i] - offD[i]).toFixed(2), { right: true, color: '#FBBF24' })}${cell(((peakD[i] - offD[i]) / peakD[i] * 100).toFixed(1) + '%', { right: true, dim: true })}</tr>`).join('');
      breakHost.innerHTML = `
        <table style="width:100%;border-collapse:collapse;font-size:11px">
          <thead><tr>
            <th style="padding:10px 12px;text-align:left;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Day</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Peak GW</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Off-peak GW</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Spread GW</th>
            <th style="padding:10px 12px;text-align:right;color:var(--tx3);font-weight:600;border-bottom:1px solid var(--bd)">Spread %</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    }
  }

  // ─── Drill banner per tab ───
  function _gmhDrillBuildBanner(tab, zone, p) {
    const builder = window._gmBuildMarketBanner;
    if (typeof builder !== 'function') return '';
    // written in the page's language (_gmT, js/genmix.js): what the data shows, never what to do
    const T = window._gmT, N = window._gmN, SG = window._gmSigned;
    const country = window._gmZoneName(zone);
    const period = window._gmPeriodName(window._gmhPeriod);
    const W = t => `<strong style="color:#fff">${t}</strong>`;

    if (tab === 'profile') {
      const max = Math.max(...p.dailySeries.load);
      const min = Math.min(...p.dailySeries.load);
      const avg = p.avgLoadGW;
      const spread = max - min;
      const line1 = T(`${country} · over ${period} · average load ${W(N(avg, 2) + ' GW')}, from ${W(N(min, 1) + ' to ' + N(max, 1) + ' GW')} day to day (gap ${N(spread, 1)} GW).`,
        `${country} · sur ${period} · consommation moyenne ${W(N(avg, 2) + ' GW')}, de ${W(N(min, 1) + ' à ' + N(max, 1) + ' GW')} selon les jours (écart ${N(spread, 1)} GW).`);
      let verdict = '';
      if (spread / avg > 0.3) verdict = T(`Wide swing in daily load: the season and the weather move demand a lot over the period.`, `Forte amplitude de la consommation journalière : la saison et la météo la font beaucoup varier sur la période.`);
      else if (spread / avg < 0.15) verdict = T(`Stable daily load, little moved by the season or the weather.`, `Consommation journalière stable, peu sensible à la saison et à la météo.`);
      else verdict = T(`Usual seasonal variation, no day out of line.`, `Variation saisonnière habituelle, aucun jour hors norme.`);
      return builder({ line1, verdict });
    }
    if (tab === 'mix') {
      const domPct = N((p[p.dom] || 0) / p.totalTWh * 100, 0), ren = N(p.renPct, 0), fos = N(p.fosPct, 0);
      const line1 = T(`${country} mix over ${period} · ${W(window._gmFuelName(p.dom))} first with ${domPct} %. Renewables ${ren} %, fossil ${fos} %.`,
        `${country} · mix sur ${period} : ${W(window._gmFuelName(p.dom))} en tête avec ${domPct} %. Renouvelables ${ren} %, fossiles ${fos} %.`);
      let verdict = '';
      if (p.renPct > 60) verdict = T(`Renewables above 60 % over the period: in sunny or windy hours they push the price down, and wind and solar parks earn less than the average price.`,
        `Renouvelables au-dessus de 60 % sur la période : aux heures de soleil ou de vent, ils tirent le prix vers le bas, et les parcs éoliens et solaires touchent moins que le prix moyen.`);
      else if (p.fosPct > 30) verdict = T(`Fossil-heavy period: the cost of gas, coal and CO₂ weighs directly on the zone’s prices.`, `Période très fossile : le coût du gaz, du charbon et du CO₂ pèse directement sur les prix de la zone.`);
      else verdict = T(`Balanced mix over the period, neither mostly renewable nor mostly fossil.`, `Mix équilibré sur la période, ni surtout renouvelable ni surtout fossile.`);
      return builder({ line1, verdict });
    }
    if (tab === 'carbon') {
      const line1 = T(`${country} carbon intensity · period average ${W(N(p.co2, 0) + ' g CO₂/kWh')}. ${p.dCo2Y1 == null ? 'No archive a year earlier to compare.' : `Against a year earlier ${W(SG(p.dCo2Y1, 0) + ' g CO₂/kWh')}.`}`,
        `${country} · intensité carbone moyenne sur la période ${W(N(p.co2, 0) + ' g CO₂/kWh')}. ${p.dCo2Y1 == null ? 'Pas d’archive un an plus tôt pour comparer.' : `Sur un an : ${W(SG(p.dCo2Y1, 0) + ' g CO₂/kWh')}.`}`);
      let verdict = '';
      if (p.dCo2Y1 == null) verdict = '';
      else if (p.dCo2Y1 < -20) verdict = T(`Clearly lower than a year earlier: a smaller fossil share in the mix.`, `Nettement plus bas qu’un an plus tôt : une part fossile plus faible dans le mix.`);
      else if (p.dCo2Y1 > 20) verdict = T(`Clearly higher than a year earlier: fossil plants ran more, for example to make up for less nuclear or less wind.`, `Nettement plus haut qu’un an plus tôt : les centrales fossiles ont davantage tourné, par exemple pour compenser moins de nucléaire ou moins de vent.`);
      else verdict = T(`Close to a year earlier (less than 20 g CO₂/kWh apart).`, `Proche d’un an plus tôt (moins de 20 g CO₂/kWh d’écart).`);
      return builder({ line1, verdict });
    }
    if (tab === 'seasonal') {
      const c = p.seasonalCells || []; if (c.length !== 7) return '';
      const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      const wk = mean(c.slice(0, 5).flat()), we = mean(c.slice(5).flat());
      const byH = Array.from({ length: 24 }, (_, h) => mean(c.map(r => r[h])));
      const pk = byH.indexOf(Math.max(...byH));
      const d = wk > 0 ? Math.round((we / wk - 1) * 100) : 0;
      const line1 = T(`${country} typical generation shape over ${period} · weekends ${SG(d, 0)} % against weekdays, highest hour ${String(pk).padStart(2, '0')}:00.`,
        `${country} · profil type de production sur ${period} · week-ends ${SG(d, 0)} % par rapport à la semaine, heure la plus haute ${pk} h.`);
      return builder({ line1, verdict: T('Average of the archived days, by weekday and hour.', 'Moyenne des jours archivés, par jour de la semaine et par heure.') });
    }
    return '';
  }

  // ════════════════════════════════════════════════════════════════
  // SECTION 2 · CROSS-ZONE render
  // ════════════════════════════════════════════════════════════════
  const GMHCZ_VIEWS = [
    { key: 'ranking',  label: 'Ranking',  icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="9" y2="18"/></svg>' },
    { key: 'heatmap',  label: 'Heatmap',  icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6"/><rect x="11" y="3" width="6" height="6"/><rect x="3" y="11" width="6" height="6"/><rect x="11" y="11" width="6" height="6"/></svg>' },
    { key: 'trends',   label: 'Trends',   icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"/></svg>' },
    { key: 'spread',   label: 'Spread',   icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="4" x2="12" y2="20"/><polyline points="9 8 4 12 9 16"/><polyline points="15 8 20 12 15 16"/></svg>' },
  ];

  function _gmhRenderCrossZone() {
    const pdata = _gmhBuildPeriodData();
    const zones = Object.keys(pdata);
    if (!zones.length) {   // archive still being read, or none for the period: no figure rather than an estimate
      const k = document.getElementById('gmhcz-kpi-strip'); if (k) k.innerHTML = '';
      _gmhNoData(document.getElementById('gmhcz-content'));
      const tb = document.getElementById('gmhcz-summary-tbody'); if (tb) tb.innerHTML = '';
      return;
    }

    // KPI strip
    const kpiHost = document.getElementById('gmhcz-kpi-strip');
    if (kpiHost) {
      const totalLoad = zones.reduce((s, z) => s + pdata[z].avgLoadGW, 0);
      const totalEnergy = zones.reduce((s, z) => s + pdata[z].energyTWh, 0);
      const rankRen = [...zones].sort((a, b) => pdata[b].renPct - pdata[a].renPct);
      const rankCo2 = [...zones].sort((a, b) => pdata[a].co2 - pdata[b].co2);
      const topRen = pdata[rankRen[0]];
      const cleanCo2 = pdata[rankCo2[0]];
      const avgRen = zones.reduce((s, z) => s + pdata[z].renPct * pdata[z].avgLoadGW, 0) / Math.max(totalLoad, 0.001);
      const fr = pdata['FR'];
      const frVsEu = fr ? fr.renPct - avgRen : null;
      // zone cards against the panel average (load-weighted, same archive): the change first, kpi-tone colours it
      const avgCo2 = zones.reduce((s, z) => s + pdata[z].co2 * pdata[z].avgLoadGW, 0) / Math.max(totalLoad, 0.001);
      const sg = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);

      kpiHost.innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Zones in scope</div><div class="kpi-value">${zones.length}<span class="kpi-unit">zones</span></div><div class="kpi-meta">period ${window._gmhPeriod}</div></div>
        <div class="kpi-card" data-good="up"><div class="kpi-label">Top REN avg</div><div class="kpi-value">${rankRen[0]}</div><div class="kpi-meta"><span>${sg(topRen.renPct - avgRen, 1)} pts vs panel avg · </span>${topRen.renPct.toFixed(0)}% over period</div></div>
        <div class="kpi-card" data-good="down"><div class="kpi-label">Cleanest grid avg</div><div class="kpi-value">${rankCo2[0]}</div><div class="kpi-meta"><span>${sg(cleanCo2.co2 - avgCo2, 0)} g vs panel avg · </span>${Math.round(cleanCo2.co2)} g/kWh</div></div>
        <div class="kpi-card" data-good="up"><div class="kpi-label">FR vs panel avg</div><div class="kpi-value">${frVsEu != null ? (frVsEu >= 0 ? '+' : '') + frVsEu.toFixed(1) : '--'}<span class="kpi-unit">pts REN</span></div><div class="kpi-meta">${frVsEu != null ? sg(frVsEu, 1) + ' pts vs panel avg · ' : ''}FR ${fr ? fr.renPct.toFixed(0) : '--'}% vs ${avgRen.toFixed(0)}%</div></div>
        <div class="kpi-card" data-good="down"><div class="kpi-label">Panel load</div><div class="kpi-value">${zones.reduce((s, z) => s + (pdata[z] ? pdata[z].avgLoadGW : 0), 0).toFixed(0)}<span class="kpi-unit">GW</span></div><div class="kpi-meta">sum of zone averages</div></div>`;
    }

    // Tabs
    _gmhczRenderTabs();
    _gmhczUpdateTabContext(window._gmhcz.view);
    _gmhczSetTitle();
    _gmhczDispatchRender(pdata);

    // Header date
    const today = new Date();
    const start = new Date(today.getTime()); start.setDate(start.getDate() - (_gmhDays(window._gmhPeriod) || 91));
    const fmtD = d => d.toLocaleDateString(window.PKI18n && PKI18n.lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    const hd = document.getElementById('gmhcz-header-date');
    if (hd) hd.textContent = `${fmtD(start)} → ${fmtD(today)}`;
  }

  function _gmhczRenderTabs() {
    const host = document.getElementById('gmhcz-tabs');
    if (!host) return;
    const cur = window._gmhcz.view;
    host.innerHTML = GMHCZ_VIEWS.map(v => `
      <button onclick="setGmhczView('${v.key}')" style="display:flex;align-items:center;gap:6px;font-size:11px;padding:6px 12px;border-radius:4px;cursor:pointer;border:none;background:${v.key === cur ? 'var(--bg3)' : 'transparent'};color:${v.key === cur ? 'var(--text)' : 'var(--text3)'};font-family:'Inter',sans-serif;font-weight:500;letter-spacing:.03em;transition:all .15s">
        <span style="display:inline-flex;width:14px;height:14px">${v.icon}</span>${v.label}
      </button>`).join('');
  }

  function _gmhczUpdateTabContext(view) {
    const subToggle = document.getElementById('gmhcz-sub-toggle');
    const chips = document.getElementById('gmhcz-tab-chips');
    if (!subToggle || !chips) return;
    const pkPill = window.pkPill || ((opts) => `<button onclick="${opts.onClick}" style="padding:4px 10px;font-size:10px;border-radius:14px;cursor:pointer;background:${opts.active ? 'rgba(20,211,169,0.15)' : 'transparent'};color:${opts.active ? '#14D3A9' : 'var(--tx3)'};border:1px solid ${opts.active ? 'rgba(20,211,169,0.4)' : 'var(--bd)'};font-family:'JetBrains Mono',monospace;font-weight:600">${opts.label}</button>`);
    const metric = window._gmhcz.metric;

    if (view === 'heatmap') {
      subToggle.innerHTML = ''; subToggle.style.display = 'none';
      chips.innerHTML = ''; chips.style.display = 'none';
      return;
    }

    let metrics = [
      { id: 'ren', label: 'REN %' },
      { id: 'co2', label: 'CO₂ g/kWh' },
      { id: 'load', label: 'Avg load GW' },
      { id: 'energy', label: 'Energy TWh' },
    ];
    if (view === 'spread') metrics = metrics.filter(m => m.id !== 'energy' && m.id !== 'load');
    const pillsHtml = metrics.map(m => pkPill({ label: m.label, active: m.id === metric, onClick: `setGmhczMetric('${m.id}')` })).join('');
    subToggle.innerHTML = `<span style="font-size:9px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em;font-weight:600;font-family:'JetBrains Mono',monospace;margin-right:4px">Metric</span>${pillsHtml}`;
    subToggle.style.display = 'inline-flex';

    if (view === 'spread') {
      const zones = Object.keys(window._genmixData || {}).sort();
      const ZONE_NAMES = window.GM_ZONE_NAMES || window._GMD_ZONE_NAMES || {};
      const ref = window._gmhcz.ref;
      chips.innerHTML = `
        <span style="font-size:9px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em;font-weight:600;font-family:'JetBrains Mono',monospace;margin-right:4px">Reference</span>
        <select onchange="setGmhczRef(this.value)" style="background:var(--bg);border:1px solid var(--bd);color:var(--tx);font-size:11px;padding:3px 8px;border-radius:4px;font-family:inherit;cursor:pointer;color-scheme:dark">
          ${zones.map(z => `<option value="${z}" ${z === ref ? 'selected' : ''}>${z} — ${ZONE_NAMES[z] || z}</option>`).join('')}
        </select>`;
      chips.style.display = 'inline-flex';
    } else {
      chips.innerHTML = ''; chips.style.display = 'none';
    }
  }

  function _gmhczSetTitle() {
    const eb = document.getElementById('gmhcz-eyebrow');
    const tt = document.getElementById('gmhcz-title');
    const st = document.getElementById('gmhcz-subtitle');
    if (!tt) return;
    const view = window._gmhcz.view;
    const metric = window._gmhcz.metric;
    const viewLbl = (GMHCZ_VIEWS.find(v => v.key === view) || {}).label || 'Ranking';
    const metricLbl = { ren: 'Renewable %', co2: 'CO₂ g/kWh', load: 'Avg load GW', energy: 'Energy TWh' }[metric] || metric;
    if (eb) eb.textContent = `Genmix Historical · Cross-zone · ${viewLbl}`;
    tt.textContent = (view === 'heatmap') ? `Cross-zone — Heatmap · Period mix structure` : `Cross-zone — ${viewLbl} · ${metricLbl}`;
    if (st) {
      const zonesCount = Object.keys(window._genmixData || {}).length;
      st.textContent = `Period ${window._gmhPeriod} · ${zonesCount} zones · ENTSO-E A75`;
    }
  }

  window.setGmhczView = function (v) {
    window._gmhcz.view = v;
    _gmhczRenderTabs(); _gmhczUpdateTabContext(v); _gmhczSetTitle();
    _gmhczDispatchRender(_gmhBuildPeriodData());
  };
  window.setGmhczMetric = function (m) {
    window._gmhcz.metric = m;
    _gmhczUpdateTabContext(window._gmhcz.view); _gmhczSetTitle();
    _gmhczDispatchRender(_gmhBuildPeriodData());
  };
  window.setGmhczRef = function (r) {
    window._gmhcz.ref = r;
    _gmhczDispatchRender(_gmhBuildPeriodData());
  };

  function _gmhczDispatchRender(pdata) {
    const view = window._gmhcz.view;
    switch (view) {
      case 'ranking':  _gmhczRenderRanking(pdata); break;
      case 'heatmap':  _gmhczRenderHeatmap(pdata); break;
      case 'trends':   _gmhczRenderTrends(pdata); break;
      case 'spread':   _gmhczRenderSpread(pdata); break;
    }
    const banner = document.getElementById('gmhcz-analyst-banner-anchor');
    if (banner) banner.innerHTML = _gmhczBuildBanner(view, pdata);
    _gmhczRenderSummary(pdata);
  }

  // ──── CROSS-ZONE VIEWS ────

  function _gmhczMetricValue(pd, m) {
    if (m === 'ren') return pd.renPct;
    if (m === 'co2') return pd.co2;
    if (m === 'load') return pd.avgLoadGW;
    if (m === 'energy') return pd.energyTWh;
    return 0;
  }
  function _gmhczMetricUnit(m) {
    return { ren: '%', co2: ' g/kWh', load: ' GW', energy: ' TWh' }[m] || '';
  }

  function _gmhczRenderRanking(pdata) {
    const host = document.getElementById('gmhcz-content');
    if (!host) return;
    host.style.minHeight = '0';
    const metric = window._gmhcz.metric;
    const zones = Object.keys(pdata);
    // Sort: REN/load/energy desc · CO2 asc (clean first)
    const sorted = [...zones].sort((a, b) => {
      const va = _gmhczMetricValue(pdata[a], metric);
      const vb = _gmhczMetricValue(pdata[b], metric);
      return metric === 'co2' ? va - vb : vb - va;
    });
    const max = Math.max(...sorted.map(z => Math.abs(_gmhczMetricValue(pdata[z], metric))));
    const FLAGS = window.FLAG_MAP || {};
    const unit = _gmhczMetricUnit(metric);
    const accent = metric === 'co2' ? '#5FA8D3' : '#14D3A9';

    host.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px">
        ${sorted.map((z, i) => {
          const v = _gmhczMetricValue(pdata[z], metric);
          const w = Math.max(2, (Math.abs(v) / max) * 100);
          const isFr = z === 'FR';
          const displayV = metric === 'co2' ? Math.round(v) : v.toFixed(1);
          // hover: the zone's four figures over the period, and its gap to France
          const pz = pdata[z], fr = window.PKI18n && PKI18n.lang !== 'en', NAMES = window.GM_ZONE_NAMES || {};
          const dFr = pdata.FR && !isFr ? v - _gmhczMetricValue(pdata.FR, metric) : null;
          const tip = [(NAMES[z] || z) + ' · #' + (i + 1) + ' / ' + sorted.length,
            (fr ? 'Renouvelables : ' : 'Renewables: ') + (pz.renPct || 0).toFixed(1) + ' %',
            (fr ? 'Intensité CO₂ : ' : 'CO₂ intensity: ') + Math.round(pz.co2 || 0) + ' g/kWh',
            (fr ? 'Charge moyenne : ' : 'Average load: ') + (pz.avgLoadGW || 0).toFixed(1) + ' GW',
            (fr ? 'Énergie : ' : 'Energy: ') + (pz.energyTWh || 0).toFixed(1) + ' TWh']
            .concat(dFr != null ? [(fr ? 'Écart avec la France : ' : 'Gap to France: ') + (dFr >= 0 ? '+' : '−') + (metric === 'co2' ? Math.round(Math.abs(dFr)) : Math.abs(dFr).toFixed(1)) + unit] : []).join('\n');
          return `<div class="gmhcz-rank-row" title="${tip.replace(/"/g, '&quot;')}" style="display:flex;align-items:center;gap:10px;font-family:'JetBrains Mono',monospace;font-size:11px;cursor:default;border-radius:4px;padding:1px 2px">
            <span style="width:30px;color:var(--tx3)">#${i + 1}</span>
            <span style="width:80px;font-weight:${isFr ? 700 : 600};color:${isFr ? '#fff' : 'var(--tx)'}">${FLAGS[z] || ''} ${z}${isFr ? ' <span style="color:#14D3A9">●</span>' : ''}</span>
            <div style="flex:1;height:18px;background:rgba(255,255,255,0.03);border-radius:3px;position:relative">
              <div style="position:absolute;left:0;top:0;height:100%;width:${w}%;background:${accent};border-radius:3px;opacity:${isFr ? 1 : 0.75}"></div>
            </div>
            <span style="width:80px;text-align:right;font-weight:600;color:${isFr ? '#fff' : 'var(--tx)'}">${displayV}${unit}</span>
          </div>`;
        }).join('')}
      </div>`;
  }

  function _gmhczRenderHeatmap(pdata) {
    const host = document.getElementById('gmhcz-content');
    if (!host) return;
    host.style.minHeight = '420px';
    const STACK = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other'];
    const FUEL_META = window.GM_FUEL_META || {};
    const FLAGS = window.FLAG_MAP || {};
    const hexToRgb = (typeof window._gmHexToRgbStr === 'function') ? window._gmHexToRgbStr : (hex => {
      const h = hex.replace('#', '');
      return `${parseInt(h.substr(0, 2), 16)},${parseInt(h.substr(2, 2), 16)},${parseInt(h.substr(4, 2), 16)}`;
    });
    const sorted = Object.keys(pdata).sort((a, b) => pdata[b].avgLoadGW - pdata[a].avgLoadGW);

    let html = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed">
      <thead><tr><th style="padding:8px;text-align:left;color:var(--tx3);font-weight:600;width:90px;border-bottom:1px solid var(--bd)">Zone</th>`;
    STACK.forEach(k => {
      const m = FUEL_META[k]; if (!m) return;
      html += `<th style="padding:8px;text-align:center;color:${m.color};font-weight:600;font-size:11px;border-bottom:1px solid var(--bd)">${m.emoji || ''} ${m.label || k}</th>`;
    });
    html += `<th style="padding:8px;text-align:right;color:var(--tx3);font-weight:600;width:90px;border-bottom:1px solid var(--bd)">Total</th></tr></thead><tbody>`;

    sorted.forEach(z => {
      const p = pdata[z]; const totalTWh = p.totalTWh; const isFr = z === 'FR';
      const flag = FLAGS[z] || '';
      html += `<tr style="border-top:1px solid var(--bd);${isFr ? 'background:rgba(255,255,255,0.03);' : ''}">
        <td style="padding:8px;font-weight:700;font-family:'JetBrains Mono',monospace;color:${isFr ? '#fff' : 'var(--tx)'};letter-spacing:.04em">${flag} ${z}${isFr ? ' <span style="color:#14D3A9;font-size:9px">●</span>' : ''}</td>`;
      STACK.forEach(k => {
        const m = FUEL_META[k]; if (!m) return;
        const pct = ((p[k] || 0) / Math.max(totalTWh, 0.001)) * 100;
        const opacity = Math.min(0.85, pct / 50);
        const bg = `rgba(${hexToRgb(m.color)},${opacity})`;
        const tc = opacity > 0.4 ? '#0A1018' : 'var(--tx2)';
        html += `<td title="${z} · ${m.label || k}: ${pct.toFixed(1)} % · ${(p[k] || 0).toFixed(1)} TWh" style="padding:8px;text-align:center;background:${bg};color:${tc};font-family:'JetBrains Mono',monospace;font-weight:${opacity > 0.4 ? 700 : 500}">${pct.toFixed(1)}%</td>`;
      });
      html += `<td style="padding:8px;text-align:right;font-family:'JetBrains Mono',monospace;color:var(--tx3)">${p.totalTWh.toFixed(1)} TWh</td></tr>`;
    });
    html += `</tbody></table></div>
      <div style="margin-top:12px;font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--tx3);line-height:1.5">Cell opacity ∝ % share over period. FR row highlighted.</div>`;
    host.innerHTML = html;
  }

  function _gmhczRenderTrends(pdata) {
    const host = document.getElementById('gmhcz-content');
    if (!host) return;
    host.style.minHeight = '420px';
    const metric = window._gmhcz.metric;
    const zones = Object.keys(pdata);

    host.innerHTML = `
      <div style="position:relative;width:100%;height:340px">
        <canvas id="gmhcz-trends-canvas" style="width:100%;height:100%;display:block"></canvas>
      </div>`;

    // Pick the longest daily series
    const labels = pdata[zones[0]]?.dailySeries.date || [];
    const PALETTE = ['#14D3A9', '#FBBF24', '#C4A57B', '#ED6965', '#60A5FA', '#34D399', '#F472B6', '#FB923C', '#22D3EE', '#A3E635'];
    // Series per zone
    const datasets = zones.slice(0, 12).map((z, i) => {
      const ds = pdata[z].dailySeries;
      let arr;
      if (metric === 'ren') arr = ds.renPct;
      else if (metric === 'co2') arr = ds.co2;
      else if (metric === 'load') arr = ds.load;
      else if (metric === 'energy') arr = ds.load.map(v => v * 24 / 1000); // GWh per day → TWh
      const isFr = z === 'FR';
      return {
        label: z,
        data: arr,
        borderColor: isFr ? '#fff' : PALETTE[i % PALETTE.length],
        backgroundColor: 'transparent',
        borderWidth: isFr ? 2.5 : 1.2,
        fill: false, tension: 0, pointRadius: 0, pointHoverRadius: 4,
      };
    });

    const canvas = document.getElementById('gmhcz-trends-canvas');
    if (window._gmhczTrendsChart) { try { window._gmhczTrendsChart.destroy(); } catch (_) {} }
    window._gmhczTrendsChart = new Chart(canvas, {
      type: 'line', data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        plugins: {
          legend: { display: true, position: 'top', align: 'end',
            labels: { color: '#4A6280', font: { size: 9, family: 'JetBrains Mono' }, boxWidth: 14, usePointStyle: true } },
          tooltip: {
            backgroundColor: '#0A1018', titleColor: '#fff', bodyColor: '#B8C9D9',
            borderColor: '#1A2533', borderWidth: 1, padding: 8,
            titleFont: { family: 'JetBrains Mono', size: 10 },
            bodyFont: { family: 'JetBrains Mono', size: 10 },
          },
          zoom: GM_ZOOM_OPTS,
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9 } },
            title: { display: true, text: { ren: '% renewable', co2: 'g CO₂/kWh', load: 'GW', energy: 'TWh/day' }[metric] || '', color: '#7A93AB', font: { family: 'JetBrains Mono', size: 9, weight: '600' } } },
        },
      },
    });
    if (typeof _gmZoomify === 'function') _gmZoomify(window._gmhczTrendsChart, 'gmhcz-trends-canvas');
    if (typeof addFullscreen === 'function') addFullscreen('gmhcz-trends-canvas');
  }

  function _gmhczRenderSpread(pdata) {
    const host = document.getElementById('gmhcz-content');
    if (!host) return;
    host.style.minHeight = '420px';
    const metric = window._gmhcz.metric;
    const ref = window._gmhcz.ref;
    const refVal = pdata[ref] ? _gmhczMetricValue(pdata[ref], metric) : null;
    if (refVal == null) { host.innerHTML = `<div style="padding:20px;color:var(--tx3)">Pick a reference zone</div>`; return; }
    const FLAGS = window.FLAG_MAP || {};
    const sorted = Object.keys(pdata)
      .filter(z => z !== ref)
      .map(z => ({ z, v: _gmhczMetricValue(pdata[z], metric) - refVal }))
      .sort((a, b) => metric === 'co2' ? a.v - b.v : b.v - a.v);
    const max = Math.max(...sorted.map(s => Math.abs(s.v)), 0.001);
    const unit = _gmhczMetricUnit(metric);

    host.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px">
        <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--tx3);margin-bottom:6px" translate="no">${(window.PKI18n && PKI18n.lang === 'en')
          ? `Δ vs <strong style="color:var(--tx)">${ref}</strong> · positive = ${metric === 'co2' ? `dirtier than ${ref} (worse)` : `better than ${ref}`}`
          : `Écart vs <strong style="color:var(--tx)">${ref}</strong> · positif = ${metric === 'co2' ? `plus carboné que ${ref} (moins bien)` : `mieux que ${ref}`}`}</div>
        ${sorted.map(s => {
          const pos = s.v >= 0;
          // For CO2 positive means dirtier (red), for others positive means better (green)
          const isBetter = (metric === 'co2') ? !pos : pos;
          const col = isBetter ? '#14D3A9' : '#ED6965';
          const w = (Math.abs(s.v) / max) * 50;
          return `<div style="display:flex;align-items:center;gap:8px;font-family:'JetBrains Mono',monospace;font-size:11px">
            <span style="width:90px;font-weight:600">${FLAGS[s.z] || ''} ${s.z}</span>
            <div style="flex:1;height:16px;background:rgba(255,255,255,0.03);border-radius:3px;position:relative;display:flex;justify-content:center">
              <div style="position:absolute;left:50%;top:0;height:100%;width:1px;background:rgba(255,255,255,0.15)"></div>
              <div style="position:absolute;top:0;height:100%;${pos ? `left:50%;width:${w}%;` : `right:50%;width:${w}%;`}background:${col};border-radius:3px;opacity:.85"></div>
            </div>
            <span style="width:70px;text-align:right;color:${col};font-weight:600">${s.v >= 0 ? '+' : ''}${metric === 'co2' ? Math.round(s.v) : s.v.toFixed(1)}${unit}</span>
          </div>`;
        }).join('')}
      </div>`;
  }

  function _gmhczBuildBanner(view, pdata) {
    const builder = window._gmBuildMarketBanner;
    if (typeof builder !== 'function') return '';
    const T = window._gmT, N = window._gmN;
    const period = window._gmPeriodName(window._gmhPeriod);
    const zones = Object.keys(pdata);
    const W = t => `<strong style="color:#fff">${t}</strong>`;
    const LBL = { ren: T('Renewable %', '% renouvelable'), co2: 'CO₂ g/kWh', load: T('Average load GW', 'consommation moyenne GW'), energy: T('Energy TWh', 'énergie TWh') };

    const ranks = zones.map(z => ({ z, ...pdata[z] }));
    const topRen = [...ranks].sort((a, b) => b.renPct - a.renPct)[0];
    const cleanCo2 = [...ranks].sort((a, b) => a.co2 - b.co2)[0];

    if (view === 'ranking') {
      const metric = window._gmhcz.metric;
      const lbl = LBL[metric];
      const ranked = [...zones].sort((a, b) => metric === 'co2' ? _gmhczMetricValue(pdata[a], metric) - _gmhczMetricValue(pdata[b], metric) : _gmhczMetricValue(pdata[b], metric) - _gmhczMetricValue(pdata[a], metric));
      const top = ranked[0]; const bot = ranked[ranked.length - 1];
      const topV = _gmhczMetricValue(pdata[top], metric);
      const botV = _gmhczMetricValue(pdata[bot], metric);
      const gap = N(Math.abs(topV - botV), 1) + (metric === 'ren' ? T(' pts', ' points') : metric === 'co2' ? ' g CO₂/kWh' : _gmhczMetricUnit(metric));
      const line1 = T(`Zones over ${period} on ${W(lbl)} · first ${W(top)}, last ${W(bot)}. Gap ${gap}.`,
        `Zones sur ${period}, ${W(lbl)} · en tête ${W(top)}, en dernier ${W(bot)}. Écart ${gap}.`);
      const verdict = metric === 'co2' ? T(`The gap holds over ${period}: it comes from each zone’s fleet (nuclear, hydro and renewables against gas and coal), not from a few days.`, `L’écart tient sur ${period} : il vient du parc de chaque zone (nucléaire, hydraulique et renouvelables contre gaz et charbon), pas de quelques jours.`)
        : metric === 'ren' ? T(`Over ${period} the gap reflects each zone’s fleet; where renewables weigh more, wind and solar push the price down more often.`, `Sur ${period}, l’écart reflète le parc de chaque zone ; là où les renouvelables pèsent plus, l’éolien et le solaire tirent plus souvent le prix vers le bas.`)
        : T(`Over ${period} the gap mostly reflects the size of each zone’s demand.`, `Sur ${period}, l’écart reflète surtout la taille de la consommation de chaque zone.`);
      return builder({ line1, verdict });
    }
    if (view === 'heatmap') {
      const line1 = T(`Mix of each zone over ${period} · most renewable: ${W(topRen.z)} (${N(topRen.renPct, 0)} %). Lowest carbon intensity: ${W(cleanCo2.z)} (${N(cleanCo2.co2, 0)} g CO₂/kWh).`,
        `Mix de chaque zone sur ${period} · la plus renouvelable : ${W(topRen.z)} (${N(topRen.renPct, 0)} %). Plus faible intensité carbone : ${W(cleanCo2.z)} (${N(cleanCo2.co2, 0)} g CO₂/kWh).`);
      const verdict = T(`Each cell is a source’s share over the period: it shows which zones keep a high renewable share over time.`,
        `Chaque case donne la part d’une source sur la période : on y voit quelles zones gardent une forte part renouvelable dans la durée.`);
      return builder({ line1, verdict });
    }
    if (view === 'trends') {
      const tl = { ren: T('Renewable %', '% renouvelable'), co2: 'CO₂ g/kWh', load: T('average load GW', 'consommation moyenne GW'), energy: T('daily energy TWh', 'énergie par jour TWh') }[window._gmhcz.metric];
      const line1 = T(`Day by day over ${period} on ${W(tl)} · ${zones.length} zones overlaid.`, `Jour par jour sur ${period}, ${W(tl)} · ${zones.length} zones superposées.`);
      const verdict = T(`Curves that part show zones whose mix changes on its own; curves that move together follow the same weather.`,
        `Les courbes qui s’écartent montrent des zones dont le mix évolue à part ; celles qui bougent ensemble suivent la même météo.`);
      return builder({ line1, verdict });
    }
    if (view === 'spread') {
      const ref = window._gmhcz.ref;
      const line1 = T(`Gap to ${W(ref)} on ${{ ren: 'Renewable %', co2: 'CO₂ g/kWh' }[window._gmhcz.metric] || 'the measure'}, over ${period}.`,
        `Écart avec ${W(ref)} sur ${{ ren: '% renouvelable', co2: 'CO₂ g/kWh' }[window._gmhcz.metric] || 'la mesure'}, sur ${period}.`);
      const verdict = T(`Each bar is a zone’s value minus ${ref}’s over the period, in the measure’s own unit.`,
        `Chaque barre donne la valeur d’une zone moins celle de ${ref} sur la période, dans l’unité de la mesure.`);
      return builder({ line1, verdict });
    }
    return '';
  }

  function _gmhczRenderSummary(pdata) {
    const tbody = document.getElementById('gmhcz-summary-tbody');
    const label = document.getElementById('gmhcz-summary-label');
    if (!tbody) return;
    const zones = Object.keys(pdata);
    if (label) label.textContent = `Cross-zone summary · period ${window._gmhPeriod} · ${zones.length} zones`;
    if (!zones.length) { tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:16px;color:var(--tx3)">No data</td></tr>`; return; }
    const sorted = [...zones].sort((a, b) => pdata[b].avgLoadGW - pdata[a].avgLoadGW);
    const FUEL_META = window.GM_FUEL_META || {};
    const FLAGS = window.FLAG_MAP || {};
    const fr = pdata['FR'];
    const frRen = fr ? fr.renPct : null;
    const frCo2 = fr ? fr.co2    : null;

    tbody.innerHTML = sorted.map(z => {
      const p = pdata[z];
      const dom = FUEL_META[p.dom] || { color: '#7A93AB', label: p.dom, emoji: '' };
      const flag = FLAGS[z] || '';
      const isFr = z === 'FR';
      const dRen = (frRen != null) ? p.renPct - frRen : null;
      const dCo2 = (frCo2 != null) ? p.co2 - frCo2   : null;
      const dRenColor = (dRen == null || isFr) ? 'var(--tx3)' : (dRen > 0 ? '#ED6965' : '#14D3A9');   // above FR red, below green (site rule)
      const dCo2Color = (dCo2 == null || isFr) ? 'var(--tx3)' : (dCo2 <= 0 ? '#14D3A9' : '#ED6965');
      const dRenStr = (dRen == null) ? '--' : (isFr ? '— ref —' : (dRen >= 0 ? '+' : '') + dRen.toFixed(1) + ' pts');
      const dCo2Str = (dCo2 == null) ? '--' : (isFr ? '— ref —' : (dCo2 >= 0 ? '+' : '') + Math.round(dCo2));
      return `<tr style="${isFr ? 'background:rgba(20,211,169,0.04);' : ''}">
        <td style="text-align:left;padding:9px 12px;font-family:'JetBrains Mono',monospace;font-weight:600">${flag} ${z}${isFr ? ' <span style="color:#14D3A9;font-size:9px">●</span>' : ''}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace">${p.avgLoadGW.toFixed(2)}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${_gmRen(p.renPct)};font-weight:600">${p.renPct.toFixed(1)}%</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${_gmCo2(p.co2)};font-weight:600">${Math.round(p.co2)}</td>
        <td style="text-align:left;padding:9px 12px;font-family:'JetBrains Mono',monospace"><span style="color:${dom.color}">${dom.emoji} ${dom.label}</span></td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${dRenColor};font-weight:${isFr ? 500 : 600}">${dRenStr}</td>
        <td style="text-align:right;padding:9px 12px;font-family:'JetBrains Mono',monospace;color:${dCo2Color};font-weight:${isFr ? 500 : 600}">${dCo2Str}</td>
      </tr>`;
    }).join('');
  }

  // ════════════════════════════════════════════════════════════════
  // COLOR HELPERS (mirror genmix.js)
  // ════════════════════════════════════════════════════════════════
  function _gmRen(pct) {
    if (pct >= 60) return '#14D3A9';
    if (pct >= 40) return '#FBBF24';
    return '#ED6965';
  }
  function _gmCo2(g) {
    if (g < 50) return '#14D3A9';
    if (g < 150) return '#FBBF24';
    if (g < 400) return '#F97316';
    return '#ED6965';
  }

  // ════════════════════════════════════════════════════════════════
  // MAIN RENDER ENTRY POINT
  // ════════════════════════════════════════════════════════════════
  function _gmhRenderAll() {
    if (!document.getElementById('hs-gmh-main')) return; // page not present
    // not on the Generation Mix page: draw when it is opened (needs the full price history)
    const pg = document.getElementById('page-genmix');
    if (pg && !pg.classList.contains('active')) { window._gmhDirty = true; return; }
    window._gmhDirty = false;
    _gmhRenderBoard();
    _gmhRenderCrossZone();
  }
  window._gmhRenderAll = _gmhRenderAll;

  // ════════════════════════════════════════════════════════════════
  // INIT · hook on data events
  // ════════════════════════════════════════════════════════════════
  function _gmhInit() {
    const refresh = () => { window._gmhBoardCache = null; _gmhRenderAll(); };
    document.addEventListener('genmix-loaded', refresh);
    document.addEventListener('zones-changed', refresh);
    if (window._genmixData) refresh();
  }
  window.addEventListener('load', () => setTimeout(() => {
    PK.onPage('genmix', () => { if (window._gmhDirty) setTimeout(_gmhRenderAll, 50); });
  }, 0));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _gmhInit);
  } else {
    _gmhInit();
  }
})();
