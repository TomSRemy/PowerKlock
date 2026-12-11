// Beta · Marchés › Day-ahead › Quotidien « J et J+1 » (owner, 4 Dec. 2026, mockup « Day-ahead 48 h »).
// J = the delivery day chosen in the date picker, J+1 = the day after (data/history/daily/<J+1>.json, written after
// the day-ahead auction, about 1 pm Paris time). Loaded only when the beta is on (js/beta.js); the current site
// is untouched.
//   · the zones' quarter-hour chart (Compared zones › Lines) runs over 48 h: J then J+1 one after the other, J+1 on a
//     tinted background, a line at midnight, the published average (avg) of each day in a thin dotted line, the
//     « now » marker when J is today. Before J+1 is out, the J+1 half is hatched « J+1 published about 1 pm ».
//     Same Chart.js chart as before (zones, tooltip, clickable legend, zoom, PNG, fullscreen, CSV, other views):
//     only its Lines view is drawn over 48 h. It moves up next to the small J / J+1 table of the compared zones.
//   · « J | J+1 » key figures of one zone (France, or the zone chosen at the top), the change J+1 vs J coloured by
//     the site rule (red = rise, green = fall, grey = steady under 0.5 %).
//   · the day-ahead table gets « J+1 » and « J+1 vs J » columns next to « vs J-1 » (sortable).
//   · the yellow « Tomorrow » button gives way to a « J+1 published » chip; the date picker stays.
// Figures are the published ones: daily average = avg, peak = peakAvg, negative hours = negH (never a mean of the
// series, which a 25-hour day would distort).
(function () {
  'use strict';
  if (!window.PKBeta || !window.PKBeta.on) return;
  const daily = document.getElementById('prtab-daily');
  if (!daily || typeof window.renderCCLines !== 'function') return;

  const $ = id => document.getElementById(id);
  const isFr = () => !window.PKI18n || window.PKI18n.lang !== 'en';
  const T = (fr, en) => (isFr() ? fr : en);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // the site's number format (point, thin-space thousands), with a decimal comma in French: also on the canvas,
  // which the page translation does not reach
  const nf = (v, d = 2) => { if (v == null || isNaN(v)) return '–'; const s = window.PK_FMT ? PK_FMT.num(v, d) : Number(v).toFixed(d); return isFr() ? s.replace('.', ',') : s; };
  const sg = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const addDay = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const dLbl = (iso, o) => new Date(iso + 'T12:00:00Z').toLocaleDateString(isFr() ? 'fr-FR' : 'en-GB', Object.assign({ weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' }, o || {}));
  const longLbl = iso => dLbl(iso, { weekday: 'long', day: 'numeric', month: 'long' });
  const slot = (i, n) => { const m = Math.round(i * 1440 / n); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const today = () => (typeof pkTodayISO === 'function' ? pkTodayISO() : new Date().toISOString().slice(0, 10));
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const up = h => (typeof upsampleHourly === 'function' ? upsampleHourly(h || []) : (h || []));
  const RED = '#ED6965', GREEN = '#14D3A9', GREY = '#7A93AB';
  const BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' };
  const kpiZone = () => { const s = $('pk-zone'), v = s && s.value; if (!v || v === 'all') return 'FR'; return BZ[v.toUpperCase()] || v.toUpperCase(); };
  const zoneName = code => { const m = (window.ZONE_META || {})[code]; return (m && m.country) || code; };

  // the site rule for a change: red = rise, green = fall, grey = steady (under 0.5 %)
  function tone(a, b) {
    if (a == null || b == null || isNaN(a) || isNaN(b)) return null;
    const diff = b - a;
    if (Math.abs(diff) < 1e-9) return { d: 'steady', arrow: '=', pct: 0, diff: 0, col: GREY };
    const pct = Math.abs(a) > 1e-9 ? diff / Math.abs(a) * 100 : null;
    if (pct != null && Math.abs(pct) < 0.5) return { d: 'steady', arrow: '=', pct, diff, col: GREY };
    return diff > 0 ? { d: 'rise', arrow: '▲', pct, diff, col: RED } : { d: 'fall', arrow: '▼', pct, diff, col: GREEN };
  }

  // ── the daily files, J and J+1 ──
  const cache = {};
  function getDay(iso) {
    if (!(iso in cache)) {
      cache[iso] = fetch(base() + 'history/daily/' + iso + '.json', { cache: 'no-cache' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => (d && d.zones && !Array.isArray(d.zones) && Object.keys(d.zones).length >= 20 ? d : null))
        .catch(() => null);
    }
    return cache[iso];
  }
  let S = { J: null, J1: null, jd: null, j1d: null, jmd: null };
  const j1Zones = () => (S.J && S.J === window._currentPriceDate && S.j1d ? S.j1d.zones : null);
  let pollT = null, busy = null;

  async function refresh() {
    const J = window._currentPriceDate; if (!J) return;
    const J1 = addDay(J, 1);
    const [jd, j1d, jmd] = await Promise.all([getDay(J), getDay(J1), getDay(addDay(J, -1))]);
    if (window._currentPriceDate !== J) return;
    const changed = S.J !== J || !!S.j1d !== !!j1d;
    S = { J, J1, jd, j1d, jmd };
    if (!j1d) delete cache[J1];            // not out yet: asked again at the next check
    renderKpis(); renderZT(); renderPill(); renderMeta(); renderNote();
    if (changed) {
      if (typeof renderPricesTableBody === 'function') renderPricesTableBody();
      if ((window._ccView || 'lines') === 'lines' && typeof renderCompareChart === 'function') renderCompareChart();
    }
    clearTimeout(pollT);
    // J+1 comes out about 1 pm: while it is missing for a day still to come, look again every 5 minutes
    if (!j1d && J1 >= today()) pollT = setTimeout(refresh, 5 * 60 * 1000);
  }
  const queue = () => { clearTimeout(busy); busy = setTimeout(refresh, 60); };

  // ── layout: J | J+1 cards, then the 48 h chart next to the compared zones' J / J+1 table, then the current blocks ──
  const body = $('hs-body-prices-main');
  const oldKpi = $('kpi-strip');
  const kpiBox = document.createElement('div');
  kpiBox.className = 'kpi-strip pkb-da-kpi'; kpiBox.id = 'pkb-da-kpi';
  const row = document.createElement('div'); row.className = 'pkb-da-row'; row.id = 'pkb-da-row';
  const chartCol = document.createElement('div'); chartCol.className = 'pkb-da-chart'; chartCol.id = 'pkb-da-chart';
  const ztCard = document.createElement('div'); ztCard.className = 'pkb-da-zt'; ztCard.id = 'pkb-da-zt';
  const note = document.createElement('p'); note.className = 'fuel-note pkb-da-note'; note.id = 'pkb-da-note';
  row.append(chartCol, ztCard);
  if (body && oldKpi) {
    body.insertBefore(kpiBox, oldKpi); body.insertBefore(row, oldKpi); body.insertBefore(note, oldKpi);
    // the chart of the compared zones, with its view tabs, title, fullscreen button and shading legend: moved, not copied
    ['cc-tabs-bar', 'cc-title-block', 'cc-chart-wrap', 'cc-shading-legend'].forEach(id => { const el = $(id); if (el) chartCol.appendChild(el); });
    const cap = document.createElement('div'); cap.className = 'pkb-da-cap'; cap.id = 'pkb-da-cap'; chartCol.appendChild(cap);
  }

  function setSectionTitle() {
    const t = document.querySelector('#hs-prices-main .hist-section-title'); if (!t) return;
    const node = [...t.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (node) node.textContent = T('Tableau day-ahead · J et J+1', 'Day-ahead board · J and J+1');
  }
  function renderMeta() {
    setSectionTitle();
    const m = $('pr-daily-board-meta'); if (!m || !S.J) return;
    m.textContent = zoneName(kpiZone()) + ' · ' + dLbl(S.J) + (isFr() ? ' et ' : ' and ') + dLbl(S.J1) + ' · ENTSO-E';
  }

  // ── J | J+1 key figures ──
  function dayFigures(d, code) {
    const z = d && d.zones && d.zones[code]; if (!z) return null;
    const h = up(z.hourly).map(v => (v == null ? null : +v)), n = h.length || 96;
    const valid = h.filter(v => v != null);
    let peak = z.peakAvg;
    if (peak == null && valid.length) { const p = h.filter((v, i) => v != null && i * 24 / n >= 8 && i * 24 / n < 20); peak = p.length ? p.reduce((a, b) => a + b, 0) / p.length : null; }
    const mn = z.min != null ? z.min : (valid.length ? Math.min(...valid) : null);
    const mx = z.max != null ? z.max : (valid.length ? Math.max(...valid) : null);
    const iMin = h.findIndex(v => v != null && Math.abs(v - mn) < 0.005), iMax = h.findIndex(v => v != null && Math.abs(v - mx) < 0.005);
    return { avg: z.avg, peak, min: mn, max: mx, negH: z.negH != null ? z.negH : z.negHours, iMin, iMax, n, spread: mn != null && mx != null ? mx - mn : null };
  }
  const hDec = (...v) => (v.every(x => x == null || Number.isInteger(+x)) ? 0 : 2);
  const at = (i, n) => (i >= 0 ? T('à ', 'at ') + slot(i, n) : '');
  function dual(label, unit, a, b, dec, subA, subB) {
    const t = tone(a, b);
    const chg = !t ? '' : t.arrow === '=' && Math.abs(t.diff) < 1e-9 ? T('= stable vs J', '= steady vs J')
      : t.arrow + ' ' + sg(t.diff, dec) + ' ' + unit + (t.pct != null ? ' · ' + sg(t.pct, 1) + ' %' : '') + ' vs J';
    return `<div class="kpi-card pkb-dual"><div class="kpi-label">${esc(label)} <span class="pkb-u">${esc(unit)}</span></div>
      <div class="pkb-dual-row"><div class="pkb-dual-c"><div class="pkb-dual-k">J</div><div class="kpi-value">${nf(a, dec)}</div>${subA ? `<div class="pkb-dual-s">${esc(subA)}</div>` : ''}</div>
      <div class="pkb-dual-c pkb-j1"><div class="pkb-dual-k">J+1</div><div class="kpi-value">${nf(b, dec)}</div>${subB ? `<div class="pkb-dual-s">${esc(subB)}</div>` : ''}</div></div>
      <div class="kpi-chg">${esc(chg)}</div></div>`;
  }
  // J alone (J+1 not out yet): the change against J-1 first, so kpi-tone colours the card (rise red, fall green)
  function single(label, unit, v, dec, meta, prev) {
    const t = tone(prev, v);
    const chg = !t ? '' : t.arrow === '=' ? T('= stable vs J-1', '= steady vs J-1') : t.arrow + ' ' + sg(t.diff, dec) + ' ' + unit + (t.pct != null ? ' · ' + sg(t.pct, 1) + ' %' : '') + ' vs J-1';
    return `<div class="kpi-card pkb-single"><div class="kpi-label">${esc(label)} · J</div><div class="kpi-value">${nf(v, dec)}<span class="kpi-unit">${esc(unit)}</span></div>${chg ? `<div class="kpi-chg">${esc(chg)}</div>` : ''}<div class="kpi-meta">${esc(meta)}</div></div>`;
  }
  function renderKpis() {
    if (!S.J) return;
    const code = kpiZone(), a = dayFigures(S.jd, code), b = j1Zones() ? dayFigures(S.j1d, code) : null, p = dayFigures(S.jmd, code) || {};
    if (!a) { kpiBox.innerHTML = ''; return; }
    if (b) {
      kpiBox.classList.remove('pkb-wait');
      kpiBox.innerHTML =
        dual(T('Prix base', 'Baseload'), '€/MWh', a.avg, b.avg, 2) +
        dual(T('Pointe 8h-20h', 'Peak 8am-8pm'), '€/MWh', a.peak, b.peak, 2) +
        dual(T('Min ¼ h', 'Min ¼ h'), '€/MWh', a.min, b.min, 2, at(a.iMin, a.n), at(b.iMin, b.n)) +
        dual(T('Max ¼ h', 'Max ¼ h'), '€/MWh', a.max, b.max, 2, at(a.iMax, a.n), at(b.iMax, b.n)) +
        dual(T('Heures négatives', 'Negative hours'), 'h', a.negH, b.negH, hDec(a.negH, b.negH)) +
        dual(T('Écart max − min', 'Max − min spread'), '€/MWh', a.spread, b.spread, 2);
    } else {
      kpiBox.classList.add('pkb-wait');
      const when = S.J1 > addDay(today(), 1) || S.J > today() ? T('attendu le ', 'expected on ') + dLbl(S.J) + T(' vers 13h', ' about 1 pm') : T('attendu vers 13h', 'expected about 1 pm');
      kpiBox.innerHTML =
        single(T('Prix base', 'Baseload'), '€/MWh', a.avg, 2, T('pointe ', 'peak ') + nf(a.peak), p.avg) +
        single(T('Min ¼ h', 'Min ¼ h'), '€/MWh', a.min, 2, at(a.iMin, a.n), p.min) +
        single(T('Max ¼ h', 'Max ¼ h'), '€/MWh', a.max, 2, at(a.iMax, a.n), p.max) +
        single(T('Heures nég.', 'Negative h'), 'h', a.negH, hDec(a.negH, p.negH), T('écart ', 'spread ') + nf(a.spread) + ' €/MWh', p.negH) +
        `<div class="kpi-card pkb-wait-card"><div class="kpi-label">J+1 · ${esc(dLbl(S.J1))}</div><div class="kpi-value">${esc(when)}</div><div class="kpi-meta">${T('prix du lendemain pas encore publiés', 'next day’s prices not published yet')}</div></div>`;
    }
  }

  // ── J / J+1 table of the compared zones (next to the chart) ──
  function renderZT() {
    const data = window._pricesSorted || [], sel = window._compareZones || new Set(['FR']);
    const j1 = j1Zones(), kz = kpiZone();
    const rows = data.filter(z => sel.has(z.code)).slice().sort((a, b) => (b.today || 0) - (a.today || 0));
    const wait = S.J1 ? (S.J1 > addDay(today(), 1) || S.J > today() ? T('le ', 'on ') + dLbl(S.J) + T(' vers 13h', ' about 1 pm') : T('vers 13h', 'about 1 pm')) : '–';
    ztCard.innerHTML = `<div class="fuel-card-head"><div><div class="table-title">${rows.length} ${T('zones · moyenne J et J+1', 'zones · average J and J+1')}</div>
      <div class="fuel-card-sub">${T('€/MWh · moyenne publiée (avg) · zones choisies dans le filtre de zones', '€/MWh · published average (avg) · zones picked in the zone filter')}</div></div><span class="source-badge">ENTSO-E</span></div>
      <table class="pkb-zt" id="pkb-zt-table"><thead><tr><th>Zone</th><th>J</th><th>J+1</th><th>J+1 vs J</th></tr></thead><tbody>` +
      rows.map(z => {
        const b = j1 && j1[z.code] ? j1[z.code].avg : null, t = tone(z.today, b);
        return `<tr class="${z.code === kz ? 'pkb-zt-on' : ''}"><td>${esc(z.code)}</td><td class="pkb-zt-j">${nf(z.today)}</td>
          <td class="pkb-zt-j1">${b != null ? nf(b) : `<span class="pkb-zt-wait">${esc(wait)}</span>`}</td>
          <td style="color:${t ? t.col : GREY}">${t ? t.arrow + ' ' + (t.pct != null ? sg(t.pct, 1) + ' %' : sg(t.diff)) : '–'}</td></tr>`;
      }).join('') + '</tbody></table>';
  }

  // ── the chip next to the date picker (replaces the « Tomorrow » button) and ‹ › day steps ──
  function renderPill() {
    const wrap = $('date-picker-wrap-hdr'); if (!wrap) return;
    let prev = $('pkb-day-prev'), next = $('pkb-day-next'), pill = $('pkb-j1-pill');
    if (!pill) {
      prev = document.createElement('button'); prev.type = 'button'; prev.id = 'pkb-day-prev'; prev.className = 'pkb-day-step'; prev.textContent = '‹';
      next = document.createElement('button'); next.type = 'button'; next.id = 'pkb-day-next'; next.className = 'pkb-day-step'; next.textContent = '›';
      pill = document.createElement('span'); pill.id = 'pkb-j1-pill'; pill.className = 'pkb-j1-pill';
      wrap.parentNode.insertBefore(prev, wrap); wrap.parentNode.insertBefore(next, wrap.nextSibling); next.parentNode.insertBefore(pill, next.nextSibling);
      prev.addEventListener('click', () => { if (S.J && typeof dpSelect === 'function') dpSelect(addDay(S.J, -1)); });
      next.addEventListener('click', () => { if (S.J && typeof dpSelect === 'function' && !next.disabled) dpSelect(addDay(S.J, 1)); });
    }
    prev.title = T('Jour de livraison précédent', 'Previous delivery day');
    next.title = T('Jour de livraison suivant', 'Next delivery day');
    // the last day J can be: today, or tomorrow once its auction is out (its J+1 then comes the day after)
    const last = window.PK_TOMORROW && window.PK_TOMORROW > today() ? window.PK_TOMORROW : today();
    next.disabled = !S.J || S.J >= last;
    pill.className = 'pkb-j1-pill';
    if (S.j1d && S.J1 && S.J1 >= addDay(today(), 1)) {
      pill.innerHTML = 'J+1<span class="pkb-pl-x">' + esc(T(' publié · ', ' published · ') + dLbl(S.J1)) + '</span>';
      pill.classList.add('on'); pill.hidden = false;
      pill.title = T('Prix day-ahead du lendemain publiés : ils sont à droite de minuit sur la courbe, et dans les cartes et le tableau', 'Next-day day-ahead prices are out: right of midnight on the chart, and in the cards and table');
    } else if (!S.j1d && S.J1 && S.J1 >= today()) {
      pill.innerHTML = 'J+1<span class="pkb-pl-x">' + esc(T(' vers 13h', ' about 1 pm')) + '</span>';
      pill.hidden = false; pill.title = T('Les prix du lendemain sont publiés vers 13h (heure de Paris)', 'Next-day prices come out about 1 pm (Paris time)');
    } else pill.hidden = true;
  }

  function renderNote() {
    if (!S.J) return;
    const files = 'data/history/daily/' + S.J + '.json' + (S.j1d ? T(' et ', ' and ') + S.J1 + '.json' : '');
    note.innerHTML = T('<b>Source :</b> prix day-ahead ENTSO-E Transparency (courbe, cartes et tableaux), fichiers ',
      '<b>Source:</b> ENTSO-E Transparency day-ahead prices (chart, cards and tables), files ') + esc(files) +
      T(', jours de livraison en heure de Paris. J = jour choisi, J+1 = lendemain (publié vers 13h). Base = moyenne publiée du jour (avg) ; pointe 8h-20h publiée (peakAvg) ; min et max sur les quarts d’heure ; heures négatives = négH publié ; écart = max − min. Variation J+1 vs J en €/MWh et en % : rouge = hausse, vert = baisse, gris = stable sous 0,5 %. Cartes : ',
        ', delivery days in Paris time. J = chosen day, J+1 = next day (out about 1 pm). Baseload = published daily average (avg); peak 8am-8pm published (peakAvg); min and max over the quarter-hours; negative hours = published negH; spread = max − min. Change J+1 vs J in €/MWh and %: red = rise, green = fall, grey = steady under 0.5 %. Cards: ') +
      esc(zoneName(kpiZone())) + '.';
    const cap = $('pkb-da-cap');
    if (cap) cap.textContent = (window._ccView || 'lines') === 'lines'
      ? T('Courbes : J puis J+1 à la suite sur 48 h · trait vertical = minuit · J+1 sur fond teinté · pointillés fins = moyenne publiée (avg) de chaque jour et zone · trait jaune = maintenant. Source : ENTSO-E.',
          'Curves: J then J+1 one after the other over 48 h · vertical line = midnight · J+1 on a tinted background · thin dots = published average (avg) of each day and zone · yellow line = now. Source: ENTSO-E.')
      : T('Cette vue porte sur J seul. Source : ENTSO-E.', 'This view is about J alone. Source: ENTSO-E.');
  }

  // ── the Lines view over 48 h (same chart, same tools) ──
  function hatchPlugin(n0, hasJ1) {
    return {
      id: 'pkbJ1Hatch',
      beforeDatasetsDraw(chart) {
        const { ctx, chartArea: a, scales: { x } } = chart; if (!x || !a) return;
        const sc = (from, n) => [[7, 9, 'rgba(232,160,32,0.05)'], [11, 14, 'rgba(0,212,168,0.04)'], [17, 21, 'rgba(232,160,32,0.05)']].forEach(([f, t, c]) => {
          const x0 = x.getPixelForValue(from + f * n / 24), x1 = x.getPixelForValue(from + t * n / 24); ctx.fillStyle = c; ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top); });
        ctx.save();
        sc(0, n0); if (hasJ1) sc(n0, x.max - n0 + 1);
        if (!hasJ1) {
          const x0 = Math.max(a.left, x.getPixelForValue(n0)), x1 = a.right, hgt = a.bottom - a.top;
          if (x1 > x0) {
            ctx.beginPath(); ctx.rect(x0, a.top, x1 - x0, hgt); ctx.clip();
            ctx.strokeStyle = 'rgba(122,147,171,0.22)'; ctx.lineWidth = 1; ctx.beginPath();
            for (let s = x0 - hgt; s < x1; s += 9) { ctx.moveTo(s, a.bottom); ctx.lineTo(s + hgt, a.top); }
            ctx.stroke();
          }
        }
        ctx.restore();
      },
    };
  }
  let lastX = null;
  const rgba = (hex, al) => (typeof _hexToRgba === 'function' && /^#/.test(hex || '') ? _hexToRgba(hex, al) : hex);

  window.renderCCLines = function (data, selected) {
    const J = window._currentPriceDate || today(), J1 = addDay(J, 1), j1 = j1Zones();
    const first = data.find(z => selected.has(z.code));
    const n0 = first && first.hourly && first.hourly.length ? first.hourly.length : 96;
    const f1 = j1 && first && j1[first.code] ? up(j1[first.code].hourly) : null;
    const n1 = f1 && f1.length ? f1.length : n0;
    const dj = dLbl(J), dj1 = dLbl(J1);
    const labels = Array.from({ length: n0 }, (_, i) => 'J · ' + dj + ' · ' + slot(i, n0)).concat(Array.from({ length: n1 }, (_, i) => 'J+1 · ' + dj1 + ' · ' + slot(i, n1)));
    const fit = (arr, n) => { const o = (arr || []).slice(0, n); while (o.length < n) o.push(null); return o; };
    const datasets = [], ann = { zeroLine: ccZeroLineAnnotation() };
    const zs = data.filter(z => selected.has(z.code)), one = zs.length === 1, kz = kpiZone();
    zs.forEach(z => {
      const i = data.indexOf(z), col = ccZoneColor(z.code, data, i);
      const b = j1 && j1[z.code] ? fit(up(j1[z.code].hourly), n1) : Array(n1).fill(null);
      datasets.push({
        label: `${z.code} · ${z.name}`, data: fit(z.hourly, n0).concat(b), borderColor: col, borderWidth: 2,
        pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: col, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2,
        fill: false, tension: 0, spanGaps: false,
      });
      // published average of each day, a thin dotted line in the zone's colour
      const lab = (txt) => ({ display: one, content: txt, position: 'start', backgroundColor: 'transparent', color: C_TX2, font: { size: 10, family: "'JetBrains Mono', monospace" }, yAdjust: -8, padding: 0 });
      if (z.today != null) ann['avgJ_' + z.code] = { type: 'line', xMin: 0, xMax: n0 - 1, yMin: z.today, yMax: z.today, borderColor: rgba(col, 0.75), borderWidth: 1, borderDash: [2, 3], label: lab(T('moy. ', 'avg ') + nf(z.today)) };
      if (j1 && j1[z.code] && j1[z.code].avg != null) { const v = j1[z.code].avg; ann['avgJ1_' + z.code] = { type: 'line', xMin: n0, xMax: n0 + n1 - 1, yMin: v, yMax: v, borderColor: rgba(col, 0.75), borderWidth: 1, borderDash: [2, 3], label: lab(T('moy. ', 'avg ') + nf(v)) }; }
    });
    // J+1 half: tinted once published, waiting label before
    const kzz = zs.find(z => z.code === kz) || (one ? zs[0] : null);
    const t = kzz && j1 && j1[kzz.code] ? tone(kzz.today, j1[kzz.code].avg) : null;
    ann.j1Half = {
      type: 'box', xMin: n0, xMax: n0 + n1 - 1, backgroundColor: j1 ? 'rgba(125,211,252,0.06)' : 'rgba(122,147,171,0.04)', borderWidth: 0, drawTime: 'beforeDatasetsDraw',
      label: j1 ? { display: c => !!t && wide(c), content: t ? `${kzz.code} ${t.arrow} ${sg(t.diff)} €/MWh${t.pct != null ? ' · ' + sg(t.pct, 1) + ' %' : ''} vs J` : '', position: { x: 'end', y: 'end' }, color: t ? t.col : GREY, font: { size: 10, weight: '600', family: "'JetBrains Mono', monospace" }, xAdjust: -6, yAdjust: -6 }
        : { display: true, content: J1 > today() || J1 === today() ? T('J+1 publié vers 13h', 'J+1 out about 1 pm') : T('J+1 non disponible', 'J+1 not available'), position: 'center', color: C_TX2, font: { size: 12, weight: '600' } },
    };
    ann.midnight = { type: 'line', xMin: n0, xMax: n0, borderColor: 'rgba(184,201,217,0.55)', borderWidth: 1,
      label: { display: c => wide(c), content: T('minuit', 'midnight') + ' · ' + dLbl(J, { weekday: undefined }) + ' → ' + dLbl(J1, { weekday: undefined }), position: 'end', backgroundColor: 'rgba(15,20,25,0.75)', color: C_TX2, font: { size: 10, family: "'JetBrains Mono', monospace" }, padding: { top: 2, bottom: 2, left: 5, right: 5 }, yAdjust: 2 } };
    const now = nowLineAnnotation({ slots: n0, labels, chartDate: J, mode: 'compare' });
    if (now) {
      const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
      now.label.content = T('MAINTENANT ', 'NOW ') + p.hour + ':' + p.minute; now.label.position = 'end'; now.label.yAdjust = -4; 
      ann.nowLine = now;
    }
    const stepOf = ch => (!ch ? 3 : ch.width < 400 ? 12 : ch.width < 640 ? 6 : 3);
    const wide = c => !c || !c.chart || c.chart.width >= 440;
    const tickInfo = (i) => { const inJ = i < n0, k = inJ ? i : i - n0, n = inJ ? n0 : n1; return { k, per: n / 24, inJ }; };
    // the hour ticks (every 3 h, 6 h on a narrow chart) and the day under 0h: also given to the fullscreen copy,
    // which copies the chart's settings without their functions
    const xScale = () => ({ grid: { color: c => { const ch = c.chart, ti = tickInfo(c.index); return ti.k % (ti.per * stepOf(ch)) === 0 ? GRID.color : 'transparent'; }, drawTicks: false },
            ticks: { color: C_TX3, font: { size: 9 }, autoSkip: false, maxRotation: 0,
              callback: function (v, i) { const ti = tickInfo(i), st = ti.per * stepOf(this.chart); if (ti.k % st !== 0) return null; const h = Math.round(ti.k / ti.per);
                const w = this.chart.width >= 640;
                return ti.k === 0 ? [h + 'h', (ti.inJ ? 'J · ' + (w ? longLbl(J) : dLbl(J)) : 'J+1 · ' + (w ? longLbl(J1) : dLbl(J1)))] : h + 'h'; } } });
    lastX = xScale;
    mkChart('price-compare-canvas', {
      type: 'line',
      data: { labels, datasets },
      plugins: [hatchPlugin(n0, !!j1)],
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 },
            onClick: (e, item, legend) => { if (typeof window.pkLegendFocusClick === 'function') window.pkLegendFocusClick(e, item, legend); } },
          tooltip: { mode: 'index', intersect: false, callbacks: {
            title: c => c[0].label,
            label: c => { const v = c.raw; if (v == null) return null; return ` ${c.dataset.label}: ${v.toFixed(1)} €/MWh`; } } },
          zoom: ZOOM_CFG,
          annotation: { annotations: ann },
          // when its latest price is from, under the chart; late when J+1 is still missing after 14:30 (js/pk-chart-system.js)
          pkFresh: { rhythm: 'da' },
        },
        scales: {
          x: xScale(),
          y: { grid: GRID, ticks: { color: C_TX3, callback: v => v.toFixed(0) }, title: { display: true, text: '€/MWh', color: C_TX3, font: { size: 9 } }, grace: '12%' },
        },
      },
    });
  };

  const origFS = window.ccOpenFullscreen;
  if (typeof origFS === 'function') {
    window.ccOpenFullscreen = function () {
      const r = origFS.apply(this, arguments);
      if ((window._ccView || 'lines') === 'lines' && lastX) setTimeout(() => {
        const o = $('pk-fs-overlay'), cv = o && o.querySelector('canvas'), ch = cv && window.Chart && Chart.getChart(cv);
        if (!ch || ch.config.type !== 'line') return;
        const x = lastX(); x.ticks.font = { size: 12 };
        ch.options.scales.x = Object.assign(ch.options.scales.x || {}, x); ch.update('none');
      }, 250);
      return r;
    };
  }

  // titles of the Lines view (inline and fullscreen)
  const origTitle = window._ccSetTitle;
  if (typeof origTitle === 'function') {
    window._ccSetTitle = function (view) {
      origTitle.apply(this, arguments);
      if ((view || 'lines') !== 'lines') return;
      const J = window._currentPriceDate || today(), J1 = addDay(J, 1);
      const title = T('Prix quart-horaire · J puis J+1 sur 48 h', 'Quarter-hour prices · J then J+1 over 48 h');
      const sub = dLbl(J, { year: 'numeric' }) + ' → ' + dLbl(J1, { year: 'numeric' }) + T(' · €/MWh · heure de Paris · ', ' · €/MWh · Paris time · ') + (j1Zones() ? T('2 × 96 quarts d’heure à la suite', '2 × 96 quarter-hours in a row') : T('J+1 publié vers 13h', 'J+1 out about 1 pm')) + ' · ENTSO-E';
      ['cc-title', 'cc-fs-title'].forEach(id => { const e = $(id); if (e) e.textContent = title; });
      ['cc-subtitle', 'cc-fs-subtitle'].forEach(id => { const e = $(id); if (e) e.textContent = sub; });
    };
  }

  // the compared zones change → the J / J+1 table follows; a view change → the caption follows
  const origRCC = window.renderCompareChart;
  if (typeof origRCC === 'function') window.renderCompareChart = function () { const r = origRCC.apply(this, arguments); renderZT(); renderNote(); return r; };
  // a new date (date picker, ‹ ›, fullscreen date) → J+1 of that date
  const origRPT = window.renderPricesTable;
  if (typeof origRPT === 'function') window.renderPricesTable = function () { const r = origRPT.apply(this, arguments); queue(); return r; };
  document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) setTimeout(() => { renderKpis(); renderZT(); renderMeta(); renderNote(); }, 300); });

  // ── « J+1 » and « J+1 vs J » columns in the day-ahead table, next to « vs J-1 » ──
  const sortVal = (z, key) => {
    const j1 = j1Zones(), b = j1 && j1[z.code] ? j1[z.code].avg : null;
    if (key === 'j1') return b == null ? -Infinity : b;
    const t = tone(z.today, b); return !t ? -Infinity : t.pct != null ? t.pct : t.diff;
  };
  function addCols() {
    const tbl = $('prices-table'); if (!tbl) return;
    tbl.classList.add('pkb-j1');
    const hr = tbl.querySelector('thead tr');
    if (hr && !hr.querySelector('.pkb-j1-th')) {
      const vs = [...hr.children].find(th => th.getAttribute('onclick') === "sortPricesTable('vsYday')");
      if (vs) {
        const a = document.createElement('th'), b = document.createElement('th');
        a.className = b.className = 'pkb-j1-th';
        a.setAttribute('onclick', "sortPricesTable('j1')"); b.setAttribute('onclick', "sortPricesTable('j1vs')");
        a.style.cssText = b.style.cssText = 'width:7%;cursor:pointer;user-select:none;text-align:right';
        a.title = T('Moyenne publiée du lendemain (avg)', 'Next day’s published average (avg)');
        b.title = T('Variation de la moyenne J+1 par rapport à J', 'Change of the J+1 average against J');
        a.innerHTML = 'J+1<br><span style="color:var(--tx3);font-weight:400;font-size:9px">€/MWh</span> <span style="opacity:.4">↕</span>';
        b.innerHTML = 'J+1 VS J<br><span style="color:var(--tx3);font-weight:400;font-size:9px">%</span> <span style="opacity:.4">↕</span>';
        vs.after(a, b);
      }
    }
    const j1 = j1Zones(), data = window._pricesSorted || [];
    const wait = S.J1 && S.J1 >= today() ? T('vers 13h', 'about 1 pm') : '–';
    tbl.querySelectorAll('tbody tr.zone-row').forEach(tr => {
      if (tr.querySelector('.pkb-j1-td')) return;
      const z = data[+tr.dataset.rowIdx]; const cell = tr.children[5]; if (!z || !cell) return;
      const b = j1 && j1[z.code] ? j1[z.code].avg : null, t = tone(z.today, b);
      const c1 = document.createElement('td'), c2 = document.createElement('td');
      c1.className = c2.className = 'pkb-j1-td';
      c1.style.cssText = "font-family:'JetBrains Mono',monospace;text-align:right;color:" + (b != null ? 'var(--tx)' : 'var(--tx3)');
      c1.textContent = b != null ? nf(b) : wait;
      c2.style.cssText = "font-family:'JetBrains Mono',monospace;text-align:right;color:" + (t ? t.col : GREY);
      c2.textContent = t ? t.arrow + ' ' + (t.pct != null ? sg(t.pct, 1) + ' %' : sg(t.diff)) : '–';
      cell.after(c1, c2);
    });
    tbl.querySelectorAll('tbody td[colspan="13"]').forEach(td => td.setAttribute('colspan', '15'));
  }
  const origBody = window.renderPricesTableBody;
  if (typeof origBody === 'function') window.renderPricesTableBody = function () { const r = origBody.apply(this, arguments); addCols(); return r; };
  const origSort = window.sortPricesTable;
  if (typeof origSort === 'function') {
    window.sortPricesTable = function (key) {
      if (key !== 'j1' && key !== 'j1vs') return origSort.apply(this, arguments);
      const data = window._pricesSorted; if (!data) return;
      window._pricesSortDir = window._pricesSortDir || {};
      const asc = window._pricesSortDir[key] !== 'asc';
      window._pricesSortDir[key] = asc ? 'asc' : 'desc';
      document.querySelectorAll('#prices-table-wrap th span').forEach(s => { if (s.textContent === '↑' || s.textContent === '↓') s.textContent = '↕'; s.style.opacity = '.4'; });
      const th = [...document.querySelectorAll('#prices-table-wrap th')].find(x => x.getAttribute('onclick') === `sortPricesTable('${key}')`);
      if (th) { const sp = [...th.querySelectorAll('span')].pop(); if (sp) { sp.textContent = asc ? '↑' : '↓'; sp.style.opacity = '1'; } }
      window._pricesSorted = [...data].sort((a, b) => { const va = sortVal(a, key), vb = sortVal(b, key); return asc ? (va > vb ? 1 : va < vb ? -1 : 0) : (va < vb ? 1 : va > vb ? -1 : 0); });
      renderPricesTableBody();
    };
  }

  setSectionTitle();
  if (window._currentPriceDate) { if (typeof renderPricesTableBody === 'function') renderPricesTableBody(); queue(); }
})();
