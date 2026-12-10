// ════════════════════════════════════════════════════════════════════
// BETA · the two carbon pages, linked (owner, notes 29 and 44, mockups of 5 Dec. 2026), loaded by js/beta.js when the
// beta is on.
//  · Outils › Empreinte carbone (tools/carbon): three steps on one screen, a result without a file (an Enedis national
//    profile or the tool's office example, scaled to the MWh typed), the result right under the input, « your hours and
//    the grid's », one costed action per result; 7 tabs → 3 (Calculation, Detail, CSRD report): the former tabs stay,
//    folded under the result and open in Detail.
//  · Système › Intensité carbone (system/carbon): tomorrow's green hours (indicative, with the replay error shown),
//    today measured (the dashboard chart « France CO₂ intensity », frs-co2), the countries over 30 days, the trend
//    (a month against the same month a year before) and the link with the price; the live board stays, folded.
//  · One convention switch on both pages, « Scope 2 · RTE » (combustion) or « Cycle de vie (GIEC) », kept in this browser
//    (localStorage pk-co2-conv), written next to every g/kWh.
// Every figure comes from a data file: data/carbon_insights.json (scripts/build_carbon_insights.py), data/history/rte,
// data/enedis_profiles (scripts/fetch_enedis_profiles.py), and the tool's own computation (js/tool-carbon.js).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const $ = id => document.getElementById(id);
  const EN = () => !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN() ? en : fr);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (v, d = 1) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN() ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => (v == null || isNaN(v)) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const arrow = v => v > 0 ? '▲' : v < 0 ? '▼' : '=';
  const get = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const hh = h => String(h).padStart(2, '0') + 'h';
  const day = (iso, o) => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', Object.assign({ timeZone: 'UTC' }, o)) : '';
  const dLong = iso => day(iso, { weekday: 'long', day: 'numeric', month: 'long' });
  const dShort = iso => day(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  const dDM = iso => day(iso, { day: 'numeric', month: 'short' });
  const mName = (ym, y = true) => new Date(ym + '-15T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', Object.assign({ month: 'short', timeZone: 'UTC' }, y ? { year: '2-digit' } : {}));
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } return v; };

  // the pages' own styles here rather than in css/beta.css: since 4 Dec. 2026 an unclosed @media block (line ~687) keeps
  // every rule written after it from applying outside a phone with reduced motion
  const st = document.createElement('style'); st.id = 'pkb-carbon-css';
  st.textContent = `
html.pk-beta #cf-sumbar { display: none !important; }
.pkb-cf3 { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, .9fr); align-items: start; }
.pkb-cf3 .pkb-chips { display: flex; flex-wrap: wrap; gap: 6px; height: auto; margin-bottom: 10px; }
.pkb-cf3 .pkb-chips .pk-gf-btn { flex: 0 0 auto; height: auto; white-space: nowrap; border-radius: 6px; }
.pkb-cf3 .cf-contracts > summary, .pkb-cf3 .cf-contracts .cf-opt { font-size: 12px; line-height: 1.45; }
.pkb-cf3 details.pk-howto { margin-top: 12px; }
.pkb-cf3 .cf-contracts { margin-top: 10px; }
.pkb-cf3 .cf-grid { grid-template-columns: minmax(0, 1fr); margin: 10px 0 0; }
.pkb-cf3 #cf-status { display: block; margin-bottom: 10px; }
.pkb-conv .pk-gf-btn { white-space: nowrap; }
.pkb-ci-bridge { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.pkb-ci-bridge-t { flex: 1 1 320px; min-width: 0; }
.pkb-act td { white-space: normal; overflow-wrap: anywhere; vertical-align: top; }
.pkb-act td a { color: var(--accent) !important; text-decoration: none; white-space: nowrap; }
details.pkb-meth { margin-top: 8px; }
@media (max-width: 1100px) { .pkb-cf3 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .pkb-cf3 > :last-child { grid-column: 1 / -1; } }
@media (max-width: 700px) { .pkb-cf3 { grid-template-columns: minmax(0, 1fr); } .pkb-conv .pk-gf-btn { white-space: normal; } #ci-cty-tab .fuel-table { min-width: 0 !important; } #ci-cty-tab .fuel-table th { white-space: normal; } #ci-cty-tab .fuel-table th, #ci-cty-tab .fuel-table td { padding-left: 5px; padding-right: 5px; font-size: 11px; } .pkb-act col:last-child { width: 120px !important; } }
`;
  document.head.appendChild(st);

  // ── the convention, shared by the two pages ──
  const conv = () => ls('pk-co2-conv') === 'lca' ? 'lca' : 'rte';
  const convTag = c => (c || conv()) === 'lca' ? T('cycle de vie (GIEC)', 'life cycle (IPCC)') : 'Scope 2 · RTE';
  const convSeg = () => '<div class="pk-gf-group pkb-conv" role="group" aria-label="' + T('Convention des g CO₂/kWh', 'Convention of the g CO₂/kWh') + '">' +
    '<button type="button" class="pk-gf-btn" data-conv="rte" title="' + T('Émissions directes de la combustion publiées par RTE (nucléaire, éolien, solaire, hydraulique à 0) : la base du GHG Protocol Scope 2 location-based', 'Direct emissions of combustion published by RTE (nuclear, wind, solar, hydro at 0): the base of the GHG Protocol Scope 2 location-based') + '">Scope 2 · RTE</button>' +
    '<button type="button" class="pk-gf-btn" data-conv="lca" title="' + T('Le même mix, en cycle de vie (facteurs GIEC AR5 : construction et combustible compris, nucléaire 12 g, solaire 45 g)', 'The same mix, life cycle (IPCC AR5 factors: construction and fuel included, nuclear 12 g, solar 45 g)') + '">' + T('Cycle de vie (GIEC)', 'Life cycle (IPCC)') + '</button></div>';
  const paintConv = () => document.querySelectorAll('.pkb-conv .pk-gf-btn').forEach(b => { const on = b.dataset.conv === conv(); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.pkb-conv .pk-gf-btn'); if (!b || b.dataset.conv === conv()) return;
    ls('pk-co2-conv', b.dataset.conv); paintConv();
    document.dispatchEvent(new CustomEvent('pk-co2-conv', { detail: b.dataset.conv }));
  });

  // ── pieces of the site (classes of Markets › Day-ahead) ──
  const ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>';
  const CHEV = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const sec = (id, title, meta, body, collapsed) => '<div class="hist-section hist-section-strong' + (collapsed ? ' collapsed' : '') + '" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')"><div class="hist-section-title">' + ICO + title +
    '<span class="pk-hs-meta" id="' + id + '-meta">' + meta + '</span></div>' + CHEV + '</div><div class="hist-section-body open" id="' + id + '-body">' + body + '</div></div>';
  const card = (cid, title, sub, src, h) => '<div class="chart-container fuel-card" id="' + cid + '-card"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div><div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div><span class="source-badge">' + src + '</span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '" style="width:100%;height:' + h + 'px"></canvas></div></div>';
  const kpi = (label, val, unit, meta) => '<div class="kpi-card"><div class="kpi-label">' + label + '</div><div class="kpi-value">' + val + '<span class="kpi-unit">' + (unit || '') + '</span></div><div class="kpi-meta">' + (meta || '') + '</div></div>';
  const meth = html => '<details class="pk-howto pkb-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="fuel-note">' + html + '</div></details>';
  const note = html => '<div class="fuel-note">' + html + '</div>';
  const ds = (o) => Object.assign({ pkKeepColor: true, borderWidth: 0 }, o);
  const axis = (title, extra) => (typeof _fuelAxis === 'function' ? _fuelAxis(title, extra) : Object.assign({ title: { display: true, text: title } }, extra || {}));
  const draw = (cid, cfg, file) => { if (typeof _fuelChart !== 'function' || !$(cid)) return null; const old = window.Chart && Chart.getChart($(cid)); if (old) old.destroy(); return _fuelChart(cid, cfg, file); };
  const legend = () => ({ display: true, position: 'bottom', labels: { color: typeof C_TX2 !== 'undefined' ? C_TX2 : '#B8C9D9', font: { size: 10 }, boxWidth: 10, padding: 10 } });
  const GREEN = '#14D3A9', RED = '#ED6965', NEUTRAL = '#7A93AB', LINE = '#E8EEF4';
  const rg = (hex, a) => typeof rgba === 'function' ? rgba(hex, a) : hex;

  // ════════════════════════════════════════════════════════════════════
  // 1 · Système › Intensité carbone
  // ════════════════════════════════════════════════════════════════════
  (function intensity() {
    const pg = $('page-carbonintensity'), board = $('carb-board-section'); if (!pg || !board) return;
    const f = pg.querySelector('.pr-tabs-bar-filters');
    if (f) f.innerHTML = convSeg() + '<span class="updated-badge">RTE éCO2mix · ENTSO-E · ' + T('day-ahead', 'day-ahead') + '</span>';
    const html =
      sec('hs-ci-tmr', T('Demain · heures vertes', 'Tomorrow · green hours'), T('France · prévision indicative', 'France · indicative forecast'),
        '<div class="kpi-strip fuel-kpis" id="ci-tmr-kpi"></div>' +
        card('ci-tmr', T('Demain heure par heure · intensité estimée et prix day-ahead', 'Tomorrow hour by hour · estimated intensity and day-ahead price'), '', 'RTE · ENTSO-E', 280) +
        '<div id="ci-tmr-note"></div>') +
      sec('hs-ci-today', T('Aujourd’hui · mesuré', 'Today · measured'), T('France · quart d’heure · RTE éCO2mix', 'France · quarter-hour · RTE éCO2mix'),
        card('ci-frs-co2', T('Intensité CO₂ de la France', 'France CO₂ intensity'), 'g CO₂/kWh', 'RTE éCO2mix', 260) +
        note(T('Source : RTE éCO2mix, taux de CO₂ au quart d’heure (émissions directes, Scope 2 · RTE, quelle que soit la convention choisie) · le graphique « Intensité CO₂ de la France » des tableaux de bord.', 'Source: RTE éCO2mix, CO₂ rate every quarter-hour (direct emissions, Scope 2 · RTE, whatever the convention chosen) · the dashboards’ « France CO₂ intensity » chart.'))) +
      sec('hs-ci-cty', T('Comparaison des pays', 'Countries compared'), T('France et cinq voisins · cycle de vie', 'France and five neighbours · life cycle'),
        '<div class="fuel-grid-2">' + card('ci-cty', T('Intensité de la production · dernier jour et 30 jours', 'Generation intensity · last day and 30 days'), '', 'ENTSO-E', 270) +
        '<div class="table-wrap" id="ci-cty-tab"></div></div><div id="ci-cty-note"></div>') +
      sec('hs-ci-trend', T('Tendance et lien avec le prix', 'Trend and link with the price'), T('France · RTE éCO2mix et day-ahead', 'France · RTE éCO2mix and day-ahead'),
        '<div class="kpi-strip fuel-kpis" id="ci-trend-kpi"></div><div class="fuel-grid-2">' +
        card('ci-trend', T('France · intensité mois par mois, 12 mois', 'France · intensity month by month, 12 months'), '', 'RTE éCO2mix', 270) +
        card('ci-link', T('Plus vert = moins cher ? · 90 jours', 'Greener = cheaper? · 90 days'), '', 'RTE · ENTSO-E', 270) + '</div><div id="ci-trend-note"></div>') +
      sec('hs-ci-site', T('Pour votre site', 'For your site'), T('lien vers Outils › Empreinte carbone', 'link to Tools › Carbon footprint'), '<div class="chart-container fuel-card pkb-ci-bridge" id="ci-site"></div>');
    board.insertAdjacentHTML('beforebegin', html);
    // the live board stays, folded, with its title in the page's words
    const t = board.querySelector('.hist-section-title'), tn = t && [...t.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (tn) tn.textContent = T('Tableau carbone · zones en direct', 'Carbon board · live zones');
    board.classList.add('collapsed');
    const head = board.querySelector('.hist-section-header');
    if (head) head.addEventListener('click', e => { if (e.target.closest('input, button, select, a')) return; toggleStrongSection('carb-board-section'); });

    let D = null, drawn = false, frs = null;
    async function render() {
      if (!pg.classList.contains('active')) return;
      paintConv();
      if (!D) D = await get('data/carbon_insights.json');
      if (!D || !D.conv) { $('ci-tmr-kpi').innerHTML = note(T('Données carbone indisponibles pour l’instant.', 'Carbon data not available for now.')); return; }
      const c = conv(), C = D.conv[c] || {}, tag = convTag(c);
      tomorrow(C, tag); countries(); trend(C, tag); site();
      if (!drawn) { drawn = true; today(); }
    }
    function tomorrow(C, tag) {
      const t = C.tomorrow, ref = C.ref, rp = C.replay, P = D.tomorrow && D.tomorrow.price;
      if (!t) { $('ci-tmr-kpi').innerHTML = note(T('Les prévisions de demain ne sont pas encore publiées (les GRT les publient dans la journée).', 'Tomorrow’s forecasts are not published yet (the TSOs publish them during the day).')); return; }
      $('hs-ci-tmr-meta').textContent = T('France · ', 'France · ') + dLong(t.day) + T(' · prévision indicative · ', ' · indicative forecast · ') + tag;
      const g = t.green, gi = g.map(h => t.int[h]), hmax = t.int.indexOf(Math.max(...t.int));
      const contiguous = g.every((h, i) => !i || h === g[i - 1] + 1);
      const gTxt = contiguous ? hh(g[0]) + '–' + hh(g[g.length - 1] + 1) : g.map(hh).join(', ');
      const gp = P ? g.reduce((s, h) => s + P.hourly[h], 0) / g.length : null;
      const gmean = gi.reduce((a, b) => a + b, 0) / gi.length;
      $('ci-tmr-kpi').innerHTML = [
        kpi(T('Demain · moyenne estimée', 'Tomorrow · estimated average'), nf(t.mean, 1), 'g/kWh', ref ? `${arrow(t.mean - ref.mean)} ${sg(t.mean - ref.mean, 1)} g vs ${dShort(ref.day)} (${nf(ref.mean, 1)} ${T('mesuré', 'measured')}) · ${tag}` : tag),
        kpi(T('Heures les plus vertes', 'Greenest hours'), gTxt, '', `${arrow(gmean - t.mean)} ${sg(gmean - t.mean, 1)} g vs ${T('moyenne de demain', 'tomorrow’s average')} · ${nf(Math.min(...gi), 1)}–${nf(Math.max(...gi), 1)} g/kWh`),
        kpi(T('Prix day-ahead à ces heures', 'Day-ahead price at these hours'), gp == null ? '–' : nf(gp, 2), gp == null ? '' : '€/MWh', gp == null ? T('publié vers 13 h la veille', 'published around 1 pm the day before') : `${arrow(gp - P.avg)} ${sg(gp - P.avg, 2)} € · ${sg((gp - P.avg) / P.avg * 100, 1)} % vs base ${nf(P.avg, 2)}`),
        kpi(T('Heure la plus carbonée', 'Most carbon-intensive hour'), hh(hmax), '', `${arrow(t.int[hmax] - t.mean)} ${sg(t.int[hmax] - t.mean, 1)} g vs ${T('moyenne de demain', 'tomorrow’s average')} · ${nf(t.int[hmax], 1)} g/kWh` + (P ? ' · ' + nf(P.hourly[hmax], 2) + ' €/MWh' : '')),
        rp ? kpi(T('Fiabilité de la prévision', 'Forecast reliability'), nf(rp.mae, 1), T('g d’écart', 'g error'), T(`rejeu ${rp.days} j (${dDM(rp.from)}–${dDM(rp.to)}) · ${nf(rp.mae / rp.mean_actual * 100, 0)} % de la moyenne mesurée · heures vertes justes ${nf(rp.hit, 0)} %`, `replay ${rp.days} d (${dDM(rp.from)}–${dDM(rp.to)}) · ${nf(rp.mae / rp.mean_actual * 100, 0)} % of the measured average · green hours right ${nf(rp.hit, 0)} %`)) : '',
      ].join('');
      $('ci-tmr-sub').textContent = T(`Barres : g CO₂/kWh estimés (${tag}), en vert les ${g.length} heures les plus vertes · ligne : prix day-ahead publié, €/MWh · heure de Paris`, `Bars: estimated g CO₂/kWh (${tag}), the ${g.length} greenest hours in green · line: published day-ahead price, €/MWh · Paris time`);
      const H = t.int.map((_, h) => hh(h));
      const sets = [ds({ type: 'bar', label: T('Intensité estimée (g/kWh, ', 'Estimated intensity (g/kWh, ') + tag + ')', data: t.int, backgroundColor: t.int.map((_, h) => g.includes(h) ? rg(GREEN, 0.75) : rg(NEUTRAL, 0.5)), yAxisID: 'y', order: 2 })];
      if (P) sets.push(ds({ type: 'line', label: T('Prix day-ahead (€/MWh)', 'Day-ahead price (€/MWh)'), data: P.hourly, borderColor: LINE, backgroundColor: LINE, borderWidth: 2, pointRadius: 0, tension: 0, yAxisID: 'y1', order: 1 }));
      draw('ci-tmr', { data: { labels: H, datasets: sets }, options: _fuelOpts({ plugins: { legend: legend() }, scales: { x: _fuelXAxis(), y: axis('g/kWh', { position: 'left', beginAtZero: true }), ...(P ? { y1: axis('€/MWh', { position: 'right', grid: { display: false } }) } : {}) } }) }, 'carbon-tomorrow-' + t.day);
      $('ci-tmr-note').innerHTML = note(T('Source : taux de CO₂ RTE éCO2mix, prévisions GRT de consommation, solaire et éolien (ENTSO-E via Energy-Charts), nucléaire disponible, prix day-ahead ENTSO-E · prévision indicative.', 'Source: RTE éCO2mix CO₂ rate, TSO forecasts of load, solar and wind (ENTSO-E via Energy-Charts), nuclear available, ENTSO-E day-ahead price · indicative forecast.')) +
        meth(T(`L’intensité d’une heure suit la part de la consommation laissée au gaz, à l’hydraulique et aux imports une fois servis le nucléaire, le solaire et l’éolien : x = (consommation − nucléaire − solaire − éolien) ÷ consommation. Intensité = a + b·x + c·x², ajustée par moindres carrés sur les 60 jours mesurés avant (${dDM(t.fit[0])} → ${dDM(t.fit[1])}, data/history/rte). Demain : prévisions GRT de consommation, solaire et éolien (data/forecast.json) et nucléaire disponible ${nf(D.tomorrow.nuclear_available, 0)} MW (data/neg_forecast.json) ; la production nucléaire réelle peut être plus basse que sa disponibilité.`,
          `An hour’s intensity follows the share of consumption left to gas, hydro and imports once nuclear, solar and wind are served: x = (load − nuclear − solar − wind) ÷ load. Intensity = a + b·x + c·x², least squares over the 60 measured days before (${dDM(t.fit[0])} → ${dDM(t.fit[1])}, data/history/rte). Tomorrow: TSO forecasts of load, solar and wind (data/forecast.json) and nuclear available ${nf(D.tomorrow.nuclear_available, 0)} MW (data/neg_forecast.json); actual nuclear output can be lower than its availability.`) +
          (rp ? ' ' + T(`Fiabilité : le même calcul rejoué sur chacun des ${rp.days} jours du ${dDM(rp.from)} au ${dDM(rp.to)}, ajusté sur les 60 jours d’avant, avec les prévisions GRT de ce jour-là (data/history/forecast) et le nucléaire mesuré : écart moyen ${nf(rp.mae, 1)} g/kWh par heure ; ${nf(rp.hit, 0)} % des 4 heures annoncées les plus vertes étaient parmi les 6 plus vertes mesurées.`,
            `Reliability: the same computation replayed on each of the ${rp.days} days from ${dDM(rp.from)} to ${dDM(rp.to)}, fitted on the 60 days before, with that day’s TSO forecasts (data/history/forecast) and the measured nuclear: mean error ${nf(rp.mae, 1)} g/kWh per hour; ${nf(rp.hit, 0)} % of the 4 greenest hours announced were among the 6 greenest measured.`) : '') +
          (conv() === 'lca' ? ' ' + T('Cycle de vie : le même mix RTE au quart d’heure × les facteurs GIEC AR5 de js/carbon.js (nucléaire 12, éolien 11, solaire 45, hydraulique 24, gaz 490, charbon 820, fioul 650, bioénergies 230 g/kWh).', 'Life cycle: the same RTE mix every quarter-hour × the IPCC AR5 factors of js/carbon.js (nuclear 12, wind 11, solar 45, hydro 24, gas 490, coal 820, oil 650, bioenergy 230 g/kWh).') : '') +
          ' ' + T('Calcul : scripts/build_carbon_insights.py → data/carbon_insights.json, à chaque prévision.', 'Computation: scripts/build_carbon_insights.py → data/carbon_insights.json, at each forecast.'));
    }
    function today() {
      if (!window.PKW || !PKW.get || !PKW.get('fr-sys-co2')) return;
      PKW.draw('fr-sys-co2', 'ci-frs-co2', { day: 'latest' }).then(r => {
        const el = $('ci-frs-co2-sub'); if (!el || !r) return;
        const ref = D && D.conv && D.conv.rte && D.conv.rte.ref;
        const cmp = ref && r.avg != null && r.day !== ref.day ? ` · ${arrow(r.avg - ref.mean)} ${sg(r.avg - ref.mean, 1)} g vs ${dShort(ref.day)} (${nf(ref.mean, 1)})` : '';
        el.innerHTML = T('g CO₂/kWh au quart d’heure · ', 'g CO₂/kWh every quarter-hour · ') + esc(dLong(r.day)) + (r.avg != null ? T(' · moyenne ', ' · average ') + nf(r.avg, 1) + ' g/kWh' + cmp : '') + ' · Scope 2 · RTE';
        if (window.PKTone && PKTone.run) PKTone.run();
      });
    }
    const ZN = { FR: ['France', 'France'], BE: ['Belgique', 'Belgium'], DE_LU: ['Allemagne', 'Germany'], ES: ['Espagne', 'Spain'], PT: ['Portugal', 'Portugal'], NL: ['Pays-Bas', 'Netherlands'] };
    const zn = z => ZN[z] ? T(ZN[z][0], ZN[z][1]) : z;
    function countries() {
      const K = D.countries; if (!K || !K.rows) return;
      const rows = K.rows.slice().sort((a, b) => a.m30 - b.m30), tag = convTag('lca');
      $('ci-cty-sub').textContent = T(`g CO₂/kWh, ${tag} (seule base commune à tous les pays) · ${dShort(K.day)} et moyenne du ${dDM(K.from)} au ${dDM(K.to)}`, `g CO₂/kWh, ${tag} (the only base common to every country) · ${dShort(K.day)} and average from ${dDM(K.from)} to ${dDM(K.to)}`);
      draw('ci-cty', { type: 'bar', data: { labels: rows.map(r => zn(r.z)), datasets: [
        ds({ label: dShort(K.day), data: rows.map(r => r.day), backgroundColor: rg(LINE, 0.55) }),
        ds({ label: T('moyenne 30 jours', '30-day average'), data: rows.map(r => r.m30), backgroundColor: rows.map(r => r.z === 'FR' ? rg('#FFFD82', 0.85) : rg(NEUTRAL, 0.7)) }),
      ] }, options: _fuelOpts({ indexAxis: 'y', plugins: { legend: legend() }, scales: { x: axis('g CO₂/kWh', { beginAtZero: true }), y: { grid: { display: false }, ticks: { color: typeof C_TX2 !== 'undefined' ? C_TX2 : '#B8C9D9', font: { size: 11 } } } } }) }, 'carbon-countries-' + K.day);
      $('ci-cty-tab').innerHTML = '<div class="table-header"><span class="table-title">' + T('Pays · ', 'Countries · ') + esc(dShort(K.day)) + T(' et 30 jours', ' and 30 days') + '</span><span class="source-badge">ENTSO-E</span></div>' +
        '<div style="overflow-x:auto"><table class="fuel-table" style="width:100%"><thead><tr><th style="text-align:left">' + T('Zone', 'Zone') + '</th><th>' + esc(dDM(K.day)) + ' g</th><th>' + T('30 j g', '30 d g') + '</th><th>' + T('Bas carbone', 'Low carbon') + '</th><th>' + T('Prix ', 'Price ') + esc(dDM(K.day)) + '</th></tr></thead><tbody>' +
        rows.map(r => '<tr' + (r.z === 'FR' ? ' style="background:rgba(255,253,130,.06)"' : '') + '><td style="text-align:left">' + esc(zn(r.z)) + '</td><td>' + nf(r.day, 0) + '</td><td>' + nf(r.m30, 0) + (r.n30 < 30 ? '<span style="color:var(--text3);font-size:10px"> ' + r.n30 + T(' j', ' d') + '</span>' : '') + '</td><td>' + nf(r.low, 0) + ' %</td><td>' + (r.price == null ? '–' : nf(r.price, 2)) + '</td></tr>').join('') + '</tbody></table></div>';
      const fr = K.rows.find(r => r.z === 'FR');
      $('ci-cty-note').innerHTML = note(T('Source : production par filière ENTSO-E (data/history/daily) × facteurs cycle de vie GIEC · prix day-ahead ENTSO-E, €/MWh.', 'Source: ENTSO-E generation by fuel (data/history/daily) × IPCC life-cycle factors · ENTSO-E day-ahead price, €/MWh.')) +
        meth((fr && K.fr_rte_day != null ? T(`France le ${dDM(K.day)} : ${nf(fr.day, 0)} g en cycle de vie (ENTSO-E), ${nf(K.fr_rte_day, 0)} g selon RTE (Scope 2 · RTE). L’écart vient de la méthode : RTE ne compte que la combustion (nucléaire, éolien, solaire, hydraulique à 0), le cycle de vie compte aussi la construction et le combustible (nucléaire 12 g, solaire 45 g). `, `France on ${dDM(K.day)}: ${nf(fr.day, 0)} g life cycle (ENTSO-E), ${nf(K.fr_rte_day, 0)} g according to RTE (Scope 2 · RTE). The gap is the method: RTE counts combustion only (nuclear, wind, solar, hydro at 0), the life cycle also counts construction and fuel (nuclear 12 g, solar 45 g). `) : '') +
          T('Intensité de la production de chaque zone = Σ (production de la filière × facteur) ÷ production, facteurs GIEC AR5 de js/carbon.js ; les échanges ne sont pas comptés. Bas carbone = nucléaire et renouvelables. Un jour sans production par filière publiée n’entre pas dans la moyenne (nombre de jours entre parenthèses). Le réglage « Scope 2 · RTE » ne s’applique qu’à la France : RTE ne publie pas les autres pays.', 'Intensity of each zone’s generation = Σ (fuel output × factor) ÷ output, IPCC AR5 factors of js/carbon.js; exchanges are not counted. Low carbon = nuclear and renewables. A day without published generation by fuel is left out of the average (days in brackets). The « Scope 2 · RTE » setting applies to France only: RTE does not publish other countries.'));
    }
    function trend(C, tag) {
      const M = C.monthly || {}, L = C.link, cur = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(new Date());
      const done = Object.keys(M).filter(m => m < cur).sort().slice(-12);
      const prev = m => (+m.slice(0, 4) - 1) + m.slice(4);
      const last = done[done.length - 1], lv = last && M[last].mean, py = last && M[prev(last)] && M[prev(last)].mean;
      const q = L && L.quarters;
      $('ci-trend-kpi').innerHTML = [
        last ? kpi(mName(last, false) + ' ' + last.slice(0, 4) + ' · France', nf(lv, 1), 'g/kWh', py != null ? `${arrow(lv - py)} ${sg(lv - py, 1)} g · ${sg((lv - py) / py * 100, 0)} % vs ${mName(prev(last))} (${nf(py, 1)}) · ${tag}` : tag) : '',
        q ? kpi(T('Heures les plus vertes · 90 jours', 'Greenest hours · 90 days'), nf(q[0].p, 2), '€/MWh', `${arrow(q[0].p - L.p_all)} ${sg(q[0].p - L.p_all, 2)} € · ${sg((q[0].p - L.p_all) / L.p_all * 100, 0)} % vs ${T('toutes les heures', 'all hours')} (${nf(L.p_all, 2)}) · ${nf(q[0].lo, 0)}–${nf(q[0].hi, 0)} g`) : '',
        q ? kpi(T('Heures les plus carbonées · 90 jours', 'Most carbon-intensive hours · 90 days'), nf(q[3].p, 2), '€/MWh', `${arrow(q[3].p - L.p_all)} ${sg(q[3].p - L.p_all, 2)} € · ${sg((q[3].p - L.p_all) / L.p_all * 100, 0)} % vs ${T('toutes les heures', 'all hours')} · ${T('plus de ', 'over ')}${nf(q[3].lo, 0)} g · ${T('corrélation', 'correlation')} ${nf(L.corr, 2)}`) : '',
      ].join('');
      $('ci-trend-sub').textContent = T(`g CO₂/kWh (${tag}), moyenne des jours · barres : ${mName(done[0])}–${mName(last)} (rouge = plus haut qu’un an avant, vert = plus bas) · ligne : même mois un an avant`, `g CO₂/kWh (${tag}), mean of the days · bars: ${mName(done[0])}–${mName(last)} (red = higher than a year before, green = lower) · line: same month a year before`);
      draw('ci-trend', { data: { labels: done.map(m => mName(m)), datasets: [
        ds({ type: 'bar', label: T('Mois (g/kWh)', 'Month (g/kWh)'), data: done.map(m => M[m].mean), backgroundColor: done.map(m => { const p = M[prev(m)]; return !p ? rg(NEUTRAL, 0.6) : M[m].mean > p.mean ? rg(RED, 0.72) : rg(GREEN, 0.72); }), order: 2 }),
        ds({ type: 'line', label: T('Même mois un an avant', 'Same month a year before'), data: done.map(m => M[prev(m)] ? M[prev(m)].mean : null), borderColor: '#B8C9D9', backgroundColor: '#B8C9D9', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 2, tension: 0, spanGaps: false, order: 1 }),
      ] }, options: _fuelOpts({ plugins: { legend: legend() }, scales: { x: _fuelXAxis(), y: axis('g/kWh', { beginAtZero: true }) } }) }, 'carbon-monthly-trend');
      if (q) {
        $('ci-link-sub').textContent = T(`Prix day-ahead moyen selon l’intensité de l’heure (${tag}), en 4 quarts de ${nf(q[0].n, 0)} heures environ · ${dDM(L.from)}–${dDM(L.to)} · ligne : moyenne de toutes les heures`, `Mean day-ahead price by the hour’s intensity (${tag}), in 4 quarters of about ${nf(q[0].n, 0)} hours · ${dDM(L.from)}–${dDM(L.to)} · line: mean of all hours`);
        draw('ci-link', { data: { labels: q.map(x => nf(x.lo, 0) + '–' + nf(x.hi, 0) + ' g'), datasets: [
          ds({ type: 'bar', label: T('Prix day-ahead moyen (€/MWh)', 'Mean day-ahead price (€/MWh)'), data: q.map(x => x.p), backgroundColor: q.map(x => x.p > L.p_all ? rg(RED, 0.65) : rg(GREEN, 0.65)), order: 2 }),
          ds({ type: 'line', label: T('Toutes les heures', 'All hours'), data: q.map(() => L.p_all), borderColor: '#B8C9D9', backgroundColor: '#B8C9D9', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, tension: 0, order: 1 }),
        ] }, options: _fuelOpts({ plugins: { legend: legend() }, scales: { x: Object.assign(_fuelXAxis(), { title: { display: true, text: T('intensité de l’heure (quart des heures)', 'intensity of the hour (quarter of the hours)'), color: typeof C_TX3 !== 'undefined' ? C_TX3 : '#7A93AB', font: { size: 10 } } }), y: axis('€/MWh', { beginAtZero: true }) } }) }, 'carbon-price-link');
      }
      $('ci-trend-note').innerHTML = note(T('Source : RTE éCO2mix (data/history/rte), prix day-ahead France ENTSO-E (data/history/daily).', 'Source: RTE éCO2mix (data/history/rte), France day-ahead price ENTSO-E (data/history/daily).')) +
        meth(T(`Mois : moyenne des intensités horaires de chaque jour complet, puis des jours du mois ; le mois en cours n’est pas montré. Prix : les ${L ? nf(L.n, 0) : ''} heures du ${L ? dDM(L.from) : ''} au ${L ? dDM(L.to) : ''} classées par intensité et coupées en quatre parts égales ; chaque barre est le prix day-ahead moyen de sa part (moyenne horaire des quarts d’heure). Corrélation de Pearson heure par heure. Un lien n’est pas une cause : les heures carbonées sont aussi celles de forte consommation.`,
          `Months: mean of the hourly intensities of each complete day, then of the month’s days; the current month is not shown. Price: the ${L ? nf(L.n, 0) : ''} hours from ${L ? dDM(L.from) : ''} to ${L ? dDM(L.to) : ''} sorted by intensity and cut in four equal parts; each bar is its part’s mean day-ahead price (hourly mean of the quarter-hours). Pearson correlation hour by hour. A link is not a cause: carbon-intensive hours are also the hours of high consumption.`));
    }
    function site() {
      let L = null; try { L = JSON.parse(ls('pk-cf-last') || 'null'); } catch (_) { L = null; }
      const mine = L && L.ciH != null && L.mwh ? T(`Votre dernier calcul (dans ce navigateur, ${esc(L.meta || '')}) : ${nf(L.mwh, 0)} MWh par an à ${nf(L.ciH, 1)} g/kWh (${convTag(L.conv)}), soit ${nf(L.ciH * L.mwh / 1000, 1)} t CO₂ par an` + (L.timing != null ? `, ${sg(L.timing, 1)} % vs la moyenne France.` : '.'),
        `Your last computation (in this browser, ${esc(L.meta || '')}): ${nf(L.mwh, 0)} MWh a year at ${nf(L.ciH, 1)} g/kWh (${convTag(L.conv)}), i.e. ${nf(L.ciH * L.mwh / 1000, 1)} t CO₂ a year` + (L.timing != null ? `, ${sg(L.timing, 1)} % vs the French average.` : '.'))
        : T('Même série RTE, pondérée par vos heures de consommation : l’outil calcule vos émissions avec ou sans fichier (un profil Enedis et votre consommation annuelle suffisent).', 'The same RTE series, weighted by your hours of consumption: the tool works out your emissions with or without a file (an Enedis profile and your yearly consumption are enough).');
      $('ci-site').innerHTML = '<div class="pkb-ci-bridge-t"><div class="table-title">' + T('Et votre site ?', 'And your site?') + '</div><div class="fuel-card-sub">' + mine + '</div></div>' +
        '<a class="pk-btn-primary" href="#tools/carbon" data-route="tools/carbon">' + T('Calculer son empreinte', 'Work out your footprint') + ' ›</a>';
    }
    document.addEventListener('pk-co2-conv', () => { if (D) render(); });
    if (window.PK && PK.onPage) PK.onPage('carbonintensity', () => setTimeout(render, 50));
    new MutationObserver(() => { if (pg.classList.contains('active') && !D) render(); }).observe(pg, { attributes: true, attributeFilter: ['class'] });
  })();

  // ════════════════════════════════════════════════════════════════════
  // 2 · Outils › Empreinte carbone
  // ════════════════════════════════════════════════════════════════════
  const DETAIL = ['hs-cf-ov', 'hs-cf-cons', 'hs-cf-carbon', 'hs-cf-cost', 'hs-cf-solar'];
  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { carbonfoot: [['Calculation', ['hs-cf-input', 'hs-cfb-res', ...DETAIL, 'hs-cf-report']], ['Detail', DETAIL], ['CSRD report', ['hs-cf-report']]] });
  (function footprint() {
    const pg = $('page-carbonfoot'), input = $('hs-cf-input'), body = $('hs-body-cf-input'); if (!pg || !input || !body) return;
    const f = pg.querySelector('.pr-tabs-bar-filters'); if (f) f.insertAdjacentHTML('afterbegin', convSeg());
    // the input: three steps on one screen
    const t = input.querySelector('.hist-section-title'), tn = t && [...t.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (tn) tn.textContent = T('Votre calcul', 'Your calculation');
    const meta = t && t.querySelector('.pk-hs-meta'); if (meta) meta.textContent = T('3 étapes, avec ou sans fichier · rien n’est envoyé ni stocké', '3 steps, with or without a file · nothing is sent or stored');
    const grid = body.querySelector('.cf-grid'), fmt = $('cf-format'), ct = $('cf-contracts'), status = $('cf-status'), see = $('cf-see');
    const oldT = [...body.querySelectorAll(':scope > .pp-group-t')].find(e => /1 ·/.test(e.textContent));
    const wrap = document.createElement('div'); wrap.className = 'pp-grid3 pkb-cf3';
    wrap.innerHTML =
      '<div class="pp-step" id="pkb-cf-s1"><div class="pp-group-t">' + T('1 · Votre site', '1 · Your site') + '</div>' +
        '<div class="pk-gf-group pkb-chips" id="pkb-cf-prof" role="group" aria-label="' + T('Profil de consommation', 'Consumption profile') + '">' +
          '<button type="button" class="pk-gf-btn" data-p="office">' + T('Bureau (exemple)', 'Office (example)') + '</button>' +
          '<button type="button" class="pk-gf-btn" data-p="PRO1">' + T('Commerce ou bureau ≤ 36 kVA', 'Shop or office ≤ 36 kVA') + '</button>' +
          '<button type="button" class="pk-gf-btn" data-p="RES1">' + T('Logement', 'Home') + '</button>' +
          '<button type="button" class="pk-gf-btn" data-p="flat">' + T('Industrie en continu', 'Round-the-clock industry') + '</button></div>' +
        '<div class="cf-form" style="grid-template-columns:minmax(0,1fr)"><label class="cf-field"><span>' + T('Consommation par an', 'Consumption per year') + '</span><span class="cf-in"><input type="number" id="pkb-cf-mwh" min="0.1" step="any"><em>MWh</em></span></label></div>' +
        '<div class="cf-status" id="pkb-cf-prof-src"></div>' +
        '<details class="pk-howto" id="pkb-cf-file"><summary>' + T('Ou déposez votre courbe (CSV, Excel, export Enedis) : elle remplace le profil type', 'Or drop your curve (CSV, Excel, Enedis export): it replaces the standard profile') + '</summary></details></div>' +
      '<div class="pp-step" id="pkb-cf-s2"><div class="pp-group-t">' + T('2 · Votre contrat', '2 · Your contract') + '</div>' +
        '<div class="pk-gf-group pkb-chips" id="pkb-cf-offer" role="group" aria-label="' + T('Votre offre', 'Your offer') + '">' +
          '<button type="button" class="pk-gf-btn active" data-o="std">' + T('Offre standard', 'Standard offer') + '</button>' +
          '<button type="button" class="pk-gf-btn" data-o="go">' + T('Offre verte (GO)', 'Green offer (GOs)') + '</button>' +
          '<button type="button" class="pk-gf-btn" data-o="ppa">PPA</button></div>' +
        '<div class="cf-status" id="pkb-cf-offer-t">' + T('Sans GO ni PPA, le market-based prend le mix résiduel publié (France : EEX). Les garanties d’origine, le PPA et le facteur du fournisseur se règlent ci-dessous.', 'Without GOs or a PPA, the market-based figure takes the published residual mix (France: EEX). Guarantees of origin, the PPA and the supplier factor are set below.') + '</div></div>' +
      '<div class="pp-step" id="pkb-cf-s3"><div class="pp-group-t">' + T('3 · Résultat', '3 · Result') + '</div>' +
        '<div class="cf-status" style="margin-bottom:8px">' + T('Calculé dès qu’un choix change, sans bouton : voir ci-dessous.', 'Computed as soon as a choice changes, no button: see below.') + '</div>' +
        '<button type="button" class="pk-btn-primary" id="pkb-cf-sheet">' + T('Télécharger la fiche (PowerPoint)', 'Download the sheet (PowerPoint)') + '</button></div>';
    const steps = $('cf-steps');
    if (steps) [T('1 · Votre site', '1 · Your site'), T('2 · Votre contrat', '2 · Your contract'), T('3 · Résultat', '3 · Result')].forEach((l, i) => { const e = steps.querySelector('[data-s="' + (i + 1) + '"]'); if (e) e.textContent = l; });
    (steps || body.firstChild) ? (steps ? steps.after(wrap) : body.prepend(wrap)) : body.appendChild(wrap);
    const fileBox = wrap.querySelector('#pkb-cf-file');
    if (grid) fileBox.appendChild(grid); if (fmt) fileBox.appendChild(fmt);
    if (oldT) oldT.remove();
    if (ct) $('pkb-cf-s2').appendChild(ct);
    if (status) $('pkb-cf-s3').insertBefore(status, $('pkb-cf-sheet'));
    if (see) see.remove();   // the result is right below: no « see the result » button
    $('pkb-cf-sheet').addEventListener('click', () => { const b = $('cf-ppt'); if (b) b.click(); });

    // the result, right under the input
    const res = document.createElement('div');
    res.innerHTML = sec('hs-cfb-res', T('Résultat', 'Result'), '',
      '<div id="pkb-cf-sumhost"><div class="fuel-note" id="pkb-cf-wait">' + T('Calcul…', 'Computing…') + '</div></div>' +
      '<div class="fuel-grid-2" style="margin-top:14px">' + card('cfb-hours', T('Vos heures et celles du réseau', 'Your hours and the grid’s'), '', 'RTE éCO2mix', 280) +
      '<div class="table-wrap" id="pkb-cf-act"></div></div><div id="pkb-cf-note"></div>');
    input.after(res.firstChild);
    const sum = $('cf-sum'); if (sum) $('pkb-cf-sumhost').appendChild(sum);
    // the former tabs, folded under the result (Detail opens them)
    const DT = { 'hs-cf-ov': T('Détail · Vue d’ensemble (chiffres et mois par mois)', 'Detail · Overview (figures, month by month)'),
      'hs-cf-cons': T('Détail · Consommation (profil, monotone, jours ouvrés)', 'Detail · Consumption (profile, duration curve, working days)'),
      'hs-cf-carbon': T('Détail · Carbone (heure par heure, mois par mois, location et market-based)', 'Detail · Carbon (hour by hour, month by month, location and market-based)'),
      'hs-cf-cost': T('Détail · Coût & flexibilité', 'Detail · Cost & flexibility'), 'hs-cf-solar': T('Détail · Solaire & couverture', 'Detail · Solar & coverage'),
      'hs-cf-report': T('Rapport CSRD · GHG Protocol Scope 2, exports', 'CSRD report · GHG Protocol Scope 2, exports') };
    Object.entries(DT).forEach(([id, txt]) => { const el = $(id), ti = el && el.querySelector('.hist-section-title'), n = ti && [...ti.childNodes].find(x => x.nodeType === 3 && x.textContent.trim()); if (n) n.textContent = txt; });
    const fold = on => DETAIL.concat('hs-cf-report').forEach(id => { const el = $(id); if (el) el.classList.toggle('collapsed', on); });
    fold(true);
    pg.addEventListener('pk-view', e => { const l = e.detail && e.detail.label; if (l === 'Calculation') fold(true); else if (l === 'Detail' || l === 'CSRD report') fold(false); });
    const openDetail = id => { const el = $(id); if (!el) return; el.classList.remove('collapsed'); setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };

    // ── step 1: a profile and a yearly consumption, no file needed ──
    const PROF = { office: null, PRO1: null, RES1: null, flat: null };
    let prof = ls('pk-cf-prof') || 'office'; if (!(prof in PROF)) prof = 'office';
    const mwhIn = $('pkb-cf-mwh');
    const paintProf = () => wrap.querySelectorAll('#pkb-cf-prof .pk-gf-btn').forEach(b => b.classList.toggle('active', b.dataset.p === prof));
    async function base(p) {   // [rows, yearly kWh, label, source]
      if (PROF[p]) return PROF[p];
      if (p === 'office') {
        const rows = window.PKCarbonTool.example(); let k = 0; for (let i = 1; i < rows.length; i++) k += +rows[i][1];
        return (PROF[p] = { rows, kwh: k, year: 2025, label: T('Exemple de l’outil : immeuble de bureaux', 'Tool example: office building'), src: T('Courbe d’exemple de l’outil (synthétique : un bureau ouvert en semaine de 7 h à 19 h 30, chauffage et climatisation selon la saison), 2025.', 'The tool’s example curve (synthetic: an office open on weekdays 7:00–19:30, heating and cooling by season), 2025.') });
      }
      // an industrial site running day and night (3 × 8): the same power every quarter-hour of 2025, no data file needed
      if (p === 'flat') { const n = 35040; return (PROF[p] = { shape: new Array(n).fill(1), t0: Date.parse('2024-12-31T23:00:00Z'), sum: n, year: 2025, label: T('Industrie en continu (ruban)', 'Round-the-clock industry (flat load)'),
        src: T('Profil plat (synthétique) : la même puissance à chaque quart d’heure de 2025, comme un site industriel en 3 × 8 sans arrêt. Déposez la courbe du site pour ses arrêts et ses pointes.', 'Flat profile (synthetic): the same power every quarter-hour of 2025, like an industrial site running three shifts without a stop. Drop the site’s curve for its stops and peaks.') }); }
      const j = await get('data/enedis_profiles/' + p + '.json'); if (!j || !j.v) return null;
      const t0 = Date.parse(j.t0), s = j.v.reduce((a, b) => a + b, 0);
      return (PROF[p] = { shape: j.v, t0, sum: s, year: j.year, label: EN() ? j.label_en : j.label_fr,
        src: T(`Profil national Enedis ${p} ${j.year} (${EN() ? j.label_en : j.label_fr}), coefficients dynamiques au quart d’heure : la façon de consommer d’un client moyen de cette catégorie (Enedis, Coefficients des profils, open data).`, `Enedis national profile ${p} ${j.year} (${j.label_en}), dynamic quarter-hour coefficients: how an average customer of this category consumes (Enedis, Coefficients des profils, open data).`) });
    }
    let busy = 0;
    async function loadProfile() {
      const tool = window.PKCarbonTool; if (!tool) return;
      const b = await base(prof); if (!b) { $('pkb-cf-prof-src').textContent = T('Profil indisponible.', 'Profile not available.'); return; }
      const baseMWh = b.kwh != null ? b.kwh / 1000 : null;
      if (!mwhIn.value) mwhIn.value = prof === 'office' ? Math.round(baseMWh) : (ls('pk-cf-mwh') || Math.round(baseMWh || 0) || '');
      const mwh = +mwhIn.value;
      if (!(mwh > 0)) { $('pkb-cf-prof-src').textContent = T('Indiquez la consommation annuelle (MWh).', 'Enter the yearly consumption (MWh).'); return; }
      let rows;
      if (b.rows) { const k = mwh * 1000 / b.kwh; rows = k === 1 ? b.rows : b.rows.map((r, i) => i ? [r[0], (+r[1] * k).toFixed(3)] : r); }
      else { rows = [['timestamp', 'kWh']]; const k = mwh * 1000 / b.sum; for (let i = 0; i < b.shape.length; i++) rows.push([new Date(b.t0 + i * 9e5).toISOString().slice(0, 16) + 'Z', (b.shape[i] * k).toFixed(4)]); }
      $('pkb-cf-prof-src').textContent = b.src;
      const n = ++busy;
      await tool.load(rows, b.label + ', ' + b.year + ' · ' + nf(mwh, 0) + T(' MWh/an', ' MWh/yr'));
      if (n !== busy) return;
    }
    wrap.querySelector('#pkb-cf-prof').addEventListener('click', e => {
      const b = e.target.closest('.pk-gf-btn'); if (!b) return;
      prof = b.dataset.p; ls('pk-cf-prof', prof); paintProf(); loadProfile();
    });
    let tm = null;
    mwhIn.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { if (+mwhIn.value > 0) { if (prof !== 'office') ls('pk-cf-mwh', mwhIn.value); loadProfile(); }
      // 0, a negative figure or text: the result below stays the previous one, so say what is expected
      else if (mwhIn.value !== '' || mwhIn.validity.badInput) $('pkb-cf-prof-src').textContent = T('Indiquez une consommation annuelle supérieure à 0 MWh : le résultat ci-dessous est celui de la valeur précédente.', 'Enter a yearly consumption above 0 MWh: the result below is the previous value’s.'); }, 500); });
    paintProf();

    // ── step 2: the contract in one question ──
    const setVal = (id, v) => { const el = $(id); if (!el) return; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    wrap.querySelector('#pkb-cf-offer').addEventListener('click', e => {
      const b = e.target.closest('.pk-gf-btn'); if (!b) return;
      wrap.querySelectorAll('#pkb-cf-offer .pk-gf-btn').forEach(x => x.classList.toggle('active', x === b));
      const S = window.PKCarbonTool && PKCarbonTool.state, o = S && S.res, mwh = o ? Math.round(o.E / 1000 * 10) / 10 : 0;
      if (b.dataset.o === 'std') { setVal('cf-ppa', 0); setVal('cf-go', 0); }
      else if (b.dataset.o === 'go') { if (ct) ct.open = true; setVal('cf-ppa', 0); setVal('cf-go', mwh); }
      else { if (ct) ct.open = true; setVal('cf-go', 0); const p = $('cf-ppa'); if (p) { p.focus(); if (!+p.value) setVal('cf-ppa', mwh); } }
      const tx = $('pkb-cf-offer-t'); if (tx) tx.textContent = b.dataset.o === 'go' ? T('Garanties d’origine sur toute la consommation (modifiable ci-dessous) : le market-based les compte à 0 g.', 'Guarantees of origin on the whole consumption (change it below): the market-based figure counts them at 0 g.')
        : b.dataset.o === 'ppa' ? T('Volume du PPA renouvelable et sa filière ci-dessous : il couvre vos quarts d’heure au profil national de la filière.', 'Volume of the renewable PPA and its technology below: it covers your quarter-hours with the technology’s national profile.')
        : T('Sans GO ni PPA, le market-based prend le mix résiduel publié (France : EEX).', 'Without GOs or a PPA, the market-based figure takes the published residual mix (France: EEX).');
    });

    // ── the convention: the same quarter-hours, the other factor ──
    document.addEventListener('pk-co2-conv', () => { const S = window.PKCarbonTool && PKCarbonTool.state; if (S && S.raw) PKCarbonTool.load(S.raw, S.meta); });

    // ── the result's own blocks, from the tool's computation ──
    const f0 = v => nf(v, 0), pc = v => v == null || !isFinite(v) ? '–' : nf(v * 100, 0) + ' %';
    document.addEventListener('pk-cf-result', e => {
      const o = e.detail, S = PKCarbonTool.state; if (!o) return;
      paintConv();
      const w = $('pkb-cf-wait'); if (w) w.remove();
      const tag = convTag(o.conv), nd = o.days.length, yr = 365 / Math.max(1, nd);
      const m = $('hs-cfb-res-meta'); if (m) m.textContent = (S.meta || '') + ' · ' + nf(o.E / 1000 * yr, 0) + T(' MWh par an', ' MWh a year');
      // your hours and the grid's: the average day, the grid's intensity when you consume, its 4 greenest hours
      const kwh = [...o.hourC].map(v => v / nd), ci = [...o.hourI].map((v, h) => o.hourN[h] ? v / o.hourN[h] : null);
      const green = ci.map((v, h) => [v, h]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]).slice(0, 4).map(x => x[1]);
      $('cfb-hours-sub').textContent = T(`Barres : votre consommation moyenne, kWh par heure (en vert les 4 heures où le réseau est le moins carboné) · ligne : intensité du réseau à cette heure, g/kWh (${tag}) · ${o.days[0].slice(0, 4)}`, `Bars: your average consumption, kWh per hour (green: the 4 hours when the grid is least carbon-intensive) · line: grid intensity at that hour, g/kWh (${tag}) · ${o.days[0].slice(0, 4)}`);
      draw('cfb-hours', { data: { labels: kwh.map((_, h) => hh(h)), datasets: [
        ds({ type: 'bar', label: T('Votre consommation (kWh par heure)', 'Your consumption (kWh per hour)'), data: kwh.map(v => Math.round(v * 10) / 10), backgroundColor: kwh.map((_, h) => green.includes(h) ? rg(GREEN, 0.6) : rg(NEUTRAL, 0.55)), yAxisID: 'y', order: 2 }),
        ds({ type: 'line', label: T('Intensité du réseau (g/kWh, ', 'Grid intensity (g/kWh, ') + tag + ')', data: ci.map(v => v == null ? null : Math.round(v * 10) / 10), borderColor: LINE, backgroundColor: LINE, borderWidth: 2, pointRadius: 0, tension: 0, yAxisID: 'y1', order: 1 }),
      ] }, options: _fuelOpts({ plugins: { legend: legend() }, scales: { x: _fuelXAxis(), y: axis(T('kWh par heure', 'kWh per hour'), { position: 'left', beginAtZero: true }), y1: axis('g/kWh', { position: 'right', beginAtZero: true, grid: { display: false } }) } }) }, 'carbon-your-hours');
      // one action per result, with its figure
      const fx = o.flexAuto, fc = o.flexCO2, pv = o.pvAuto, pct = S.settings.flexPct || 10;
      const kgy = v => { const a = v * yr / 1000; return Math.abs(a) >= 1000 ? sg(a / 1000, 1) + ' t CO₂' : sg(a, 0) + ' kg CO₂'; };
      const euy = v => { const a = v * yr; return Math.abs(a) >= 1000 ? sg(a / 1000, 1) + ' k€' : sg(a, 0) + ' €'; };
      const rows = [
        fx && fx.moved ? [T(`Décaler ${pct} % de chaque jour vers les heures les moins chères`, `Move ${pct} % of each day to the cheapest hours`), 'hs-cf-cost', T('Coût & flexibilité', 'Cost & flexibility'), euy(-fx.save) + T('/an', '/yr')] : null,
        fc && fc.moved ? [T(`Décaler 10 % de chaque jour vers les heures les moins carbonées (${tag})`, `Move 10 % of each day to the least carbon-intensive hours (${tag})`), 'hs-cf-carbon', T('Carbone', 'Carbon'), kgy(fc.dCO2) + T('/an', '/yr')] : null,
        pv && pv.prod ? [T(`Toit solaire de ${f0(o.pvHint)} kWc (votre puissance moyenne), autoconsommé à ${pc(pv.self / pv.prod)}`, `A ${f0(o.pvHint)} kWp solar roof (your average load), ${pc(pv.self / pv.prod)} self-consumed`), 'hs-cf-solar', T('Solaire & couverture', 'Solar & coverage'), pc(pv.self / o.E) + T(' couverts', ' covered')] : null,
        o.emMarket != null ? (o.coverage >= 0.999 ? [T('Garanties d’origine ou PPA sur toute la consommation (étape 2)', 'Guarantees of origin or a PPA on the whole consumption (step 2)'), 'hs-cf-report', T('Rapport CSRD', 'CSRD report'), T('market-based à 0', 'market-based at 0')]
          : [T('Garanties d’origine ou PPA sur toute la consommation (étape 2)', 'Guarantees of origin or a PPA on the whole consumption (step 2)'), 'hs-cf-report', T('Rapport CSRD', 'CSRD report'), sg(-o.emMarket * yr / 1e6, 1) + T(' t CO₂/an (market-based)', ' t CO₂/yr (market-based)')]) : null,
      ].filter(Boolean);
      $('pkb-cf-act').innerHTML = '<div class="table-header"><span class="table-title">' + T('Ce que vous pouvez faire', 'What you can do') + '</span><span class="source-badge">' + T('calculé sur votre courbe', 'computed on your curve') + '</span></div>' +
        '<table class="fuel-table pkb-act" style="width:100%;table-layout:fixed"><colgroup><col><col style="width:168px"></colgroup><thead><tr><th style="text-align:left">' + T('Action · détail', 'Action · detail') + '</th><th>' + T('Effet', 'Effect') + '</th></tr></thead><tbody>' +
        rows.map(r => '<tr><td style="text-align:left;white-space:normal">' + r[0] + ' · <a href="#" class="pkb-act-l" data-sec="' + r[1] + '">' + r[2] + ' ›</a></td><td>' + (/^[−+]/.test(r[3]) ? (r[3][0] === '−' ? '▼ ' : '▲ ') : '') + r[3] + '</td></tr>').join('') + '</tbody></table>';
      $('pkb-cf-act').querySelectorAll('.pkb-act-l').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); openDetail(a.dataset.sec); }));
      $('pkb-cf-note').innerHTML = note(T(`Source : votre courbe ou le profil choisi · intensité ${tag} au quart d’heure (RTE éCO2mix) · coût : day-ahead France ENTSO-E · même série et mêmes heures que `, `Source: your curve or the profile chosen · ${tag} intensity every quarter-hour (RTE éCO2mix) · cost: France day-ahead ENTSO-E · same series and hours as `) + '<a href="#system/carbon" data-route="system/carbon">' + T('Système › Intensité carbone', 'System › Carbon intensity') + ' ›</a>') +
        meth(T(`Vos quarts d’heure × l’intensité du réseau au même quart d’heure (${o.conv === 'lca' ? 'mix RTE × facteurs cycle de vie GIEC AR5 de js/carbon.js' : 'taux de CO₂ publié par RTE, émissions directes de la combustion'}), sommés sur ${nd} jours puis ramenés à l’année (× ${nf(yr, 2)}). Actions : décalage de ${pct} % (puis 10 %) de l’énergie de chaque jour, le même jour et sans dépasser la pointe du jour, vers les quarts d’heure les moins chers (ou les moins carbonés) ; toit solaire = profil solaire national RTE × ${f0(o.pvHint)} kWc × productible de l’onglet Solaire ; market-based = la consommation non couverte au mix résiduel. Le détail de chaque calcul est dans les sections repliées ci-dessous.`,
          `Your quarter-hours × the grid intensity at the same quarter-hour (${o.conv === 'lca' ? 'RTE mix × IPCC AR5 life-cycle factors of js/carbon.js' : 'CO₂ rate published by RTE, direct emissions of combustion'}), summed over ${nd} days then scaled to the year (× ${nf(yr, 2)}). Actions: ${pct} % (then 10 %) of each day’s energy moved, the same day and never above the day’s peak, to the cheapest (or least carbon-intensive) quarter-hours; solar roof = RTE national solar profile × ${f0(o.pvHint)} kWp × the yield of the Solar tab; market-based = the uncovered consumption at the residual mix. Each computation’s detail is in the folded sections below.`));
      if (window.PKTone && PKTone.run) PKTone.run();
    });

    // first visit: the result straight away, from the profile chosen last (the office example by default)
    let started = false;
    const start = () => { if (started || !pg.classList.contains('active')) return;
      if (!window.PKCarbonTool && window.PKLazy) { PKLazy.load('carbonfoot').then(() => { if (window.PKCarbonTool) start(); }); return; }   // the tool's code loads with the page (js/pk-lazy.js)
      started = true; paintConv(); const S = window.PKCarbonTool && PKCarbonTool.state; if (!S || !S.cons) loadProfile(); };
    if (window.PK && PK.onPage) PK.onPage('carbonfoot', () => setTimeout(start, 80));
    new MutationObserver(() => start()).observe(pg, { attributes: true, attributeFilter: ['class'] });
  })();
})();
