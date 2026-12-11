// ════════════════════════════════════════════════════════════════════
// « Valeur d'une batterie, marché par marché » (#tools/bess-stack, Flexibilité): a page since 11 Dec. 2026 (owner's go,
// with aFRR). Loaded by js/beta-mockups.js the first time the page is opened.
// What a 1 MW / 2 h battery earned in France over the last 30 days and the last 12 full months, market by market:
//   · day-ahead arbitrage: the BESS index's own daily figures (data/history/bess_index.json › realised, built by
//     scripts/bess_optim.py from the French day-ahead quarter-hours), with or without perfect foresight;
//   · FCR capacity: the French settlement price of the common auction (data/history/reserves_fr.json › fcr,
//     regelleistung.net; RTE's publication of the same auction before 20 Jan. 2026);
//   · aFRR capacity: the hourly prices of RTE's daily auction, upward + downward (reserves_fr.json › afrr, RTE
//     Services Portal, since 1 Jan. 2026): 1 MW held in both directions all day earns (up + down) × 24;
//   · capacity mechanism: a yearly line, the clearing price of RTE's auction for the delivery period × the certified
//     share of a 2-hour battery (reserves_fr.json › capacity); never spread over the days of the stack;
//   · imbalance, intraday, aFRR activation energy: listed with what the site has, not added to the stack.
// The MW is split by a simple rule the reader sets (x % in FCR and y % in aFRR all day, the rest on day-ahead), no
// optimiser; the site's own optimiser (the co-optimised index) is drawn beside it as a reference.
// No price is invented: a day without an FCR or aFRR price counts zero for that share, and the page says how many.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on || !PKBeta.mockups) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const ok = v => v != null && isFinite(v);
  const nf = (v, d = 0) => !ok(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => !ok(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  // a change with its arrow, in % (js/kpi-tone.js colours it: a rise red, a fall green, grey under 0.5 %)
  const chg = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const dmy = (iso, y) => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, y ? { year: 'numeric' } : {})) : '';
  const my = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const addMonths = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 15)); return d.toISOString().slice(0, 7); };
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const C = { da: '#4AA3E0', fcr: '#F2A65A', afrr: '#A78BFA', ref: '#B8C9D9' };
  const st = { per: '30', fcr: 25, afrr: 25, avail: 95, mode: 'pf' };
  const KCAP = 0.93;   // certified share of a 2-hour battery in the capacity mechanism (the calculator of Batteries › Capacity mechanism, js/bess.js KJKH)
  const SRC = T('Source : PowerKlock (indice BESS) · regelleistung.net (FCR) · RTE (aFRR).', 'Source: PowerKlock (BESS index) · regelleistung.net (FCR) · RTE (aFRR).');
  const nodot = t => String(t).replace(/\.$/, '');   // « 9 déc. » before a full stop

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, note, src) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div><span class="source-badge">' + src + '</span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0" id="' + cid + '-note">' + note + '</div></div>';
  const opt = (v, l, cur) => '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + l + '</option>';
  const xl = (route, label) => '<a href="#' + route + '" data-route="' + route + '">' + label + ' ›</a>';

  function html() {
    return { bar: '<div class="pk-gf-group" id="pkmk-bs-per"><button type="button" class="pk-gf-btn active" data-p="30">' + T('30 jours', '30 days') + '</button><button type="button" class="pk-gf-btn" data-p="12">' + T('12 mois', '12 months') + '</button></div>' +
        '<label class="pkmk-f">' + T('Part du MW en FCR', 'Share of the MW in FCR') + ' <select class="country-select" id="pkmk-bs-fcr">' + [0, 25, 50, 75, 100].map(v => opt(v, v + ' %', st.fcr)).join('') + '</select></label>' +
        '<label class="pkmk-f">' + T('en aFRR', 'in aFRR') + ' <select class="country-select" id="pkmk-bs-afrr">' + [0, 25, 50, 75, 100].map(v => opt(v, v + ' %', st.afrr)).join('') + '</select></label>' +
        '<label class="pkmk-f">' + T('Day-ahead', 'Day-ahead') + ' <select class="country-select" id="pkmk-bs-mode">' + opt('pf', T('prix du jour connus', 'the day’s prices known'), st.mode) + opt('rl', T('sans prévision parfaite', 'without perfect foresight'), st.mode) + '</select></label>' +
        '<label class="pkmk-f">' + T('Disponibilité', 'Availability') + ' <select class="country-select" id="pkmk-bs-av">' + [90, 95, 100].map(v => opt(v, v + ' %', st.avail)).join('') + '</select></label>' +
        '<span class="updated-badge" id="pkmk-bs-badge"></span>',
      body: '<div class="pkmk-warn" id="pkmk-bs-fresh"></div>' +
      sec('hs-pkmk-bs-rev', '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', T('Revenu par marché', 'Revenue by market'),
        T('batterie de 1 MW / 2 h en France, par MW de puissance : day-ahead, FCR, aFRR, et la capacité en ligne annuelle', '1 MW / 2 h battery in France, per MW of power: day-ahead, FCR, aFRR, and capacity as a yearly line'),
        '<div class="kpi-strip fuel-kpis" id="pkmk-bs-kpis"></div>' +
        card('pkmk-bs-share', T('Part de chaque marché dans le revenu', 'Share of each market in the revenue'), T('30 derniers jours et 12 derniers mois complets, en % du revenu', 'Last 30 days and last 12 full months, % of the revenue'), 170,
            SRC, 'PowerKlock') +
          '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Le détail par marché', 'The detail by market') + '</div>' +
            '<div class="fuel-card-sub" id="pkmk-bs-tab-sub"></div></div><span class="source-badge">PowerKlock</span></div>' +
            '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bs-tab"></table></div>' +
            '<div class="fuel-note" style="margin-bottom:0">' + T('Prix moyen : ce que 1 MW entier aurait gagné par jour sur ce seul marché.', 'Average price: what a whole MW would have earned per day on that market alone.') + '</div></div>') +
      sec('hs-pkmk-bs-months', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Mois par mois', 'Month by month'), T('revenu empilé par marché, face à une batterie tout en day-ahead', 'revenue stacked by market, against a battery on day-ahead only'),
        card('pkmk-bs-months', T('Revenu mensuel par marché', 'Monthly revenue by market'), T('k€ par MW et par mois, 12 mois complets et le mois en cours', 'k€ per MW per month, 12 full months and the current month'), 320,
          SRC, 'PowerKlock')) +
      sec('hs-pkmk-bs-days', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('Jour par jour', 'Day by day'), T('les 30 derniers jours, face à l’optimiseur du site', 'the last 30 days, against the site’s optimiser'),
        card('pkmk-bs-days', T('Revenu par jour de livraison', 'Revenue per delivery day'), T('€ par MW et par jour, empilé par marché', '€ per MW per day, stacked by market'), 300,
          SRC, 'PowerKlock')) +
      sec('hs-pkmk-bs-out', '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/>', T('Ce qui n’est pas compté', 'What is not counted'), T('les marchés sans prix sur le site, ou sans règle simple', 'markets with no price on the site, or no simple rule'),
        '<div class="table-wrap" style="overflow-x:auto;margin-bottom:10px"><table class="data-table" id="pkmk-bs-out"></table></div>' +
        '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b" id="pkmk-bs-meth"></div></details>') };
  }

  // ── data ──
  let J = null, DA = null, RES = null, ready = null;
  const load = () => ready || (ready = Promise.all([get('history/bess_index.json'), get('history/bess_da.json'), get('history/reserves_fr.json')]).then(([a, b, c]) => { J = a; DA = b; RES = c; }));
  const real = () => (J && J.realised) || {};
  const days = () => Object.keys(real()).sort();
  // a day's reserve prices for 1 MW held all day, € per MW per day: FCR = the sum of its 6 blocks (the reserve file,
  // else the BESS index's copy); aFRR = (upward + downward, €/MW/h) × 24, both directions held on the same MW
  const fcrOf = d => { const v = RES && RES.fcr ? RES.fcr[d] : null; return ok(v) ? v : (real()[d] || {}).fcr; };
  const afOf = d => { const a = RES && RES.afrr ? RES.afrr[d] : null; return a && ok(a.up) && ok(a.down) ? (a.up + a.down) * 24 : null; };
  // the last delivery day whose FCR price is known: every window ends there, so no day of the window lacks a price by lateness
  const refDay = () => { const ks = days().filter(d => ok(fcrOf(d))); return ks.length ? ks[ks.length - 1] : days().pop(); };
  const daOf = e => (st.mode === 'rl' ? e.rl_da : e.da);
  // the split rule: x % of the MW in FCR and y % in aFRR all day, the rest on day-ahead; a day without a reserve
  // price earns nothing on that share
  function sum(ds) {
    const s = st.fcr / 100, sa = st.afrr / 100, A = st.avail / 100, o = { da: 0, fcr: 0, afrr: 0, da1: 0, fcr1: 0, af1: 0, co: 0, n: 0, nFcr: 0, nAf: 0, nCo: 0, daPf: 0 };
    ds.forEach(d => { const e = real()[d]; if (!e || !ok(daOf(e))) return;
      const f = fcrOf(d), a = afOf(d);
      o.n++; o.da1 += daOf(e); o.daPf += ok(e.da) ? e.da : 0;
      if (ok(f)) { o.fcr1 += f; o.nFcr++; }
      if (ok(a)) { o.af1 += a; o.nAf++; }
      if (ok(e.co)) { o.co += e.co * A; o.nCo++; } });
    o.da = A * (1 - s - sa) * o.da1; o.fcr = A * s * o.fcr1; o.afrr = A * sa * o.af1; o.tot = o.da + o.fcr + o.afrr; o.daOnly = A * o.da1;
    return o;
  }
  // the capacity mechanism, a yearly line: the latest auction of RTE (price per MW of certified capacity for its delivery
  // period) × the certified share of a 2-hour battery; `otc`: the guarantees of the year before, traded over the counter
  function capLine() {
    const c = (RES && RES.capacity) || {}, au = Object.keys(c.auctions || {}).map(k => Object.assign({ name: k }, c.auctions[k])).filter(a => ok(a.price)).sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
    if (!au) return null;
    const y = String(au.period || '').slice(0, 4), otc = (c.otc || {})[y];
    return { au, year: y, rev: KCAP * au.price, otc: otc && ok(otc.price) ? otc : null };
  }
  const range = (a, b) => days().filter(d => d >= a && d <= b);
  function windows() {
    const ref = refDay(), m0 = ref.slice(0, 7);
    const w30 = range(addDays(ref, -29), ref), p30 = range(addDays(ref, -59), addDays(ref, -30));
    const months = []; for (let i = 12; i >= 1; i--) months.push(addMonths(m0, -i));
    const w12 = days().filter(d => d.slice(0, 7) >= months[0] && d.slice(0, 7) <= months[11]);
    return { ref, m0, w30, p30, months, w12 };
  }
  // day-ahead of the 12 months before the 12-month window (perfect schedule, data/history/bess_da.json › months)
  function daPrev12(months) {
    const want = new Set(months.map(m => addMonths(m, -12))); let v = 0, n = 0;
    ((DA && DA.months) || []).forEach(m => { if (want.has(m.m) && m['2h'] && ok(m['2h'].pw)) { v += m['2h'].pw * m.days; n++; } });
    return n === 12 ? v : null;
  }

  function fresh(W) {
    const el = document.getElementById('pkmk-bs-fresh'), bd = document.getElementById('pkmk-bs-badge'); if (!el) return;
    const up = RES && RES.updated ? RES.updated : null, last = days().pop();
    const late = Math.round((Date.parse(last) - Date.parse(W.ref)) / 864e5);
    const upTxt = up ? dmy(up, true) + T(' à ', ' at ') + up.slice(11, 16) + ' UTC' : '–';
    const ageH = up ? (Date.now() - Date.parse(up.replace('Z', ':00Z'))) / 36e5 : null;
    let h = '';
    if (late > 0 || (ok(ageH) && ageH > 36)) h += '<b>' + T('Prix des réserves en retard.', 'Reserve prices are late.') + '</b> ' +
      T('Fichier mis à jour le ' + upTxt + ' ; dernier jour de livraison avec un prix FCR : ' + dmy(W.ref, true) + '. ' + (late > 0 ? 'Les ' + late + ' jours suivants ont un prix day-ahead mais pas de prix FCR : les fenêtres ci-dessous finissent le ' + nodot(dmy(W.ref)) + '. ' : ''),
        'File updated on ' + upTxt + '; last delivery day with an FCR price: ' + dmy(W.ref, true) + '. ' + (late > 0 ? 'The ' + late + ' days after it have a day-ahead price but no FCR price: the windows below end on ' + nodot(dmy(W.ref)) + '. ' : ''));
    const s30 = sum(W.w30);
    if (s30.n && s30.nAf < s30.n) h += T('aFRR : prix connu ' + s30.nAf + ' jours sur ' + s30.n + ' ; les jours sans prix comptent zéro pour la part aFRR.',
      'aFRR: price known ' + s30.nAf + ' days of ' + s30.n + '; days without a price count zero for the aFRR share.');
    el.innerHTML = h; el.style.display = h ? '' : 'none';
    if (bd) bd.textContent = T('Jusqu’au ', 'Up to ') + dmy(W.ref, true);
  }

  function kpis(W) {
    const host = document.getElementById('pkmk-bs-kpis'); if (!host) return;
    const is30 = st.per === '30', cur = sum(is30 ? W.w30 : W.w12), pre = is30 ? sum(W.p30) : null, s30 = sum(W.w30);
    const k = v => nf(v / 1000, 1), yr = o => o.n ? nf(o.tot / o.n * 365 / 1000, 0) : '–';
    const vsP = T('vs 30 j avant', 'vs 30 d before'), u = T('k€/MW', 'k€/MW');
    const perL = is30 ? T('30 jours', '30 days') : T('12 mois', '12 months');
    const share = (a, o) => o.tot ? nf(a / o.tot * 100, 0) + ' %' : '–';
    // total: against the 30 days before, or (12 months: no earlier FCR price) against the same battery on day-ahead only
    const totC = is30 ? chg(cur.tot, pre.tot, vsP) : chg(cur.tot, cur.daOnly, T('vs tout en day-ahead', 'vs day-ahead only'));
    let daC;
    if (is30) daC = chg(cur.da, pre.da, vsP);
    else if (st.mode === 'pf') { const p = daPrev12(W.months); daC = p == null ? '' : chg(cur.da1, p, T('vs 12 mois avant', 'vs 12 months before')); }
    else daC = chg(cur.da1, cur.daPf, T('vs prix du jour connus', 'vs the day’s prices known'));
    // a reserve card: its revenue against the 30 days before (12 months: its price over 30 days against the 12 months);
    // with no MW on it, the whole-MW price still compares, so no card stays without a comparison
    const p1 = (o, k, n) => (o[n] ? o[k] / o[n] : null);
    const resC = (share, rev, k1, n) => !is30 ? chg(p1(s30, k1, n), p1(cur, k1, n), T('prix 30 j vs 12 mois', 'price 30 d vs 12 months'))
      : share ? chg(cur[rev], pre[rev], vsP) : chg(p1(cur, k1, n), p1(pre, k1, n), T('prix vs 30 j avant', 'price vs 30 d before'));
    const cap = capLine(), eur = v => nf(v / 1000, 1);
    host.innerHTML =
      kpi(T('Revenu total · ', 'Total revenue · ') + perL, k(cur.tot), u, totC, T('soit ', 'i.e. ') + yr(cur) + T(' k€/MW/an à ce rythme', ' k€/MW/yr at this pace')) +
      kpi(T('Day-ahead · ', 'Day-ahead · ') + (100 - st.fcr - st.afrr) + T(' % du MW', ' % of the MW'), k(cur.da), u, daC, share(cur.da, cur) + T(' du revenu · arbitrage achat-vente', ' of the revenue · buy-sell arbitrage')) +
      kpi(T('FCR · ', 'FCR · ') + st.fcr + T(' % du MW', ' % of the MW'), k(cur.fcr), u, resC(st.fcr, 'fcr', 'fcr1', 'nFcr'), share(cur.fcr, cur) + T(' du revenu · prix connu ', ' of the revenue · price known ') + cur.nFcr + T(' j sur ', ' d of ') + cur.n) +
      kpi(T('aFRR · ', 'aFRR · ') + st.afrr + T(' % du MW', ' % of the MW'), k(cur.afrr), u, resC(st.afrr, 'afrr', 'af1', 'nAf'), share(cur.afrr, cur) + T(' du revenu · prix connu ', ' of the revenue · price known ') + cur.nAf + T(' j sur ', ' d of ') + cur.n) +
      (cap ? kpi(T('Mécanisme de capacité · ', 'Capacity mechanism · ') + cap.au.period, eur(cap.rev), T('k€/MW/an', 'k€/MW/yr'),
        cap.otc ? (cap.au.price > cap.otc.price ? '▲ ' : '▼ ') + sg((cap.au.price - cap.otc.price) / 1000, 1) + T(' k€/MW vs gré à gré ', ' k€/MW vs over the counter ') + cap.year : '',
        T('ligne annuelle, hors pile · enchère RTE ', 'yearly line, outside the stack · RTE auction ') + eur(cap.au.price) + T(' k€/MW certifié × ', ' k€ per certified MW × ') + nf(KCAP, 2)) : '');
    if (window.pkKpiTone) try { pkKpiTone(); } catch (_) { /* the observer of js/kpi-tone.js colours the cards anyway */ }
  }

  function table(W) {
    const el = document.getElementById('pkmk-bs-tab'), sub = document.getElementById('pkmk-bs-tab-sub'); if (!el) return;
    const is30 = st.per === '30', o = sum(is30 ? W.w30 : W.w12), k = v => nf(v / 1000, 1), cap = capLine();
    const from = is30 ? W.w30[0] : W.months[0], to = is30 ? W.ref : W.months[11];
    if (sub) sub.textContent = is30 ? T('Du ', 'From ') + dmy(from) + T(' au ', ' to ') + dmy(to, true) + ' · ' + o.n + T(' jours de livraison', ' delivery days')
      : T('De ', 'From ') + my(from) + T(' à ', ' to ') + my(to) + ' · ' + o.n + T(' jours de livraison', ' delivery days');
    const row = (name, mw, n, avg, rev, sh) => '<tr><td style="white-space:normal">' + name + ' · ' + mw + T(' du MW', ' of the MW') + '</td><td class="num">' + n + '</td><td class="num">' + avg + '</td><td class="num">' + rev + '</td><td class="num">' + sh + '</td></tr>';
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="num">' + T('Jours avec prix', 'Days with a price') + '</th><th class="num">' + T('Prix moyen, €/MW/jour', 'Average price, €/MW/day') +
      '</th><th class="num">' + T('Revenu, k€/MW', 'Revenue, k€/MW') + '</th><th class="num">' + T('Part du revenu', 'Share of the revenue') + '</th></tr></thead><tbody>' +
      row(T('Day-ahead (arbitrage)', 'Day-ahead (arbitrage)'), (100 - st.fcr - st.afrr) + ' %', o.n, nf(o.n ? o.da1 / o.n : null, 0), k(o.da), o.tot ? nf(o.da / o.tot * 100, 0) + ' %' : '–') +
      row(T('FCR (réserve primaire)', 'FCR (primary reserve)'), st.fcr + ' %', o.nFcr, nf(o.nFcr ? o.fcr1 / o.nFcr : null, 0), k(o.fcr), o.tot ? nf(o.fcr / o.tot * 100, 0) + ' %' : '–') +
      row(T('aFRR (réserve secondaire, hausse + baisse)', 'aFRR (secondary reserve, up + down)'), st.afrr + ' %', o.nAf, nf(o.nAf ? o.af1 / o.nAf : null, 0), k(o.afrr), o.tot ? nf(o.afrr / o.tot * 100, 0) + ' %' : '–') +
      '<tr style="font-weight:700"><td style="white-space:normal">' + T('Total, disponibilité ', 'Total, availability ') + st.avail + ' %</td><td class="num">' + o.n + '</td><td class="num"></td><td class="num">' + k(o.tot) + '</td><td class="num">100 %</td></tr>' +
      '<tr><td style="white-space:normal">' + T('Repère : optimiseur du site (day-ahead + FCR)', 'Reference: the site’s optimiser (day-ahead + FCR)') + '</td><td class="num">' + o.nCo + '</td><td class="num">' + nf(o.nCo ? o.co / o.nCo : null, 0) +
      '</td><td class="num">' + k(o.co) + '</td><td class="num"></td></tr>' +
      (cap ? '<tr><td style="white-space:normal">' + T('Mécanisme de capacité, période ', 'Capacity mechanism, period ') + cap.au.period + T(' (ligne annuelle, hors pile)', ' (yearly line, outside the stack)') + '</td><td class="num">–</td><td class="num">–</td><td class="num">' +
        nf(cap.rev / 1000, 1) + T(' par an', ' a year') + '</td><td class="num"></td></tr>' +
        '<tr style="font-weight:700"><td style="white-space:normal">' + T('Rythme annuel, capacité comprise', 'Yearly pace, capacity included') + '</td><td class="num"></td><td class="num"></td><td class="num">' +
        (o.n ? nf((o.tot / o.n * 365 + cap.rev) / 1000, 1) + T(' par an', ' a year') : '–') + '</td><td class="num"></td></tr>' : '') + '</tbody>';
  }

  const legendBottom = () => ({ display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } });
  function shareChart(W) {
    const a = sum(W.w30), b = sum(W.w12), pc = (x, o) => (o.tot ? Math.round(x / o.tot * 1000) / 10 : 0);
    _fuelChart('pkmk-bs-share', { type: 'bar', data: { labels: [T('30 jours', '30 days'), T('12 mois', '12 months')], datasets: [
      { label: 'Day-ahead', data: [pc(a.da, a), pc(b.da, b)], backgroundColor: C.da, borderWidth: 0, pkKeepColor: true },
      { label: 'FCR', data: [pc(a.fcr, a), pc(b.fcr, b)], backgroundColor: C.fcr, borderWidth: 0, pkKeepColor: true },
      { label: 'aFRR', data: [pc(a.afrr, a), pc(b.afrr, b)], backgroundColor: C.afrr, borderWidth: 0, pkKeepColor: true }] },
      options: _fuelOpts({ indexAxis: 'y', scales: { x: _fuelAxis(T('% du revenu', '% of the revenue'), { stacked: true, min: 0, max: 100 }), y: _fuelAxis('', { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.x, 1) + ' %' } } } }) }, 'bess-stack-share');
  }
  function monthChart(W) {
    const ms = W.months.concat([W.m0]), s = (st.fcr + st.afrr) / 100;
    const rows = ms.map(m => { const ds = days().filter(d => d.slice(0, 7) === m && d <= W.ref); return Object.assign(sum(ds), { m, full: m !== W.m0 }); });
    const part = rows.filter(r => r.n && (r.nFcr < r.n || r.nAf < r.n));
    _fuelChart('pkmk-bs-months', { type: 'bar', data: { labels: rows.map(r => my(r.m) + (r.full ? '' : '*')), datasets: [
      { label: T('Tout en day-ahead (repère)', 'Day-ahead only (reference)'), type: 'line', data: rows.map(r => +(r.daOnly / 1000).toFixed(2)), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 },
      { label: 'Day-ahead · ' + Math.round((1 - s) * 100) + ' %', data: rows.map(r => +(r.da / 1000).toFixed(2)), backgroundColor: C.da, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 },
      { label: 'FCR · ' + st.fcr + ' %', data: rows.map(r => +(r.fcr / 1000).toFixed(2)), backgroundColor: C.fcr, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 },
      { label: 'aFRR · ' + st.afrr + ' %', data: rows.map(r => +(r.afrr / 1000).toFixed(2)), backgroundColor: C.afrr, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }] },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis(T('k€ par MW et par mois', 'k€ per MW per month'), { stacked: true, beginAtZero: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + T(' k€/MW', ' k€/MW'),
          footer: it => { const r = rows[it[0].dataIndex]; return T('Total : ', 'Total: ') + nf(r.tot / 1000, 1) + T(' k€/MW · prix connu : FCR ', ' k€/MW · price known: FCR ') + r.nFcr + T(' j, aFRR ', ' d, aFRR ') + r.nAf + T(' j sur ', ' d of ') + r.n; } } } } }) }, 'bess-stack-months');
    const n = document.getElementById('pkmk-bs-months-sub');
    if (n) n.textContent = T('k€ par MW et par mois, 12 mois complets et le mois en cours', 'k€ per MW per month, 12 full months and the current month') +
      (rows[rows.length - 1].n ? T(' (* jusqu’au ', ' (* up to ') + dmy(W.ref) + ')' : '') +
      (part.length ? T(' · prix de réserve incomplets (FCR, aFRR) : ', ' · reserve prices incomplete (FCR, aFRR): ') + part.map(r => nodot(my(r.m)) + ' ' + r.nFcr + T(' et ', ' and ') + r.nAf + T(' j sur ', ' d of ') + r.n).join(', ') : '');
  }
  function dayChart(W) {
    const s = st.fcr / 100, sa = st.afrr / 100, A = st.avail / 100, R = real(), ds = W.w30;
    _fuelChart('pkmk-bs-days', { type: 'bar', data: { labels: ds, datasets: [
      { label: T('Optimiseur du site (repère)', 'The site’s optimiser (reference)'), type: 'line', data: ds.map(d => ok(R[d].co) ? +(R[d].co * A).toFixed(1) : null), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 },
      { label: 'Day-ahead · ' + Math.round((1 - s - sa) * 100) + ' %', data: ds.map(d => ok(daOf(R[d])) ? +(A * (1 - s - sa) * daOf(R[d])).toFixed(1) : null), backgroundColor: C.da, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 },
      { label: 'FCR · ' + st.fcr + ' %', data: ds.map(d => ok(fcrOf(d)) ? +(A * s * fcrOf(d)).toFixed(1) : null), backgroundColor: C.fcr, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 },
      { label: 'aFRR · ' + st.afrr + ' %', data: ds.map(d => ok(afOf(d)) ? +(A * sa * afOf(d)).toFixed(1) : null), backgroundColor: C.afrr, borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }] },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelDayAxis(ds), { stacked: true }), y: _fuelAxis(T('€ par MW et par jour', '€ per MW per day'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { title: it => dmy(it[0].label, true), label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + T(' €/MW', ' €/MW') } } } }) }, 'bess-stack-days');
  }

  function outTable() {
    const el = document.getElementById('pkmk-bs-out'); if (!el) return;
    const row = (a, b, c) => '<tr><td style="white-space:normal;min-width:150px"><b>' + a + '</b></td><td class="pkmk-txt">' + b + '</td><td class="pkmk-txt">' + c + '</td></tr>';
    const nE = RES && RES.afrr_energy ? Object.keys(RES.afrr_energy).length : 0;
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="pkmk-txt">' + T('Ce que le site a', 'What the site has') + '</th><th class="pkmk-txt">' + T('Pourquoi il n’est pas dans la pile', 'Why it is not in the stack') + '</th></tr></thead><tbody>' +
      row(T('aFRR · énergie activée', 'aFRR · activated energy'),
        T('Prix de l’énergie aFRR de la zone RTE sur la plateforme PICASSO, toutes les 4 secondes (TransnetBW)', 'aFRR energy prices of the RTE area on the PICASSO platform, every 4 seconds (TransnetBW)') + (nE ? T(' : ' + nE + ' jours collectés.', ': ' + nE + ' days collected.') : T(' : collecte en cours.', ': collection under way.')),
        T('Le prix ne dit pas combien de MWh une batterie est appelée à fournir : sans volume d’activation par acteur, pas de revenu honnête. Seule la capacité aFRR est comptée.', 'The price does not say how many MWh a battery is called to deliver: without activation volumes per provider, no honest revenue. Only aFRR capacity is counted.')) +
      row(T('Écarts (règlement des écarts)', 'Imbalance (settlement)'),
        T('Prix de règlement des écarts français au quart d’heure depuis oct. 2024 (ENTSO-E, A85) : ', 'French imbalance settlement prices by quarter-hour since Oct. 2024 (ENTSO-E, A85): ') + xl('markets/spot/imbalance', T('Équilibrage', 'Balancing')),
        T('La série existe, mais gagner sur les écarts suppose de prévoir le sens du système : aucune règle simple et honnête.', 'The series exists, but earning on imbalance means forecasting the system’s direction: no simple, honest rule.')) +
      row(T('Infrajournalier (intraday)', 'Intraday'), T('Aucune série de prix infrajournaliers sur le site.', 'No intraday price series on the site.'), T('Pas de donnée.', 'No data.')) + '</tbody>';
  }
  function method(W) {
    const el = document.getElementById('pkmk-bs-meth'); if (!el) return;
    const p = (DA && DA.params) || {}, o12 = sum(W.w12), cap = capLine(), da = 100 - st.fcr - st.afrr;
    const first = o => { const k = Object.keys(o || {}).sort()[0]; return k ? dmy(k, true) : '–'; };
    const f0 = first(RES && RES.fcr), a0 = first(RES && RES.afrr);
    // full cycles per day of the day-ahead schedule over the 12 months (perfect schedule, net of wear): data/history/bess_da.json
    let cy = 0, cn = 0; ((DA && DA.months) || []).forEach(m => { if (W.months.includes(m.m) && m['2h'] && ok(m['2h'].pw_cyc)) { cy += m['2h'].pw_cyc * m.days; cn += m.days; } });
    const tr = (a, b) => '<tr><td style="white-space:normal">' + a + '</td><td class="num" style="white-space:normal">' + b + '</td></tr>';
    el.innerHTML = '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Hypothèse', 'Assumption') + '</th><th class="num">' + T('Valeur', 'Value') + '</th></tr></thead><tbody>' +
      tr(T('Batterie', 'Battery'), T('1 MW de puissance, 2 h d’énergie (2 MWh)', '1 MW of power, 2 h of energy (2 MWh)')) +
      tr(T('Partage du MW (réglable)', 'Split of the MW (adjustable)'), st.fcr + T(' % en FCR et ', ' % in FCR and ') + st.afrr + T(' % en aFRR toute la journée, ', ' % in aFRR all day, ') + da + T(' % en day-ahead avec sa part d’énergie', ' % on day-ahead with its share of energy')) +
      tr(T('Disponibilité (réglable)', 'Availability (adjustable)'), st.avail + ' %') +
      tr(T('Rendement aller-retour', 'Round-trip efficiency'), nf((p.rte || 0.85) * 100, 0) + ' %') +
      tr(T('Cycles par jour : plafond', 'Cycles per day: cap'), nf(p.max_cycles_day || 2, 0)) +
      tr(T('Cycles par jour : constatés sur 12 mois, day-ahead seul', 'Cycles per day: observed over 12 months, day-ahead alone'), cn ? nf(cy / cn, 2) : '–') +
      tr(T('Usure, par MWh déchargé', 'Wear, per MWh discharged'), nf(p.wear, 0) + ' €/MWh') +
      tr(T('Tarif de réseau, par MWh soutiré', 'Grid fee, per MWh drawn'), nf(p.grid_withdrawal, 0) + ' €/MWh') +
      tr(T('Mécanisme de capacité : part certifiée d’une batterie de 2 h', 'Capacity mechanism: certified share of a 2-hour battery'), nf(KCAP * 100, 0) + ' %') +
      '</tbody></table></div>' +
      T('<p><b>Day-ahead.</b> Les chiffres de l’indice BESS du site (Flexibilité › Indice BESS), jour de livraison par jour de livraison, heure de Paris : la batterie achète et vend sur les 96 quarts d’heure du jour, nette de l’usure et du tarif de réseau. « Prix du jour connus » : le meilleur programme une fois les prix publiés (borne haute). « Sans prévision parfaite » : programme calé sur la moyenne des 7 jours précédents, payé aux prix du jour.</p>' +
        '<p><b>FCR.</b> Prix de règlement français de l’enchère commune (regelleistung.net ; avant le 20 janv. 2026, la publication de la même enchère par RTE), somme des 6 blocs de 4 heures : ce que 1 MW retenu toute la journée a touché. La part du MW vendue en FCR ne fait pas d’arbitrage ; l’énergie nécessaire pour tenir la réserve n’est pas modélisée. Série depuis le ' + f0 + '.</p>' +
        '<p><b>aFRR.</b> Prix de la réserve secondaire à l’enchère journalière de RTE (Portail Services RTE, « Capacités d’équilibrage »), un prix par heure et par sens. Un MW tenu à la hausse et à la baisse toute la journée touche (prix hausse + prix baisse, en €/MW/h, moyenne du jour) × 24. C’est une borne haute : tenir les deux sens tout le jour demande de garder la batterie à mi-charge, et l’énergie activée (payée à part, voir plus haut) n’est ni comptée ni modélisée. Série depuis le ' + a0 + ', début de l’enchère journalière.</p>' +
        '<p><b>Règle de partage.</b> Revenu du jour = disponibilité × (part day-ahead × revenu day-ahead de 1 MW + part FCR × prix FCR du jour + part aFRR × prix aFRR du jour). Aucun optimiseur : les parts sont les mêmes tous les jours. Le trait « optimiseur du site » est l’indice co-optimisé (day-ahead + FCR, bloc par bloc), pour mesurer ce que la règle simple laisse sur la table. Un jour sans prix de réserve compte zéro pour sa part (sur les 12 mois : ' + (o12.n - o12.nFcr) + ' jours sans prix FCR, ' + (o12.n - o12.nAf) + ' sans prix aFRR).</p>' +
        '<p><b>Mécanisme de capacité.</b> Une ligne annuelle, hors pile : prix d’équilibre de l’enchère de RTE pour la période de livraison (€ par MW de capacité certifiée) × la part certifiée d’une batterie de 2 heures (' + nf(KCAP, 2) + ', le coefficient du calculateur Batteries › Mécanisme de capacité). ' + (cap ? 'Dernière enchère : ' + cap.au.name + ' du ' + dmy(cap.au.date, true) + ', période de livraison ' + cap.au.period + ', prix d’équilibre ' + nf(cap.au.price, 0) + ' €/MW certifié' + (ok(cap.au.flex_price) ? ' (prix d’équilibre des flexibilités, publié à côté : ' + nf(cap.au.flex_price, 0) + ' €/MW)' : '') + ' ; × ' + nf(KCAP, 2) + ' = ' + nf(cap.rev, 0) + ' €/MW installé. ' + (cap.otc ? 'Comparaison : garanties de capacité ' + cap.year + ' échangées de gré à gré, ' + nf(cap.otc.price, 0) + ' €/MW/an en moyenne pondérée (' + cap.otc.n + ' transactions à prix fixe, registre RTE sur ODRÉ) ; ce sont deux mécanismes différents, l’ancien (garanties) et le nouveau (enchères centralisées). ' : '') : 'Aucune enchère publiée pour l’instant. ') + 'Ce revenu est payé par période de livraison : il n’est pas réparti sur les jours, il s’ajoute au rythme annuel du tableau.</p>' +
        '<p><b>Périodes.</b> 30 jours : les 30 jours de livraison qui finissent au dernier jour dont le prix FCR est connu. 12 mois : les 12 derniers mois complets. Les montants sont des revenus bruts de marché par MW de puissance : ni coûts fixes, ni rémunération de l’agrégateur, ni fiscalité.</p>' +
        '<p><b>Sources.</b> Prix day-ahead France : ENTSO-E Transparency. FCR : regelleistung.net et RTE. aFRR et enchères de capacité : RTE, Portail Services (données publiques, réutilisation permise en citant la source). Garanties de capacité : registre RTE sur ODRÉ (licence ouverte). Calculs : PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>',
        '<p><b>Day-ahead.</b> The figures of the site’s BESS index (Flexibility › BESS index), delivery day by delivery day, Paris time: the battery buys and sells over the day’s 96 quarter-hours, net of wear and of the grid fee. “The day’s prices known”: the best schedule once prices are published (upper bound). “Without perfect foresight”: a schedule set on the average of the 7 previous days, paid at the day’s prices.</p>' +
        '<p><b>FCR.</b> French settlement price of the common auction (regelleistung.net; before 20 Jan. 2026, RTE’s publication of the same auction), sum of the six 4-hour blocks: what 1 MW held all day was paid. The share of the MW sold in FCR does no arbitrage; the energy needed to hold the reserve is not modelled. Series since ' + f0 + '.</p>' +
        '<p><b>aFRR.</b> Price of secondary reserve at RTE’s daily auction (RTE Services Portal, “Capacités d’équilibrage”), one price per hour and direction. One MW held upward and downward all day is paid (up price + down price, in €/MW/h, day average) × 24. This is an upper bound: holding both directions all day means keeping the battery half charged, and activated energy (paid separately, see above) is neither counted nor modelled. Series since ' + a0 + ', the start of the daily auction.</p>' +
        '<p><b>Split rule.</b> Revenue of the day = availability × (day-ahead share × day-ahead revenue of 1 MW + FCR share × FCR price of the day + aFRR share × aFRR price of the day). No optimiser: the shares are the same every day. The line “the site’s optimiser” is the co-optimised index (day-ahead + FCR, block by block), to measure what the simple rule leaves on the table. A day without a reserve price counts zero for its share (over the 12 months: ' + (o12.n - o12.nFcr) + ' days without an FCR price, ' + (o12.n - o12.nAf) + ' without an aFRR price).</p>' +
        '<p><b>Capacity mechanism.</b> A yearly line, outside the stack: clearing price of RTE’s auction for the delivery period (€ per MW of certified capacity) × the certified share of a 2-hour battery (' + nf(KCAP, 2) + ', the coefficient of the calculator in Batteries › Capacity mechanism). ' + (cap ? 'Latest auction: ' + cap.au.name + ' of ' + dmy(cap.au.date, true) + ', delivery period ' + cap.au.period + ', clearing price ' + nf(cap.au.price, 0) + ' € per certified MW' + (ok(cap.au.flex_price) ? ' (clearing price of flexibilities, published beside it: ' + nf(cap.au.flex_price, 0) + ' €/MW)' : '') + '; × ' + nf(KCAP, 2) + ' = ' + nf(cap.rev, 0) + ' € per installed MW. ' + (cap.otc ? 'Comparison: ' + cap.year + ' capacity guarantees traded over the counter, ' + nf(cap.otc.price, 0) + ' €/MW/yr volume-weighted (' + cap.otc.n + ' fixed-price trades, RTE registry on ODRÉ); these are two different mechanisms, the old one (guarantees) and the new one (centralised auctions). ' : '') : 'No auction published yet. ') + 'This revenue is paid per delivery period: it is not spread over the days, it adds to the yearly pace of the table.</p>' +
        '<p><b>Periods.</b> 30 days: the 30 delivery days ending on the last day whose FCR price is known. 12 months: the last 12 full months. Amounts are gross market revenues per MW of power: no fixed costs, no aggregator fee, no tax.</p>' +
        '<p><b>Sources.</b> France day-ahead prices: ENTSO-E Transparency. FCR: regelleistung.net and RTE. aFRR and capacity auctions: RTE, Services Portal (public data, reuse allowed with the source named). Capacity guarantees: RTE registry on ODRÉ (open licence). Calculations: PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>');
  }

  function draw() {
    if (!J || !days().length) { const h = document.getElementById('pkmk-bs-kpis'); if (h) h.innerHTML = '<div class="fuel-note" style="grid-column:1/-1">' + T('Indice BESS indisponible.', 'BESS index not available.') + '</div>'; return; }
    const W = windows();
    fresh(W); kpis(W); table(W); shareChart(W); monthChart(W); dayChart(W); outTable(); method(W);
  }

  PKBeta.mockups['pkmk-bess'] = pg => {
    const h = html(), w = pg.querySelector('.pkmk-wait');
    pg.querySelector('.pr-tabs-bar-filters').innerHTML = h.bar;
    if (w) w.remove();
    pg.insertAdjacentHTML('beforeend', h.body);
    pg.addEventListener('click', e => { const b = e.target.closest('#pkmk-bs-per .pk-gf-btn'); if (!b) return;
      st.per = b.dataset.p === '12' ? '12' : '30'; pg.querySelectorAll('#pkmk-bs-per .pk-gf-btn').forEach(x => x.classList.toggle('active', x === b));
      const W = windows(); kpis(W); table(W); });
    pg.addEventListener('change', e => {
      // the two reserve shares never exceed the MW: raising one lowers the other
      const sync = () => { const f = document.getElementById('pkmk-bs-fcr'), a = document.getElementById('pkmk-bs-afrr'); if (f) f.value = st.fcr; if (a) a.value = st.afrr; };
      if (e.target.id === 'pkmk-bs-fcr') { st.fcr = +e.target.value; st.afrr = Math.min(st.afrr, 100 - st.fcr); sync(); }
      else if (e.target.id === 'pkmk-bs-afrr') { st.afrr = +e.target.value; st.fcr = Math.min(st.fcr, 100 - st.afrr); sync(); }
      else if (e.target.id === 'pkmk-bs-mode') st.mode = e.target.value; else if (e.target.id === 'pkmk-bs-av') st.avail = +e.target.value; else return;
      draw(); });
    load().then(draw);
  };
})();
