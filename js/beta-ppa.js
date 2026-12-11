// Beta · Outils › Pricer PPA (notes 173 and 174, mockup « Pricer PPA » of 5 Dec. 2026, docs/discussion/pricer-ux on the
// discussion branch). Loaded only when the beta is on (js/beta.js); the current site is untouched.
//   · 11 tabs → 4: Price, My park, Risks, Methods (the methods, the comparison and replay, the short-term and M0-indexed
//     contracts and the methodology as sub-tabs of Methods). Every section of the page stays, in one of them.
//   · Price: five fields on one line (technology, delivery, my park, prices ≤ 0, margin), each one the pricer's own
//     field behind it (js/tool-ppa.js prices as before); the published price very large (« cautious price · the one
//     that counts », the scenario generator v2), next to it the fair price (without the risk premium) and the
//     generator's mean error in its replay; the cascade from the Cal to the price in 8 bars, read from the pricer's own
//     series (the published price line by line, PKPpa.brief().wf: the risk lines grouped in one bar); the offer
//     received; one sentence that says it in words. Below, folded: compare the methods (the six prices, the full
//     cascade, the fan), products, hedging, every input.
//   · Risks: the risk lines of the published price as bars, its P10–P90, then the Monte Carlo and P&L sections.
// Figures: all from the pricer's last run (PKPpa.brief); nothing is recomputed here.
(function () {
  'use strict';
  // the risk lines of the published price (tool-ppa.js sumWfSteps labels), grouped in one bar of the cascade
  const RISK_LINES = new Set(['Model error', 'Hedge risk', 'Volume risk', 'Liquidity risk', 'Balancing risk', 'Hedging cost', 'Credit risk', 'Diversification', 'Price & capture risk']);
  if (!window.PKBeta || !window.PKBeta.on) return;

  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { ppapricer: [
    ['Price', ['pkb-pp-price', 'hs-pp-sum', 'hs-pp-prod', 'hs-pp-hedge', 'hs-pp-in']],
    ['My park', ['hs-pp-park', 'hs-pp-roll']],
    ['Risks', ['pkb-pp-risk', 'hs-pp-mc', 'hs-pp-pctrisk']],
    ['Compare & price', ['hs-pp-cmp'], 'Methods'],
    ['Past discount', ['hs-pp-price', 'hs-pp-pctrisk', 'hs-pp-in'], 'Methods'],
    ['Capacity trend', ['hs-pp-price', 'hs-pp-mkt', 'hs-pp-mc', 'hs-pp-pctrisk'], 'Methods'],
    ['Forward shape', ['hs-pp-price', 'hs-pp-fpc'], 'Methods'],
    ['Weather simulation', ['hs-pp-price', 'hs-pp-wx'], 'Methods'],
    ['Short-term (monthly)', ['hs-pp-st'], 'Methods'],
    ['M0-indexed (complément)', ['hs-pp-cr'], 'Methods'],
    ['Methodology', ['hs-pp-doc'], 'Methods'],
  ] });

  const $ = id => document.getElementById(id);
  const isFr = () => !window.PKI18n || window.PKI18n.lang !== 'en';
  const T = (fr, en) => (isFr() ? fr : en);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (v, d = 2) => { if (v == null || !isFinite(v)) return '–'; const s = Math.abs(v).toFixed(d); return (v < 0 ? '−' : '') + (isFr() ? s.replace('.', ',') : s); };
  const sg = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const MON = () => isFr() ? ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dLong = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? +m[3] + ' ' + MON()[+m[2] - 1] + ' ' + m[1] : (iso || ''); };
  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const section = (id, icon, title, meta, body) => `<div class="hist-section hist-section-strong" id="${id}"><div class="hist-section-header open" onclick="toggleStrongSection('${id}')"><div class="hist-section-title">${ico(icon)}${title}<span class="pk-hs-meta">${meta}</span></div>${chev}</div><div class="hist-section-body open" id="hs-body-${id}">${body}</div></div>`;
  // the original field behind each of the five: its value set, then the change event the pricer listens to
  const drive = (id, v, ev = 'change') => { const e = $(id); if (!e) return; e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); };

  function build() {
    const pg = $('page-ppapricer'), inSec = $('hs-pp-in');
    if (!pg || !inSec || $('pkb-pp-price')) return;
    pg.classList.add('pkb-pp');
    const convOpts = ($('pp-conv') || { innerHTML: '' }).innerHTML;
    const body = `
      <div class="cf-form pkb-pp-in">
        <label class="cf-field"><span>${T('Technologie', 'Technology')}</span><select id="pkb-pp-tech"><option value="solar">${T('Solaire', 'Solar')}</option><option value="wind">${T('Éolien', 'Wind')}</option></select></label>
        <label class="cf-field"><span>${T('Livraison', 'Delivery')}</span><select id="pkb-pp-del"></select></label>
        <label class="cf-field"><span>${T('Mon parc', 'My park')}</span><select id="pkb-pp-park"></select></label>
        <label class="cf-field"><span>${T('Prix ≤ 0', 'Prices ≤ 0')}</span><select id="pkb-pp-conv">${convOpts}</select></label>
        <label class="cf-field"><span>${T('Marge', 'Margin')}</span><span class="cf-in"><input type="number" id="pkb-pp-margin" step="0.1" inputmode="decimal"><em>€/MWh</em></span></label>
      </div>
      <div class="cf-status pkb-pp-line" id="pkb-pp-line"></div>
      <div class="pkb-pp-band">
        <div class="pkb-pp-left">
          <div class="pkb-pp-hero" id="pkb-pp-hero"><div class="pkb-pp-hero-l">${T('Prix prudent · fait foi', 'Cautious price · the one that counts')}</div><div class="pkb-pp-hero-v">–</div><div class="pkb-pp-hero-s"></div></div>
          <div class="pkb-pp-cards" id="pkb-pp-cards"></div>
          <div class="cf-status" id="pkb-pp-other"></div>
          <div class="pp-offer pkb-pp-offer"><label for="pkb-pp-offer">${T('Offre reçue', 'Offer received')}</label><span class="cf-in"><input type="number" id="pkb-pp-offer" step="0.1" placeholder="€/MWh" inputmode="decimal"><em>€/MWh</em></span><div class="pp-offer-out" id="pkb-pp-offer-out"></div></div>
        </div>
        <div class="chart-container fuel-card pkb-pp-wf-card"><div class="fuel-card-head"><div><div class="table-title">${T('Du Cal au prix PPA', 'From the Cal to the PPA price')}</div><div class="fuel-card-sub">${T('€/MWh · le prix publié, étape par étape · baisse en vert, hausse en rouge', '€/MWh · the published price, step by step · fall in green, rise in red')}</div></div><span class="source-badge" translate="no">Power.Klock</span></div>
          <div style="position:relative;height:330px"><canvas id="pkb-pp-wf" style="width:100%;height:330px"></canvas></div>
          <div class="fuel-note">${T('Source : forwards Cal EEX, générateur de scénarios PowerKlock (RTE, ENTSO-E, JAO) · la décomposition du prix publié.', 'Source: EEX Cal forwards, PowerKlock scenario generator (RTE, ENTSO-E, JAO) · the published price broken down.')}</div></div>
      </div>
      <div class="pkb-pp-say" id="pkb-pp-say"></div>
      <details class="pkb-method"><summary>${T('Méthode et sources', 'Method and sources')}</summary><div id="pkb-pp-method"></div></details>`;
    const wrap = document.createElement('div');
    wrap.innerHTML = section('pkb-pp-price', '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', T('Prix', 'Price'), T('5 champs, le prix, sa décomposition', '5 fields, the price, how it is built'), body)
      + section('pkb-pp-risk', '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 17.5v.5"/>', T('Risques du prix publié', 'Risks of the published price'), T('chaque risque porté par l’acheteur, en €/MWh, et la fourchette P10–P90', 'each risk the buyer carries, in €/MWh, and the P10–P90 range'),
        `<div class="pkb-pp-cards" id="pkb-pp-rcards"></div><div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">${T('Ce que coûte chaque risque', 'What each risk costs')}</div><div class="fuel-card-sub">${T('€/MWh retirés du prix · la diversification rend une partie de leur somme', '€/MWh taken off the price · diversification gives part of their sum back')}</div></div><span class="source-badge" translate="no">Power.Klock</span></div><div style="position:relative;height:260px"><canvas id="pkb-pp-rk" style="width:100%;height:260px"></canvas></div><div class="fuel-note">${T('Source : Monte-Carlo du pricer, rejeu des erreurs du générateur (livraisons depuis 2023) · détail dans « Comparer les méthodes ».', 'Source: the pricer’s Monte Carlo, replay of the generator’s errors (deliveries since 2023) · detail in « Compare the methods ».')}</div></div>`);
    const [priceSec, riskSec] = [...wrap.children];
    (pg.querySelector('.pp-main-grid') || inSec).before(priceSec);
    // the risks before the Monte Carlo sections
    const mc = $('hs-pp-mc'); (mc || inSec).before(riskSec);
    // folded below the price: the methods compared (the bar of six prices goes in with them), products, hedging, inputs
    const sum = $('hs-pp-sum');
    if (sum) {
      const t = sum.querySelector('.hist-section-title');
      if (t) { const m = t.querySelector('.pk-hs-meta'); [...t.childNodes].forEach(n => { if (n.nodeType === 3) n.remove(); }); t.insertBefore(document.createTextNode(T('Comparer les méthodes', 'Compare the methods')), m); if (m) { m.id = 'pkb-pp-sum-meta'; m.textContent = T('les méthodes de référence, leur cascade et leur éventail · calculées à l’ouverture', 'the reference methods, their cascade and fan · computed on opening'); } }
      const pin = pg.querySelector('.pp-pin'), sb = $('hs-body-pp-sum'); if (pin && sb) sb.prepend(pin);
      // opening it computes the weather simulation, which is not in the published price
      sum.querySelector('.hist-section-header').addEventListener('click', () => setTimeout(() => { if (!sum.classList.contains('collapsed') && window.PKPpa && PKPpa.refs) PKPpa.refs(true); }, 0));
    }
    ['hs-pp-sum', 'hs-pp-prod', 'hs-pp-hedge', 'hs-pp-in'].forEach(id => { const s = $(id); if (s) s.classList.add('collapsed'); });
    wire();
  }

  // ── the five fields ──
  // a select shows one line only: its chosen text is written in a box that wraps, the select lies over it (invisible)
  // and still opens the browser's own list
  function wrapSelects() {
    document.querySelectorAll('#pkb-pp-price .pkb-pp-in select').forEach(sel => {
      if (sel.parentElement.classList.contains('pkb-pp-sel')) return;
      const box = document.createElement('span'); box.className = 'pkb-pp-sel';
      const txt = document.createElement('span'); txt.className = 'pkb-pp-sel-t'; txt.setAttribute('aria-hidden', 'true');
      sel.before(box); box.append(txt, sel);
      sel.addEventListener('change', syncSelects);
    });
    syncSelects();
  }
  function syncSelects() {
    document.querySelectorAll('#pkb-pp-price .pkb-pp-sel').forEach(box => {
      const sel = box.querySelector('select'), t = box.firstChild, o = sel && sel.options[sel.selectedIndex];
      if (t) t.textContent = o ? o.textContent : '';
    });
  }
  function wire() {
    wrapSelects();
    $('pkb-pp-tech').addEventListener('change', e => drive('pp-tech', e.target.value));
    $('pkb-pp-conv').addEventListener('change', e => drive('pp-conv', e.target.value));
    $('pkb-pp-margin').addEventListener('change', e => drive('pp-margin', e.target.value));
    $('pkb-pp-del').addEventListener('change', e => {
      const v = e.target.value; if (v === 'custom') { openInputs(); return; }
      const [a, b] = v.split('-');
      const m0 = $('pp-m0'), m1 = $('pp-m1'); if (m0) m0.value = '1'; if (m1) m1.value = '12';
      if (m0) m0.dispatchEvent(new Event('change', { bubbles: true })); if (m1) m1.dispatchEvent(new Event('change', { bubbles: true }));
      drive('pp-t0', a); drive('pp-t1', b);
    });
    $('pkb-pp-park').addEventListener('change', e => {
      const v = e.target.value;
      if (v === 'file') { const f = $('pp-file'); if (f) f.click(); }
      else if (v === 'loc') { if (typeof window.pkGo === 'function') window.pkGo('tools/forecast'); else location.hash = 'tools/forecast'; }
      else if (v === 'nat') { const c = $('pp-asset-clear'); if (c && !c.hidden) c.click(); }
      setTimeout(fill, 0);
    });
    const oi = $('pkb-pp-offer');
    oi.addEventListener('input', () => { drive('pp-offer-in', oi.value, 'input'); offer(); });
    $('pkb-pp-line').addEventListener('click', e => { if (e.target.closest('[data-pkb-adv]')) { e.preventDefault(); openInputs(); } });
    document.addEventListener('pk-ppa-run', () => { fill(); other(); });
    document.addEventListener('pk-ppa-refs', meta);
    document.addEventListener('pk-ppa-refs', () => { const h = $('pkb-pp-hero'), B = window.PKPpa && PKPpa.brief && PKPpa.brief(); if (h && h.dataset.nopub && B && B.horizon) h.querySelector('.pkb-pp-hero-s').textContent = noPubText(B); });
  }
  function openInputs() {
    const s = $('hs-pp-in'); if (!s) return;
    s.classList.remove('collapsed'); s.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // the offer read against the pricer: the pricer's own reading (pp-offer-out), shown here
  function offer() { const a = $('pp-offer-out'), b = $('pkb-pp-offer-out'); if (a && b) b.innerHTML = a.innerHTML; }

  // the line under an empty price: why (the generator's years) and what the reference methods give, once they are known
  function noPubText(B) {
    const hz = B.horizon, t0 = B.tenor[0], t1 = B.tenor[B.tenor.length - 1], techL = B.tech === 'wind' ? T('Éolien', 'Wind') : T('Solaire', 'Solar');
    const refs = ['build', 'fpc', 'wx', 'eu'].map(k => B.ppaRefs[k]).filter(x => x != null && isFinite(x));
    return `${techL} · ${t0}${t1 > t0 ? '–' + t1 : ''} · ` + T(`pas de prix publié : le générateur de scénarios simule ${hz[0]}–${hz[1]}. `, `no published price: the scenario generator simulates ${hz[0]}–${hz[1]}. `)
      + (refs.length > 1 ? T(`Méthodes de référence : ${nf(Math.min(...refs))} à ${nf(Math.max(...refs))} €/MWh (« Comparer les méthodes »). `, `Reference methods: ${nf(Math.min(...refs))} to ${nf(Math.max(...refs))} €/MWh (« Compare the methods »). `)
        : refs.length ? T(`Méthode de référence (tendance de capacité) : ${nf(refs[0])} €/MWh. `, `Reference method (capacity trend): ${nf(refs[0])} €/MWh. `) : '')
      + T(`Pour un prix publié, terminez la livraison en ${hz[1]} au plus tard.`, `For a published price, end the delivery in ${hz[1]} at the latest.`);
  }
  let last = null;
  function fill() {
    const P = window.PKPpa, B = P && P.brief && P.brief(); if (!B) return;
    last = B;
    const S = P.state, Y = new Date().getUTCFullYear();
    // fields
    $('pkb-pp-tech').value = B.tech;
    $('pkb-pp-conv').value = S.conv;
    const mg = $('pkb-pp-margin'); if (document.activeElement !== mg) { mg.value = S.margin != null ? S.margin : ''; mg.placeholder = B.margin != null ? 'auto ' + nf(B.margin, 1) : ''; }
    const t0 = B.tenor[0], t1 = B.tenor[B.tenor.length - 1], M = MON(), whole = B.m0 === 1 && B.m1 === 12;
    const lab = (a, b, m0, m1) => `${M[m0 - 1]} ${a} → ${M[m1 - 1]} ${b}`;
    const opts = []; for (let a = Y + 1; a <= Y + 3; a++) for (const n of [1, 2, 3, 4, 5, 7, 10]) { const b = a + n - 1; opts.push([a + '-' + b, lab(a, b, 1, 12)]); }
    const cur = whole ? t0 + '-' + t1 : 'custom';
    if (whole && !opts.some(o => o[0] === cur)) opts.unshift([cur, lab(t0, t1, 1, 12)]);
    if (!whole) opts.unshift(['custom', lab(t0, t1, B.m0, B.m1)]);
    $('pkb-pp-del').innerHTML = opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const vol = B.volume ? nf(B.volume / 1000, 0) + T(' GWh/an', ' GWh/yr') : '';
    $('pkb-pp-park').innerHTML = (B.useAsset ? `<option value="asset" selected>${esc(T('Courbe : ', 'Curve: ') + (B.assetName || ''))}${vol ? ' · ' + vol : ''}</option><option value="nat">${T('Profil national', 'National profile')}</option>`
      : `<option value="nat" selected>${T('Profil national', 'National profile')}${vol ? ' · ' + vol : ''}</option>`)
      + `<option value="file">${T('Charger une courbe…', 'Load a curve…')}</option><option value="loc">${T('Localiser le parc…', 'Locate the park…')}</option>`;
    syncSelects();
    // the line under the fields: the forwards used and their date, the hedge, the advanced settings
    const cal = B.tenor.map((y, i) => `Cal ${y} ${nf(B.fwds[i])}`).join(' · ');
    const lastQ = B.known.length ? B.known[B.known.length - 1] : null, beyond = lastQ != null && t1 > lastQ;
    $('pkb-pp-line').innerHTML = `${cal} €/MWh${B.fwdDate ? T(', cotations du ', ', quotes of ') + dLong(String(B.fwdDate).slice(0, 10)) : ''}${beyond ? T(` (au-delà de ${lastQ} : le dernier Cal coté)`, ` (beyond ${lastQ}: the last Cal quoted)`) : ''}`
      + (B.hedge != null ? T(` · couverture ${nf(B.hedge, 0)} % au Cal`, ` · hedge ${nf(B.hedge, 0)} % at the Cal`) : '')
      + ` · <a href="#hs-pp-in" data-pkb-adv="1">${T('réglages avancés', 'advanced settings')}${B.adv ? ' (' + B.adv + T(' modifiés', ' changed') + ')' : ''} ›</a>`;
    // the price
    const hero = $('pkb-pp-hero'), techL = B.tech === 'wind' ? T('Éolien', 'Wind') : T('Solaire', 'Solar');
    const W = B.wf, steps = W ? W.st : [];
    const riskLines = steps.filter(([l, v, t]) => !t && RISK_LINES.has(l));
    const risk = riskLines.reduce((a, [, v]) => a + v, 0);
    const pub = B.gen && B.pub != null ? B.pub : W ? W.price : null;
    hero.querySelector('.pkb-pp-hero-v').innerHTML = `${nf(pub)}<small> €/MWh</small>`;
    // a delivery past the years the generator simulates has no published price: say so, with the reference methods' range,
    // and take the previous delivery's cascade and sentence away (they were read as this delivery's)
    const hz = B.horizon, noPub = pub == null && B.gen && hz && (t1 > hz[1] || t0 < hz[0]);
    hero.querySelector('.pkb-pp-hero-s').textContent = noPub ? noPubText(B)
      : `${techL} · ${t0}${t1 > t0 ? '–' + t1 : ''} · ${B.gen ? T('générateur de scénarios v2', 'scenario generator v2') : T('moyenne des méthodes cochées', 'average of the methods ticked')}`;
    hero.dataset.nopub = noPub ? '1' : '';
    if (pub == null && typeof noDataMsg === 'function') noDataMsg('pkb-pp-wf', T('Pas de prix publié pour cette livraison', 'No published price for this delivery'), noPub ? T(`Le générateur simule ${hz[0]}–${hz[1]}.`, `The generator simulates ${hz[0]}–${hz[1]}.`) : '');
    const fair = pub != null ? pub - risk : null;
    $('pkb-pp-cards').innerHTML = [
      fair != null && riskLines.length ? `<div class="kpi-card"><div class="kpi-label">${T('Prix juste', 'Fair price')}</div><div class="kpi-value">${nf(fair)}<span class="kpi-unit">€/MWh</span></div><div class="kpi-meta">${sg(-risk)} €/MWh vs ${T('prix prudent', 'cautious price')} · ${T('sans prime de risque', 'no risk premium')}</div></div>` : '',
      B.mae != null ? `<div class="kpi-card"><div class="kpi-label">${T('Erreur au rejeu', 'Replay error')}</div><div class="kpi-value">${nf(B.mae)}<span class="kpi-unit">€/MWh</span></div><div class="kpi-meta">${B.modelRisk != null ? sg(B.mae - B.modelRisk) + ' € vs ' + T('prime d’erreur du modèle', 'model-error premium') + ' (' + nf(B.modelRisk) + ') · ' : ''}${T('écart moyen', 'mean gap')}, ${B.maeN || ''} ${T('livraisons depuis 2023', 'deliveries since 2023')}</div></div>` : '',
    ].join('');
    offer();
    cascade(B, steps, pub);
    riskBlock(B, riskLines, pub);
    // in words
    const g = l => { const s = steps.find(x => x[0] === l); return s ? s[1] : null; };
    const calV = steps.length ? steps[0][1] : null, prof = g('Monthly profile'), can = g('Hourly cannibalisation'), go = g('GO'), imb = g('Imbalance cost');
    const share = calV ? Math.round(pub / calV * 100) : null;
    const parkT = B.useAsset ? T('la courbe ' + (B.assetName || 'chargée'), 'the curve ' + (B.assetName || 'loaded')) : T('profil national', 'national profile');
    $('pkb-pp-say').innerHTML = B.gen && prof != null ? T(
      `Parc ${B.tech === 'wind' ? 'éolien' : 'solaire'} livré de ${t0} à ${t1}, ${parkT} : <b>${nf(pub)} €/MWh</b> au prix prudent, soit ${share} % du Cal moyen pondéré par la production payée (${nf(calV)}). ${B.tech === 'wind' ? 'L’éolien vaut moins que le Cal parce qu’il produit surtout quand le vent fait baisser les prix' : 'Le solaire vaut moins que le Cal parce qu’il produit l’été et à midi'} (profil ${nf(prof)}, cannibalisation ${nf(can)}) ; les risques portés par l’acheteur coûtent ${nf(-risk)}, les écarts ${nf(-(imb || 0))}, la GO rapporte ${nf(go || 0)}.`,
      `${B.tech === 'wind' ? 'Wind' : 'Solar'} park delivered from ${t0} to ${t1}, ${parkT}: <b>${nf(pub)} €/MWh</b> at the cautious price, ${share} % of the Cal averaged on the paid output (${nf(calV)}). ${B.tech === 'wind' ? 'Wind is worth less than the Cal because it produces most when wind pushes prices down' : 'Solar is worth less than the Cal because it produces in summer and at midday'} (profile ${nf(prof)}, cannibalisation ${nf(can)}); the risks the buyer carries cost ${nf(-risk)}, imbalances ${nf(-(imb || 0))}, the GO brings ${nf(go || 0)}.`) : '';
    $('pkb-pp-method').innerHTML = T(
      `<p><b>Prix prudent (fait foi)</b> : le prix publié par le site, celui du générateur de scénarios v2 : la valeur captée (Cal de chaque année × capture simulée, mois par mois et heure par heure) moins les risques que porte l’acheteur, chacun mesuré (erreur du modèle au 75e centile de son rejeu, couverture, volume, équilibrage, coût de couverture, diversification), moins les écarts, plus la GO, moins la marge.</p><p><b>Prix juste</b> : le même sans la prime de risque. <b>Erreur au rejeu</b> : l’écart moyen, en €/MWh, entre le prix que le générateur aurait donné et la valeur réalisée, sur les livraisons depuis 2023 pricées 1 à 3 ans avant.</p><p>La cascade regroupe en une barre les lignes de risque de la décomposition complète (« Comparer les méthodes »). Forwards : cotations de clôture des Cal France base (EEX). Détail de chaque paramètre et de sa source : onglet Méthodes › Méthodologie.</p>`,
      `<p><b>Cautious price (the one that counts)</b>: the price the site publishes, the scenario generator v2’s: the captured value (each year’s Cal × the simulated capture, month by month and hour by hour) less the risks the buyer carries, each measured (model error at the 75th percentile of its replay, hedge, volume, balancing, hedging cost, diversification), less imbalances, plus the GO, less the margin.</p><p><b>Fair price</b>: the same without the risk premium. <b>Replay error</b>: the mean gap, in €/MWh, between the price the generator would have given and the realised value, on deliveries since 2023 priced 1 to 3 years ahead.</p><p>The cascade groups the risk lines of the full breakdown (« Compare the methods ») in one bar. Forwards: closing quotes of the France baseload Cal (EEX). Each parameter and its source: Methods › Methodology tab.</p>`);
    meta();
  }

  // the cascade in 8 bars: Cal, monthly profile, hourly cannibalisation (and the stop threshold when set), the risks in one
  // bar, imbalances, GO, margin, the price; floating bars [from, to], fall green, rise red, totals grey
  function cascade(B, steps, pub) {
    if (!steps.length || typeof _fuelChart !== 'function') return;
    const isRisk = l => RISK_LINES.has(l);
    const rl = steps.filter(([l, , t]) => !t && isRisk(l));
    const NAME = { 'Monthly profile': T('Profil mensuel', 'Monthly profile'), 'Hourly cannibalisation': innerWidth < 560 ? 'Cannibalisation' : T('Cannibalisation horaire', 'Hourly cannibalisation'), 'Stop threshold effect': T('Seuil d’arrêt', 'Stop threshold'),
      'Additional discount': T('Décote additionnelle', 'Additional discount'), 'Imbalance cost': T('Coût des écarts', 'Imbalance cost'), GO: 'GO', Margin: T('Marge', 'Margin'), 'Solar profile': T('Profil solaire', 'Solar profile'), 'Wind profile': T('Profil éolien', 'Wind profile'), Risk: T('Risque', 'Risk'), Imbalance: T('Écarts', 'Imbalance') };
    const t0 = B.tenor[0], t1 = B.tenor[B.tenor.length - 1];
    const rows = [];
    let acc = 0, riskDone = false;
    steps.forEach(([l, v, t], i) => {
      if (t && i === 0) { rows.push([`Cal ${t0}${t1 > t0 ? '–' + String(t1).slice(2) : ''}`, 0, v, 1]); acc = v; return; }
      if (t) return;
      if (isRisk(l)) { if (riskDone) return; riskDone = true; const sum = rl.reduce((a, [, x]) => a + x, 0); rows.push([T('Risques', 'Risks') + ` (${rl.length})`, acc, acc + sum, 0]); acc += sum; return; }
      rows.push([NAME[l] || l, acc, acc + v, 0]); acc += v;
    });
    rows.push([T('Prix PPA', 'PPA price'), 0, pub, 1]);
    // on a phone the label and its value go on two lines so neither is cut
    const narrow = innerWidth < 560;
    const lab = rows.map(([n, a, b, t]) => { const v = t ? nf(b) : sg(b - a); return narrow ? [n, v] : n + '  ' + v; });
    const col = rows.map(([, a, b, t]) => t ? rgba(PK_PAL.product.base, 0.7) : b > a ? rgba(C_DN, 0.85) : rgba(C_UP, 0.85));
    _fuelChart('pkb-pp-wf', { type: 'bar', data: { labels: lab, datasets: [{ label: '€/MWh', data: rows.map(([, a, b]) => [+a.toFixed(2), +b.toFixed(2)]), backgroundColor: col, borderWidth: 0, borderRadius: 3, barPercentage: 0.72 }] },
      options: _fuelOpts({ indexAxis: 'y', plugins: { legend: { display: false }, pkHoverReadout: false, tooltip: { callbacks: { label: c => { const r = rows[c.dataIndex]; return ' ' + (r[3] ? nf(r[2]) : sg(r[2] - r[1])) + ' €/MWh'; } } } },
        scales: { y: { grid: { display: false }, ticks: { color: C_TX2, font: { size: 11 }, autoSkip: false } }, x: { grid: GRID, min: 0, ticks: { color: C_TX3, font: { size: 10 } }, title: { display: true, text: '€/MWh', color: C_TX3, font: { size: 10 } } } } }) }, 'ppa-cascade');
  }

  // Risks tab: each risk line of the published price, the total, the P10–P90 of the price
  function riskBlock(B, rl, pub) {
    const host = $('pkb-pp-rcards'); if (!host) return;
    const NAME = { 'Model error': T('Erreur du modèle', 'Model error'), 'Hedge risk': T('Risque de couverture', 'Hedge risk'), 'Volume risk': T('Risque de volume', 'Volume risk'), 'Liquidity risk': T('Risque de liquidité', 'Liquidity risk'),
      'Balancing risk': T('Risque d’équilibrage', 'Balancing risk'), 'Hedging cost': T('Coût de couverture', 'Hedging cost'), 'Credit risk': T('Risque de crédit', 'Credit risk'), Diversification: T('Diversification', 'Diversification'), 'Price & capture risk': T('Risque de prix et de capture', 'Price & capture risk') };
    const tot = rl.reduce((a, [, v]) => a + v, 0);
    host.innerHTML = [
      `<div class="kpi-card"><div class="kpi-label">${T('Prime de risque', 'Risk premium')}</div><div class="kpi-value">${nf(-tot)}<span class="kpi-unit">€/MWh</span></div><div class="kpi-meta">${sg(tot)} €/MWh vs ${T('prix juste', 'fair price')} (${nf(pub - tot)})</div></div>`,
      B.lo != null && B.hi != null ? `<div class="kpi-card"><div class="kpi-label">${T('Prix P10 – P90', 'Price P10 – P90')}</div><div class="kpi-value">${nf(B.lo)} – ${nf(B.hi)}<span class="kpi-unit">€/MWh</span></div><div class="kpi-meta">${sg(B.hi - pub)} € vs ${T('prix prudent', 'cautious price')} ${T('au P90', 'at P90')} · ${T('bande du générateur', 'the generator’s band')}</div></div>` : '',
    ].join('');
    if (!rl.length || typeof _fuelChart !== 'function') return;
    const rows = rl.map(([l, v]) => [NAME[l] || l, -v]);
    (window.pkPpaChart || _fuelChart)('pkb-pp-rk', { type: 'bar', data: { labels: rows.map(r => r[0] + '  ' + nf(r[1])), datasets: [{ label: '€/MWh', data: rows.map(r => +r[1].toFixed(2)), backgroundColor: rows.map(r => r[1] >= 0 ? rgba(C_DN, 0.85) : rgba(C_UP, 0.85)), borderWidth: 0, borderRadius: 3, barPercentage: 0.7 }] },
      options: _fuelOpts({ indexAxis: 'y', plugins: { legend: { display: false }, pkHoverReadout: false }, scales: { y: { grid: { display: false }, ticks: { color: C_TX2, font: { size: 11 }, autoSkip: false } }, x: { grid: GRID, ticks: { color: C_TX3, font: { size: 10 } }, title: { display: true, text: T('€/MWh retirés du prix', '€/MWh off the price'), color: C_TX3, font: { size: 10 } } } } }) }, 'ppa-risks');
  }

  // « Compare the methods », folded: the range of the reference methods once they are known
  function meta() {
    const m = $('pkb-pp-sum-meta'), B = window.PKPpa && PKPpa.brief && PKPpa.brief(); if (!m || !B) return;
    const v = ['pct', 'build', 'fpc', 'wx', 'eu'].map(k => B.ppaRefs[k]).filter(x => x != null && isFinite(x));
    m.textContent = v.length >= 2 ? T(`${v.length} méthodes de référence (${nf(Math.min(...v))} à ${nf(Math.max(...v))} €/MWh), leur cascade, le rejeu · calculées à l’ouverture`, `${v.length} reference methods (${nf(Math.min(...v))} to ${nf(Math.max(...v))} €/MWh), their cascade, the replay · computed on opening`)
      : T('les méthodes de référence, leur cascade et leur éventail · calculées à l’ouverture', 'the reference methods, their cascade and fan · computed on opening');
  }

  // the same inputs priced for the other technology (after the price, in the background)
  let otherSeq = 0;
  async function other() {
    const el = $('pkb-pp-other'), P = window.PKPpa; if (!el || !P || !P.otherTech) return;
    const n = ++otherSeq, B = last; if (!B) return;
    el.textContent = '';
    try { const v = await P.otherTech(); if (n !== otherSeq || v == null) return;
      const t0 = B.tenor[0], t1 = B.tenor[B.tenor.length - 1];
      el.textContent = T(`Même période en ${B.tech === 'wind' ? 'solaire' : 'éolien'} (profil national) : ${nf(v)} €/MWh`, `Same period in ${B.tech === 'wind' ? 'solar' : 'wind'} (national profile): ${nf(v)} €/MWh`) + ` · ${t0}${t1 > t0 ? '–' + t1 : ''}`;
    } catch (e) { /* the line stays empty */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build, { once: true }); else build();
})();
