// ════════════════════════════════════════════════════════════════════
// France generation from RTE éCO2mix instead of ENTSO-E.
//
// RTE publishes the whole French day every 15 minutes, about an hour
// behind real time, with history since 2012; ENTSO-E's per-type data for
// France arrives late and with gaps. Every daily history file goes
// through the fetch wrapper in gen-align.js, which calls pkFrOverlay():
// the FR zone's generation arrays are replaced by RTE's (Paris slots),
// ENTSO-E's are kept under z.entsoe for comparison.
//
// Source: data/history/rte/YYYY-MM.json (scripts/fetch_rte_eco2mix.py, RTE's
// éCO2mix files, consolidated then real-time data, refreshed every hour).
// Until 12 Dec. 2026 today and the two previous days were read live from
// ODRÉ, whose robots.txt forbids scripts on its API: no longer.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const LIVE_DAYS = 2;
  const months = new Map();   // 'YYYY-MM' → { at, p: Promise<json|null>, empty }
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  // every call gives up after 3 s (it answers in well under 1 s when up): when a file hangs, the pages that wait for it (Today) still draw
  // the rest instead of staying blank (29 Oct. 2026: requests to the live source of the time stayed pending for minutes)
  const nativeFetch = (u) => { const c = typeof AbortController !== 'undefined' ? new AbortController() : null; const t = c ? setTimeout(() => c.abort(), 3000) : null;
    return window.fetch(u, c ? { signal: c.signal } : undefined).finally(() => { if (t) clearTimeout(t); }); };

  function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
  function todayParis() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()); }

  // Fresh copies: a page left open (or the phone app brought back) asked again for today got the copy read when it
  // opened, hours old (the owner, 5 Dec. 2026: « Production France en ce moment » often not up to date). The month files
  // that can still change (this month, the month of the day before yesterday) are read again after FRESH_MS; an empty
  // answer after RETRY_MS. Older months stay as read.
  const FRESH_MS = 5 * 60e3, RETRY_MS = 60e3;
  const stale = (e, mutable) => !e || (mutable && Date.now() - e.at > (e.empty ? RETRY_MS : FRESH_MS));
  const keep = (map, k, p) => { const e = { at: Date.now(), p, empty: false }; map.set(k, e); p.then(v => { if (!v) e.empty = true; }); return p; };

  function monthFile(ym) {
    const e = months.get(ym), mutable = ym >= addDays(todayParis(), -LIVE_DAYS).slice(0, 7);
    if (!stale(e, mutable)) return e.p;
    return keep(months, ym, nativeFetch(base() + 'history/rte/' + ym + '.json').then(r => r.ok ? r.json() : null).catch(() => null));
  }
  async function rteDay(iso) {
    const m = await monthFile(iso.slice(0, 7));
    return m && m.days && m.days[iso] || null;
  }

  const sumArr = (...arrs) => {
    const a = arrs.filter(Array.isArray); if (!a.length) return null;
    return a[0].map((_, i) => { let s = null; a.forEach(x => { if (x[i] != null) s = (s || 0) + x[i]; }); return s; });
  };
  // Production series end where RTE's data ends: a slot without nuclear is unpublished.
  function cut(arr, pub) { return Array.isArray(arr) ? arr.map((v, i) => pub[i] ? v : null) : null; }

  function overlayZone(z, R) {
    const pub = R.nuclear.map(v => v != null);
    const keep = {};
    ['nuclear', 'wind', 'windOnshore', 'windOffshore', 'solar', 'hydro', 'fossil', 'biomass', 'other', 'byCodeActual', 'byCode', 'genmix', 'renPct', 'domFuel']
      .forEach(k => { if (z[k] != null) keep[k] = z[k]; });
    if (Object.keys(keep).length) z.entsoe = keep;

    const split = Array.isArray(R.windOnshore) && R.windOnshore.some(v => v != null);
    const S = {
      nuclear: cut(R.nuclear, pub),
      windOnshore: cut(split ? R.windOnshore : R.wind, pub),
      windOffshore: split ? cut(R.windOffshore, pub) : null,
      solar: cut(R.solar, pub),
      hydro: cut(R.hydro, pub),
      fossil: cut(sumArr(R.gas, R.coal, R.oil), pub),
      biomass: cut(R.bio, pub),
      other: Array.isArray(R.batteryDischarge) ? cut(R.batteryDischarge, pub) : null,
    };
    S.wind = cut(R.wind || sumArr(S.windOnshore, S.windOffshore), pub);
    Object.entries(S).forEach(([k, v]) => { if (v) z[k] = v; else delete z[k]; });
    const codes = { B14: S.nuclear, B19: S.windOnshore, B18: S.windOffshore, B16: S.solar, B11: cut(R.hydroRoR, pub), B12: cut(R.hydroLake, pub),
      B10: cut(R.hydroPS, pub), B04: cut(R.gas, pub), B05: cut(R.coal, pub), B06: cut(R.oil, pub), B01: S.biomass };
    const byCode = {}; Object.entries(codes).forEach(([c, a]) => { if (Array.isArray(a)) byCode[c] = a; });
    z.byCodeActual = byCode; z.byCode = byCode;
    if (Array.isArray(R.load)) z.load = R.load.slice();
    if (Array.isArray(R.loadForecastD1)) z.loadForecast = R.loadForecastD1.slice();
    if (Array.isArray(R.pumping)) z.pumping = cut(R.pumping, pub);
    if (Array.isArray(R.batteryCharge)) z.batteryCharge = cut(R.batteryCharge, pub);
    if (Array.isArray(R.co2)) z.co2Rte = cut(R.co2, pub);

    // Daily summary fields, averages over published slots.
    const n = pub.filter(Boolean).length;
    const avg = a => { if (!Array.isArray(a) || !n) return 0; let s = 0; a.forEach((v, i) => { if (pub[i] && v != null) s += v; }); return Math.round(s / n); };
    const gm = { nuclear: avg(S.nuclear), solar: avg(S.solar), wind: avg(S.wind), hydro: avg(S.hydro), fossil: avg(S.fossil), biomass: avg(S.biomass), other: avg(S.other) };
    gm.byCode = {}; Object.entries(byCode).forEach(([c, a]) => { gm.byCode[c] = avg(a); });
    gm.total = gm.nuclear + gm.solar + gm.wind + gm.hydro + gm.fossil + gm.biomass + gm.other;
    z.genmix = gm;
    z.renPct = gm.total ? Math.round((gm.solar + gm.wind + gm.hydro + gm.biomass) / gm.total * 1000) / 10 : null;
    const top = Object.entries({ Nuclear: gm.nuclear, Wind: gm.wind, Solar: gm.solar, Hydro: gm.hydro, Fossil: gm.fossil, Biomass: gm.biomass }).sort((a, b) => b[1] - a[1])[0];
    z.domFuel = top ? top[0] : null;
    z.genSource = 'RTE éCO2mix';
    z.genDataset = R.ds === 'def' ? 'consolidated' : 'real time';
    z.genPublishedSlots = n;
  }

  // Called by gen-align.js after alignment, for every daily history file.
  window.pkFrOverlay = async function (json, dateISO) {
    if (!json || !json.zones || Array.isArray(json.zones)) return json;
    const R = await rteDay(dateISO);
    if (!R || !Array.isArray(R.nuclear)) return json;
    const z = json.zones.FR;
    if (!z) return json;
    overlayZone(z, R);
    return json;
  };
  window.pkRte = { day: rteDay, month: monthFile };
})();
