// ════════════════════════════════════════════════════════════════════
// RTE éCO2mix (France) — national data, quarter-hour, read from the
// site's own files: data/history/rte/e2m/YYYY-MM-DD.json (the last 60
// days, every column below, written every hour by
// scripts/fetch_rte_eco2mix.py from RTE's éCO2mix files), else the
// monthly file data/history/rte/YYYY-MM.json (no load forecast of the
// day itself, no commercial exchange per border).
// Until 12 Dec. 2026 the browser read ODRÉ's API live; ODRÉ's robots.txt
// forbids scripts there, so no page calls it any more.
// Used for FR load (actual, D-1 and intraday forecasts) and FR commercial
// exchanges per border.
//
// Exchanges: RTE sign convention, negative = export from France.
// Real-time values are RTE's instantaneous power at the stamped time,
// consolidated ones half-hour averages from the stamp (Méthodologie).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const FIELDS = ['consommation', 'prevision_j1', 'prevision_j', 'ech_physiques',
    'ech_comm_angleterre', 'ech_comm_espagne', 'ech_comm_italie', 'ech_comm_suisse', 'ech_comm_allemagne_belgique',
    'taux_co2', 'nucleaire', 'eolien', 'solaire', 'hydraulique', 'gaz', 'charbon', 'fioul', 'bioenergies', 'pompage'];
  // RTE column → field of the monthly files
  const MONTH = { consommation: 'load', prevision_j1: 'loadForecastD1', ech_physiques: 'exchanges', taux_co2: 'co2', nucleaire: 'nuclear',
    eolien: 'wind', solaire: 'solar', hydraulique: 'hydro', gaz: 'gas', charbon: 'coal', fioul: 'oil', bioenergies: 'bio', pompage: 'pumping' };
  const BORDERS = [
    { key: 'ech_comm_allemagne_belgique', label: 'Germany + Belgium', color: '#FBBF24' },
    { key: 'ech_comm_angleterre', label: 'Great Britain', color: '#7FC8F8' },
    { key: 'ech_comm_suisse', label: 'Switzerland', color: '#ED6965' },
    { key: 'ech_comm_italie', label: 'Italy', color: '#14D3A9' },
    { key: 'ech_comm_espagne', label: 'Spain', color: '#C4A57B' },
  ];
  const FRESH_MS = 5 * 60e3;
  const cache = new Map();   // 'YYYY-MM-DD' → { at, p }
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const getJSON = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const nul = () => new Array(96).fill(null);
  function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
  function todayParis() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()); }

  // Paris calendar day [00:00, 24:00) → UTC bounds.
  function dayBoundsUTC(dateISO) {
    const off = window.pkGenAlign ? pkGenAlign.parisOffset(dateISO) : 2;
    const start = new Date(Date.parse(dateISO + 'T00:00:00Z') - off * 3600e3);
    const end = new Date(start.getTime() + 24 * 3600e3);
    return [start.toISOString().slice(0, 19), end.toISOString().slice(0, 19)];
  }

  async function load(dateISO) {
    const out = {};
    const j = await getJSON(base() + 'history/rte/e2m/' + dateISO + '.json');
    if (j && Array.isArray(j.consommation)) {
      FIELDS.forEach(f => { out[f] = Array.isArray(j[f]) ? j[f].slice() : nul(); });
      out.dataset = j.dataset || 'real-time';
    } else {
      const ym = dateISO.slice(0, 7);
      const m = window.pkRte ? await pkRte.month(ym) : await getJSON(base() + 'history/rte/' + ym + '.json');
      const R = m && m.days && m.days[dateISO];
      if (!R || !Array.isArray(R.load)) return null;
      FIELDS.forEach(f => { const k = MONTH[f]; out[f] = k && Array.isArray(R[k]) ? R[k].slice() : nul(); });
      out.dataset = R.ds === 'def' ? 'consolidated' : 'real-time';
    }
    out.date = dateISO;
    out.published = out.consommation.filter(v => v != null).length;
    return out.published ? out : null;
  }

  // 96 quarter-hour slots for a Paris delivery day; each field an array (null when missing). Today and yesterday are
  // read again after FRESH_MS (the job adds a quarter-hour every hour).
  function day(dateISO) {
    const e = cache.get(dateISO), recent = dateISO >= addDays(todayParis(), -1);
    if (!e || (recent && Date.now() - e.at > FRESH_MS)) cache.set(dateISO, { at: Date.now(), p: load(dateISO) });
    return cache.get(dateISO).p;
  }

  // Rows {date_heure (UTC ISO), <field>…} of the quarter-hours in [fromUTC, toUTC), as the ODRÉ export gave them.
  async function fetchRange(fromUTC, toUTC) {
    const a = Date.parse(fromUTC + 'Z'), b = Date.parse(toUTC + 'Z');
    const days = [];
    for (let d = new Date(a - 864e5).toISOString().slice(0, 10); Date.parse(d + 'T00:00:00Z') - 864e5 < b; d = addDays(d, 1)) days.push(d);
    const got = await Promise.all(days.map(day));
    const rows = [];
    got.forEach((D, k) => {
      if (!D) return;
      const t0 = Date.parse(dayBoundsUTC(days[k])[0] + 'Z');
      for (let i = 0; i < 96; i++) {
        const t = t0 + i * 900e3;
        if (t < a || t >= b) continue;
        const r = { date_heure: new Date(t).toISOString().slice(0, 19) + '+00:00' };
        FIELDS.forEach(f => { r[f] = D[f][i]; });
        rows.push(r);
      }
    });
    return rows;
  }

  window.PK_E2M = { day, fetchRange, BORDERS, dayBoundsUTC };
})();
