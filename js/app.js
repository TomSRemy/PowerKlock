// app.js · PowerKlock on a phone: a light app inside the site (the owner's wish, 24 Nov. 2026: no store, an installable
// web app). It opens at #app (and on its own when launched from the home screen: manifest start_url) with a bottom bar of
// five tabs: Today (the morning brief, prices, tomorrow hour by hour, the next days, what moved), Grid (live mix with a
// CO₂ estimate, consumption against its forecast, cross-border flows, Europe's prices: inspired by Electricity Maps and
// RTE's éCO2mix), News (lead story, essentials, live feed, official texts, Ask), Dashboards and Alerts; the account opens
// from the avatar. It reads the same data files as the site; « Full version » leaves the app layout for the whole site.
// Every figure names its source; the CO₂ intensity is an estimate from the generation mix (factors in Methodology).
(function () {
  'use strict';
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const en = () => window.PKI18n && PKI18n.lang === 'en';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = document.documentElement;
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const nf = (v, d = 1) => v == null || isNaN(v) ? '–' : Number(v).toLocaleString(en() ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const paris = (off = 0) => { const d = new Date(Date.now() + off * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d); };
  const dayName = (iso, long) => new Date(iso + 'T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' } : { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const C = {};
  const get = p => C[p] || (C[p] = fetch(BASE() + p + (p.includes('?') ? '' : '?t=' + Math.floor(Date.now() / 3e5))).then(r => r.ok ? r.json() : null).catch(() => null));
  const fresh = () => Object.keys(C).forEach(k => delete C[k]);
  const signed = () => !!(window.PKAccount && PKAccount.user);
  // an approved member; on the local test server the site's gate is off (index.html › pkGateOn, as for tests/smoke.py), so the
  // members' tabs open there too
  const approved = () => window.pkGateOn === false || (signed() && !H.classList.contains('pk-public'));

  // ── the app's frame ──
  const TABS = [
    ['today', T('Aujourd’hui', 'Today'), '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
    ['grid', T('Réseau', 'Grid'), '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'],
    ['news', T('Veille', 'News'), '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'],
    ['boards', T('Tableaux', 'Boards'), '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
    ['alerts', T('Alertes', 'Alerts'), '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'],
  ];
  let root = null, cur = 'today';
  const tabOf = () => { const m = location.hash.match(/^#app\/?([a-z]*)/); return m && m[1] && (TABS.some(t => t[0] === m[1]) || m[1] === 'me') ? m[1] : null; };
  function frame() {
    if (root) return root;
    root = document.createElement('div'); root.id = 'pk-app'; root.setAttribute('translate', 'no');
    root.innerHTML = `<header class="pa-top"><img src="assets/logo-header.png" alt="PowerKlock" class="pa-logo"><span class="pa-sp"></span><span class="pa-up" id="pa-up"></span>
        <button type="button" class="pa-av" id="pa-av" aria-label="${T('Compte', 'Account')}"></button></header>
      <main class="pa-main" id="pa-main"></main>
      <nav class="pa-tabs" role="tablist">${TABS.map(([k, l, ic]) => `<button type="button" role="tab" data-t="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg><span>${l}</span>${k === 'alerts' ? '<b class="pa-badge" id="pa-badge" hidden></b>' : ''}</button>`).join('')}</nav>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => go(b.dataset.t)));
    root.querySelector('#pa-av').addEventListener('click', () => go('me'));
    // pull to refresh: the screen at its top, a pull of 70 px
    const main = root.querySelector('#pa-main'); let y0 = null;
    main.addEventListener('touchstart', e => { y0 = main.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    main.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 70) { fresh(); draw(); } y0 = null; }, { passive: true });
    return root;
  }
  function av() { const b = root && root.querySelector('#pa-av'); if (!b) return; const m = signed() ? (PKAccount.user.email || '') : ''; b.textContent = m ? (m.match(/[a-z0-9]/i) || ['?'])[0].toUpperCase() : '•'; b.classList.toggle('pa-guest', !m); }
  function go(t) { if (location.hash !== '#app/' + t) location.hash = '#app/' + t; else show(t); }
  function show(t) {
    frame(); cur = t; av();
    root.querySelectorAll('[data-t]').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    draw();
  }
  function enter() {
    H.classList.add('pk-app');
    if (!tabOf()) { history.replaceState(null, '', location.pathname + location.search + '#app/' + (localStorage.getItem('pk-app-start') || 'today')); }
    show(tabOf() || 'today');
  }
  function leave() { H.classList.remove('pk-app'); }
  function route() { if (/^#app(\/|$)/.test(location.hash)) enter(); else { leave(); backBtn(); } }
  // installed app on a page of the full site: a button back to the app
  function backBtn() {
    let b = document.getElementById('pa-back');
    if (!standalone() || /^#app/.test(location.hash)) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement('button'); b.id = 'pa-back'; b.type = 'button'; b.className = 'pa-back'; b.textContent = '‹ ' + T('Retour à l’app', 'Back to the app');
    b.addEventListener('click', () => go(cur || 'today')); document.body.appendChild(b);
  }

  // ── pieces ──
  const sec = (title, body, cls = '') => body ? `<section class="pa-sec ${cls}">${title ? `<h3 class="pa-k">${title}</h3>` : ''}${body}</section>` : '';
  const src = s => `<p class="pa-src">${s}</p>`;
  const arrow = (c, invert) => { if (c == null || !c) return ''; const up = c > 0; return `<i class="${(invert ? !up : up) ? 'up' : 'dn'}">${up ? '▲' : '▼'}</i>`; };
  const full = (hash, label) => `<a class="pa-full" href="${hash}" data-full>${label} ↗</a>`;
  const signIn = what => `<div class="pa-card pa-empty"><b>${T('Réservé aux membres', 'For members')}</b><p>${what}</p><div class="pa-row2"><button type="button" class="pa-btn" data-auth="in">${T('Se connecter', 'Sign in')}</button><button type="button" class="pa-btn pa-ghost" data-auth="up">${T('Créer un compte', 'Create an account')}</button></div></div>`;
  function bars(vals, lo) { const v = vals.filter(x => x != null), mx = Math.max(...v), mn = Math.min(...v, 0);
    return `<div class="pa-bars">${vals.map(x => `<i class="${x != null && x <= lo ? 'lo' : ''}${x != null && x < 0 ? ' neg' : ''}" style="height:${x == null ? 0 : 8 + 92 * (x - mn) / ((mx - mn) || 1)}%"></i>`).join('')}</div>`; }
  function line(series, colors, h = 120) { // series: arrays of equal length (null gaps)
    const all = series.flat().filter(x => x != null); if (!all.length) return '';
    const mx = Math.max(...all) * 1.02, mn = Math.min(...all) * 0.97, n = Math.max(...series.map(s => s.length));
    const pts = s => s.map((v, i) => v == null ? null : `${(i * 300 / (n - 1)).toFixed(1)},${(h - (v - mn) / ((mx - mn) || 1) * (h - 6)).toFixed(1)}`);
    return `<svg class="pa-line" viewBox="0 0 300 ${h}" preserveAspectRatio="none">${series.map((s, k) => { const p = pts(s); const segs = []; let c = []; p.forEach(x => { if (x) c.push(x); else if (c.length) { segs.push(c); c = []; } }); if (c.length) segs.push(c);
      return segs.map(sg => `<polyline fill="none" stroke="${colors[k]}" stroke-width="2.2"${k ? ' stroke-dasharray="4 3" stroke-opacity=".75"' : ''} points="${sg.join(' ')}"/>`).join(''); }).join('')}</svg>`;
  }
  const axis = () => `<div class="pa-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>`;
  const hourly = arr => { if (!Array.isArray(arr) || !arr.length) return []; const per = arr.length / 24; if (per <= 1) return arr.slice(0, 24); const out = []; for (let i = 0; i < 24; i++) { const v = arr.slice(i * per, (i + 1) * per).filter(x => x != null); out.push(v.length ? v.reduce((a, b) => a + b, 0) / v.length : null); } return out; };

  // ── Today: the market at a glance (the owner, 6 Dec. 2026: « what do I want to see quickly on my phone? ») ──
  // the spot of tomorrow (or today) against the day before, the forward curve and its drivers, what the assets earn this
  // month, the next days and the next dates; the morning brief folded to three lines
  const avgOf = a => { const v = (a || []).filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const dirOf = (c, base) => c == null || isNaN(c) ? 'flat' : Math.abs(base ? c / base * 100 : c) < 0.5 ? 'flat' : c > 0 ? 'up' : 'down';   // rise red, fall green, steady grey under 0.5 %
  const sgn = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const chg = (c, txt, base) => { const d = dirOf(c, base); return `<i class="${d === 'up' ? 'up' : d === 'down' ? 'dn' : ''}">${d === 'up' ? '▲' : d === 'down' ? '▼' : '='}</i> ${txt}`; };
  // a KPI tile: label, figure, unit, the change and what it compares with
  const tile = (l, v, u, c, txt, ref, base, href) => `<${href ? `a href="${href}" data-full` : 'div'} class="pa-tile pa-${dirOf(c, base)}"><span>${l}</span><b>${v}${u ? `<em>${u}</em>` : ''}</b><small>${c == null ? '' : chg(c, txt, base)}${ref ? ` <em>${ref}</em>` : ''}</small></${href ? 'a' : 'div'}>`;
  const spread2 = hs => { const v = hs.filter(x => x != null).sort((a, b) => a - b); return v.length >= 4 ? (v[v.length - 1] + v[v.length - 2] - v[0] - v[1]) / 2 : null; };
  const shortDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const monthName = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  async function today() {
    const [E, tmr, tdy, ydy, neg, pp, fm, cm, cap, bd, ev] = await Promise.all([get('newsletter.json'), get('history/daily/' + paris(1) + '.json'), get('history/daily/' + paris() + '.json'), get('history/daily/' + paris(-1) + '.json'),
      get('neg_forecast.json'), get('rte_pp.json'), get('fr_market.json'), get('commodities.json'), get('history/fr_capture.json'), get('history/bess_da.json'), get('events.json')]);
    const out = [`<h2 class="pa-h">${T('Aujourd’hui', 'Today')}</h2><div class="pa-date">${dayName(paris(), true)}</div>`];
    const FR = j => j && j.zones && j.zones.FR && j.zones.FR.avg != null ? j.zones.FR : null;
    // 1. the France spot: tomorrow against today once published (about 13:00), else today against yesterday
    const hasT = !!FR(tmr), D = hasT ? [paris(1), FR(tmr)] : FR(tdy) ? [paris(), FR(tdy)] : null, R = hasT ? FR(tdy) : FR(ydy);
    if (D) {
      const z = D[1], hs = hourly(z.hourly), rh = R ? hourly(R.hourly) : [], v = hs.filter(x => x != null), mn = Math.min(...v), mx = Math.max(...v), lo = [...v].sort((a, b) => a - b)[Math.floor(v.length / 4)];
      const c = R ? z.avg - R.avg : null, pb = z.peakAvg != null ? z.peakAvg - z.avg : null, pbR = R && R.peakAvg != null ? R.peakAvg - R.avg : null, sp = spread2(hs), spR = spread2(rh);
      const nh = z.negH != null ? z.negH : z.negHours, nhR = R ? (R.negH != null ? R.negH : R.negHours) : null;
      const tf = !hasT && neg && neg.days && neg.days[paris(1)] ? avgOf(neg.days[paris(1)].price) : null;
      out.push(`<section class="pa-sec pa-hero"><h3 class="pa-k">${hasT ? T('Spot France · demain', 'France spot · tomorrow') : T('Spot France · aujourd’hui', 'France spot · today')}</h3><div class="pa-card">
        <div class="pa-hv"><b>${nf(z.avg, 2)}</b><span>€/MWh · ${esc(dayName(D[0]))}</span></div>
        <div class="pa-hc">${c != null ? chg(c, sgn(c, 2) + ' € (' + sgn(c / R.avg * 100, 1) + ' %)', R.avg) + ' ' + (hasT ? T('vs aujourd’hui', 'vs today') : T('vs hier', 'vs yesterday')) : ''}</div>
        <div class="pa-hk"><div><small>${T('Pointe − base', 'Peak − base')}</small><b>${sgn(pb, 1)} €</b>${pbR != null ? `<i class="${dirOf(pb - pbR, Math.abs(pbR)) === 'up' ? 'up' : dirOf(pb - pbR, Math.abs(pbR)) === 'down' ? 'dn' : ''}">${sgn(pb - pbR, 1)}</i>` : ''}</div>
          <div><small>${T('Spread 2 h', '2 h spread')}</small><b>${nf(sp, 0)} €</b>${spR != null ? `<i class="${dirOf(sp - spR, spR) === 'up' ? 'up' : dirOf(sp - spR, spR) === 'down' ? 'dn' : ''}">${sgn(sp - spR, 0)}</i>` : ''}</div>
          <div><small>${T('Heures ≤ 0 €', 'Hours ≤ 0 €')}</small><b>${nf(nh, nh % 1 ? 2 : 0)} h</b>${nhR != null ? `<i>${hasT ? T('auj.', 'today') : T('hier', 'yday')} ${nf(nhR, nhR % 1 ? 2 : 0)} h</i>` : ''}</div></div>
        ${bars(hs, lo)}${axis()}
        <p class="pa-note">${T('Creux', 'Low')} ${hs.indexOf(mn)} h · ${nf(mn, 0)} € &nbsp;·&nbsp; ${T('pic', 'high')} ${hs.indexOf(mx)} h · ${nf(mx, 0)} €${tf != null ? `<br>${T('Demain publié vers 13 h · prévision PowerKlock', 'Tomorrow out about 13:00 · PowerKlock forecast')} <b>${nf(tf, 0)} €/MWh</b>` : ''}</p></div>
        ${src(T('ENTSO-E, moyenne publiée du jour, un prix par heure. Spread 2 h : 2 heures les plus chères moins 2 moins chères.', 'ENTSO-E, published daily average, one price per hour. 2 h spread: 2 dearest hours minus 2 cheapest.'))}</section>`);
    }
    // 2. the morning brief, three lines, unfolded on a tap
    const brief = E && ((en() && E.brief_en) || E.brief);
    if (brief) out.push(`<div class="pa-card pa-brief pa-fold"><p><b>${T('Le point du matin.', 'The morning brief.')}</b> ${esc(String(brief).split(/\n\s*\n/)[0])}</p><button type="button" class="pa-more" data-more>${T('Lire la suite', 'Read more')}</button></div>`);
    // 3. the forward curve and its drivers: Cal+1, Q+1, M+1 France, TTF M+1, EUA, GO, each against the previous session
    const FC = (fm && fm.forwardCurve) || [], f = t => FC.find(x => x.tenor === t);
    const pct = (r, lbl, href, u = '€/MWh') => r && r.value != null ? tile(lbl + ' <em>' + esc(r.label || String(r.contract || '').replace(/^FR |\s*base$/g, '')) + '</em>', nf(r.value, 2), u, r.varD1Pct, sgn(r.varD1Pct, 1) + ' %', T('vs veille', 'vs prior'), 0, href) : '';
    const ser = k => { const p = cm && cm.series && cm.series[k] && cm.series[k].points; if (!p || p.length < 2) return null; const a = p[p.length - 1], b = p[p.length - 2]; return { value: a[1], varD1Pct: b[1] ? (a[1] / b[1] - 1) * 100 : null, label: T('déc.', 'Dec'), date: a[0] }; };
    const ttf = cm && cm.curves && cm.curves.ttf ? cm.curves.ttf.find(x => x.tenor === 'M+1') : null;
    const go = ((E && E.markets) || []).find(r => /^GO|Garanties|Guarantees/i.test(r.label[0] || ''));
    const fw = [pct(f('Y+1'), 'Cal+1', '#markets/forwards'), pct(f('Q+1'), 'Q+1', '#markets/forwards'), pct(f('M+1'), 'M+1', '#markets/forwards'), pct(ttf, 'TTF', '#markets/fuels'), pct(ser('eua'), 'EUA', '#markets/fuels', '€/t'),
      go ? tile('GO <em>2027</em>', nf(go.value, 2), '€/MWh', go.pct, sgn(go.pct, 1) + ' %', T('vs semaine', 'vs week'), 0, '#markets/go') : ''].join('');
    if (fw) out.push(sec(T('Courbe et commodités', 'Curve and commodities') + (fm && fm.forwardCurveDate ? ` <em class="pa-kd">${T('séance du', 'session of')} ${esc(shortDate(fm.forwardCurveDate))}</em>` : ''), `<div class="pa-tiles pa-t3">${fw}</div>${src(T('EEX (électricité France, base) · TTF et EUA : relevés quotidiens PowerKlock · GO : Commerg', 'EEX (France power, baseload) · TTF and EUA: PowerKlock daily closes · GO: Commerg'))}`));
    // 4. what the assets earn this month: solar and wind capture rates and hours ≤ 0 € (data/history/fr_capture.json), month to date
    //    against the same days of last year; a 2 h battery's spot revenue (data/history/bess_da.json) against its 30-day mean
    const as = [];
    if (cap && cap.days && cap.days.length) {
      const ix = {}; cap.fields.forEach((k, i) => { ix[k] = i + 1; });
      const last = cap.days[cap.days.length - 1][0], ym = last.slice(0, 7), dd = last.slice(8), lym = (+ym.slice(0, 4) - 1) + ym.slice(4);
      const agg = m => { const r = cap.days.filter(d => d[0].slice(0, 7) === m && d[0].slice(8) <= dd); if (!r.length) return null; const s = k => r.reduce((a, d) => a + (d[ix[k]] || 0), 0);
        const base = s('pSum') / s('pN'); return { s: s('sE') ? s('sR') / s('sE') / base * 100 : null, w: s('wE') ? s('wR') / s('wE') / base * 100 : null, n: r.reduce((a, d) => a + (d[ix.pN] ? (d[ix.pN] - d[ix.pNPos]) / d[ix.pN] * 24 : 0), 0) }; };
      const a = agg(ym), b = agg(lym), ref = T('vs', 'vs') + ' ' + monthName(lym);
      if (a) {
        if (a.s != null) as.push(tile(T('Capture solaire', 'Solar capture'), nf(a.s, 0), '%', b && b.s != null ? a.s - b.s : null, sgn(b ? a.s - b.s : 0, 0) + ' pts', ref, 0, '#markets/capture'));
        if (a.w != null) as.push(tile(T('Capture éolien', 'Wind capture'), nf(a.w, 0), '%', b && b.w != null ? a.w - b.w : null, sgn(b ? a.w - b.w : 0, 0) + ' pts', ref, 0, '#markets/capture'));
        as.push(tile(T('Heures ≤ 0 €', 'Hours ≤ 0 €'), nf(a.n, a.n % 1 ? 1 : 0), 'h', b ? a.n - b.n : null, sgn(b ? a.n - b.n : 0, 0) + ' h', ref, b ? Math.max(1, b.n) : 0, '#markets/spot/negative'));
      }
    }
    const BD = bd && bd.days || [];
    if (BD.length) { const l = BD[BD.length - 1], m30 = avgOf(BD.slice(-31, -1).map(x => x['2h'] && x['2h'].pf)), v = l['2h'] && l['2h'].pf;
      if (v != null) as.push(tile(T('Batterie 2 h, spot', 'Battery 2 h, spot'), nf(v, 0), T('€/MW/j', '€/MW/d'), m30 != null ? v - m30 : null, sgn(m30 != null ? (v / m30 - 1) * 100 : 0, 0) + ' %', T('vs moy. 30 j', 'vs 30-d avg'), m30, '#tools/bess')); }
    if (as.length) out.push(sec(T('Vos actifs · mois en cours', 'Your assets · month to date'), `<div class="pa-tiles">${as.join('')}</div>${src(T('RTE éCO2mix × spot ENTSO-E (capture : prix capté ÷ base, même période N-1) · batterie : arbitrage day-ahead optimal, 2 cycles/j au plus', 'RTE éCO2mix × ENTSO-E spot (capture: captured price ÷ baseload, same days a year earlier) · battery: optimal day-ahead arbitrage, at most 2 cycles a day'))}`));
    // 5. the next days: PowerKlock's price forecast and the risk of negative hours (data/neg_forecast.json)
    const ND = neg && neg.days ? Object.keys(neg.days).filter(d => d > (D ? D[0] : paris())).sort().slice(0, 5) : [];
    if (ND.length) out.push(sec(T('Les prochains jours', 'The next days'), `<div class="pa-days">${ND.map(d => { const m = avgOf(neg.days[d].price), eh = neg.days[d].expected_hours;
      return `<div><small>${esc(dayName(d))}</small><b>${nf(m, 0)}</b><span class="${eh >= 1 ? 'pa-negk' : ''}">${eh ? nf(eh, 1) + ' h ≤ 0' : '€/MWh'}</span></div>`; }).join('')}</div>${src(T('Prévision PowerKlock du spot France, moyenne du jour, et heures négatives attendues.', 'PowerKlock forecast of the France spot, daily average, and expected negative hours.'))}`));
    // 6. the next dates: RTE peak days, consultations closing, dated regulation (data/events.json)
    const ag = [];
    if (pp && pp.days) Object.keys(pp.days).filter(d => d >= paris() && (pp.days[d].pp || pp.days[d].pp1 || pp.days[d].pp2)).sort().slice(0, 2).forEach(d => ag.push([d, T('Jour de pointe PP', 'Peak day PP') + (pp.days[d].pp2 ? ' 2' : pp.days[d].pp1 ? ' 1' : ''), 'RTE', 'pp']));
    ((E && E.cons) || []).filter(c => c.deadline && c.deadline >= paris()).forEach(c => ag.push([c.deadline, T('Fin de consultation · ', 'Consultation closes · ') + c.title, c.source, 'cons']));
    ((ev && ev.items) || []).filter(x => x.date >= paris()).forEach(x => ag.push([x.date, (x.short || x.title)[en() ? 1 : 0], (x.source || [])[0] || '', 'reg']));
    if (ag.length) out.push(sec(T('Agenda', 'Calendar'), `<div class="pa-card pa-list pa-ag">${ag.sort((a, b) => a[0].localeCompare(b[0])).slice(0, 5).map(([d, l, s, k]) => `<div><span class="pa-dt pa-dt-${k}"><b>${esc(new Date(d + 'T12:00:00Z').getUTCDate())}</b>${esc(new Date(d + 'T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { month: 'short', timeZone: 'UTC' }).replace('.', ''))}${d.slice(0, 4) !== paris().slice(0, 4) ? ' ' + d.slice(2, 4) : ''}</span><b>${esc(l)}<small>${esc(s)}</small></b></div>`).join('')}</div>${src(T('RTE (jours PP), ministère (consultations), PowerKlock › Événements (dates vérifiées à la source)', 'RTE (PP days), ministry (consultations), PowerKlock › Events (dates checked at the source)'))}`));
    out.push(full('#today?v=2', T('Vue Expert complète', 'Full Expert view')));
    return out.join('');
  }

  // ── Grid: what holds the French prices (the owner, 6 Dec. 2026: « vision réseau un peu faible ») ──
  // nuclear available and the units offline, imbalance prices against the spot, flows with the price gap to each
  // neighbour, the mix now with its CO₂, consumption against its forecast and the temperature outlook
  // the mix's CO₂ intensity, renewable and low-carbon shares: the factors and colours of the site's Generation mix page
  // (js/genmix.js › GM_FUEL_META), so both give the same figure (Methodology)
  const META = () => window.GM_FUEL_META || { nuclear: { co2: 12, color: '#9B6BC4' }, wind: { co2: 11, color: '#14D3A9' }, solar: { co2: 45, color: '#FBBF24' }, hydro: { co2: 24, color: '#5CB2F5' }, biomass: { co2: 230, color: '#4E8A2C' }, fossil: { co2: 650, color: '#ED6965' }, other: { co2: 400, color: '#8D99AE' } };
  const FUEL = [['nuclear', T('Nucléaire', 'Nuclear')], ['hydro', T('Hydraulique', 'Hydro')], ['wind', T('Éolien', 'Wind')], ['solar', T('Solaire', 'Solar')], ['fossil', T('Fossile (gaz, charbon, fioul)', 'Fossil (gas, coal, oil)')], ['biomass', T('Biomasse', 'Biomass')], ['other', T('Autres', 'Other')]]
    .map(([k, l]) => [k, l, (META()[k] || {}).color || '#8D99AE']);
  const ZN = { FR: ['🇫🇷', 'France', 'France'], DE_LU: ['🇩🇪', 'Allemagne', 'Germany'], ES: ['🇪🇸', 'Espagne', 'Spain'], BE: ['🇧🇪', 'Belgique', 'Belgium'], NL: ['🇳🇱', 'Pays-Bas', 'Netherlands'], GB: ['🇬🇧', 'Grande-Bretagne', 'Great Britain'], PT: ['🇵🇹', 'Portugal', 'Portugal'],
    IT_NORD: ['🇮🇹', 'Italie Nord', 'Italy North'], CH: ['🇨🇭', 'Suisse', 'Switzerland'], AT: ['🇦🇹', 'Autriche', 'Austria'], DK_W: ['🇩🇰', 'Danemark Ouest', 'Denmark West'], DK_E: ['🇩🇰', 'Danemark Est', 'Denmark East'],
    PL: ['🇵🇱', 'Pologne', 'Poland'], CZ: ['🇨🇿', 'Tchéquie', 'Czechia'], NO_2: ['🇳🇴', 'Norvège Sud', 'Norway South'], SE_4: ['🇸🇪', 'Suède Sud', 'Sweden South'], LU: ['🇱🇺', 'Luxembourg', 'Luxembourg'], IE_SEM: ['🇮🇪', 'Irlande', 'Ireland'] };
  function co2(m) { const M = META(); let e = 0, t = 0;
    FUEL.forEach(([k]) => { const x = m[k] || 0; if (x > 0) { e += x * ((M[k] || {}).co2 || 0); t += x; } });
    if (!t) return null; const ren = (m.wind || 0) + (m.solar || 0) + (m.hydro || 0) + (m.biomass || 0);
    return { g: e / t, ren: ren / t, low: (ren + (m.nuclear || 0)) / t }; }
  // prices in steps (CLAUDE.md): one flat price over each quarter-hour, never joined point to point
  function steps(series, colors, h = 130) {
    const all = series.flat().filter(x => x != null); if (!all.length) return '';
    let mx = Math.max(...all), mn = Math.min(...all, 0); const pad = (mx - mn) * 0.04 || 1; mx += pad;
    const n = Math.max(...series.map(s => s.length)), w = 300 / n, y = v => (h - 2 - (v - mn) / ((mx - mn) || 1) * (h - 6)).toFixed(1);
    const zero = mn < 0 ? `<line x1="0" x2="300" y1="${y(0)}" y2="${y(0)}" stroke="var(--border2)" stroke-dasharray="3 3"/>` : '';
    return `<svg class="pa-line" viewBox="0 0 300 ${h}" preserveAspectRatio="none">${zero}${series.map((s, k) => { let d = '', open = false;
      s.forEach((v, i) => { if (v == null) { open = false; return; } const x0 = (i * w).toFixed(2), x1 = ((i + 1) * w).toFixed(2); d += open ? `V${y(v)}H${x1}` : `M${x0},${y(v)}H${x1}`; open = true; });
      return `<path d="${d}" fill="none" stroke="${colors[k]}" stroke-width="${k ? 1.6 : 2}" vector-effect="non-scaling-stroke"${k === 2 ? ' stroke-opacity=".85"' : ''}/>`; }).join('')}</svg>`;
  }
  const unitName = u => String(u || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  async function grid() {
    if (!approved()) return `<h2 class="pa-h">${T('Réseau', 'Grid')}</h2>` + signIn(T('Ce qui tient les prix : nucléaire disponible et tranches à l’arrêt, prix d’écart, échanges et écarts de prix avec les voisins, mix et consommation.', 'What holds the prices: nuclear available and units offline, imbalance prices, flows and price gaps with the neighbours, mix and consumption.'));
    const mo = paris().slice(0, 7), pm = (() => { const d = new Date(mo + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
    const [g, ld, fc, xb, pr, cm, ou, im, imP, wx] = await Promise.all([get('genmix.json'), get('load.json'), get('forecast.json'), get('crossborder.json'), get('prices.json'), get('commodities.json'), get('history/fr_outages.json'),
      get('history/fr_imbalance_price/' + mo + '.json'), get('history/fr_imbalance_price/' + pm + '.json'), get('weather_outlook.json')]);
    const m = (g && g.countries && g.countries.FR) || {}, tot = m.total || FUEL.reduce((a, [k]) => a + (m[k] || 0), 0), c = co2(m);
    const upd = g && g.updated ? new Date(g.updated).toLocaleTimeString(en() ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '';
    const out = [`<h2 class="pa-h">${T('Réseau', 'Grid')} <span class="pa-hf">🇫🇷</span></h2><div class="pa-date">${T('ce qui tient les prix', 'what holds the prices')}${upd ? ' · ' + T('mis à jour', 'updated') + ' ' + upd : ''}</div>`];
    // 1. nuclear: available now against a week earlier and the operator's forecast; the units offline (ENTSO-E REMIT)
    const NA = cm && cm.series && cm.series.fr_nuc_avail, NF = cm && cm.series && cm.series.fr_nuc_avail_fc;
    if (NA && NA.points && NA.points.length > 7) {
      const P = NA.points, l = P[P.length - 1], wk = [...P].reverse().find(p => p[0] <= new Date(Date.parse(l[0] + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10)) || P[P.length - 8];
      const fcv = NF && NF.points ? (NF.points.find(p => p[0] === l[0]) || NF.points[NF.points.length - 1])[1] : null;
      const best = {}; ((ou && ou.events) || []).forEach(e => { if (e.fuel === 'nuclear' && (!best[e.id] || e.rev > best[e.id].rev)) best[e.id] = e; });
      const now = new Date().toISOString().slice(0, 16) + 'Z', off = Object.values(best).filter(e => e.start <= now && now < e.end && e.unavail > 0).sort((a, b) => b.unavail - a.unavail);
      const offGW = off.reduce((a, e) => a + e.unavail, 0) / 1000, est = NA.estimated_from && l[0] >= NA.estimated_from;
      const back = off.filter(e => e.unavail >= 500).sort((a, b) => a.end.localeCompare(b.end))[0];   // the next unit of at least 500 MW to come back
      out.push(sec(T('Nucléaire', 'Nuclear'), `<div class="pa-tiles">${tile(T('Disponible', 'Available'), nf(l[1] / 1000, 1), 'GW', (l[1] - wk[1]) / 1000, sgn((l[1] - wk[1]) / 1000, 1) + ' GW', T('vs', 'vs') + ' ' + shortDate(wk[0]), wk[1] / 1000)}
        ${fcv ? tile(T('Prévision exploitant', 'Operator forecast'), nf(fcv / 1000, 1), 'GW', (l[1] - fcv) / 1000, sgn((l[1] - fcv) / 1000, 1) + ' GW', T('réel', 'actual'), fcv / 1000) : ''}</div>
        ${off.length ? `<div class="pa-card pa-list pa-off"><div class="pa-oh"><b>${off.length} ${T(off.length > 1 ? 'tranches à l’arrêt' : 'tranche à l’arrêt', off.length > 1 ? 'units offline' : 'unit offline')}</b><span class="pa-mono">${nf(offGW, 1)} GW</span></div>
          ${off.slice(0, 5).map(e => `<div><b>${esc(unitName(e.unit))}<small class="pa-ty pa-ty-${e.type === 'forced' ? 'f' : 'p'}">${e.type === 'forced' ? T('fortuit', 'forced') : T('programmé', 'planned')}</small></b><span class="pa-mono">${nf(e.unavail / 1000, 2)} GW</span><span class="pa-ret">${T('retour', 'back')} ${esc(shortDate(e.end.slice(0, 10)))}</span></div>`).join('')}
          ${back ? `<p class="pa-note">${T('Prochain retour :', 'Next return:')} <b>${esc(unitName(back.unit))}</b>, ${esc(shortDate(back.end.slice(0, 10)))} (+${nf(back.unavail / 1000, 1)} GW)</p>` : ''}</div>` : ''}
        ${src(T('PowerKlock (disponibilité', 'PowerKlock (availability') + (est ? T(', estimée les derniers jours', ', estimated over the last days') : '') + ') · ' + T('ENTSO-E REMIT, indisponibilités en cours', 'ENTSO-E REMIT, current unavailabilities'))}`));
    }
    // 2. balancing: the imbalance prices of the latest day published against that day's spot, by quarter-hour
    const ID = Object.assign({}, (imP && imP.days) || {}, (im && im.days) || {}), idays = Object.keys(ID).sort();
    if (idays.length) {
      const d = idays[idays.length - 1], dp = idays[idays.length - 2], [da, daP] = await Promise.all([get('history/daily/' + d + '.json'), dp ? get('history/daily/' + dp + '.json') : null]);
      const sp = da && da.zones && da.zones.FR && da.zones.FR.hourly, spP = daP && daP.zones && daP.zones.FR && daP.zones.FR.hourly;
      const gap = (I, S) => { if (!I || !S || S.length !== I.short.length) return null; const v = I.short.map((x, i) => x != null && S[i] != null ? x - S[i] : null).filter(x => x != null); return avgOf(v); };
      const mxOf = I => I ? Math.max(...I.short.filter(x => x != null)) : null;
      const g0 = gap(ID[d], sp), g1 = dp ? gap(ID[dp], spP) : null, x0 = mxOf(ID[d]), x1 = dp ? mxOf(ID[dp]) : null;
      out.push(sec(T('Équilibrage', 'Balancing') + ` <em class="pa-kd">${esc(dayName(d))}</em>`, `<div class="pa-tiles">${g0 != null ? tile(T('Écart déficit − spot', 'Short − spot gap'), sgn(g0, 1), '€/MWh', g1 != null ? g0 - g1 : null, sgn(g1 != null ? g0 - g1 : 0, 1) + ' €', T('vs veille', 'vs prior'), Math.max(1, Math.abs(g1 || 0))) : ''}
        ${x0 != null ? tile(T('Prix d’écart max', 'Max imbalance price'), nf(x0, 0), '€/MWh', x1 != null ? x0 - x1 : null, sgn(x1 != null ? x0 - x1 : 0, 0) + ' €', T('vs veille', 'vs prior'), x1) : ''}</div>
        <div class="pa-card">${steps([sp && sp.length === ID[d].short.length ? sp : [], ID[d].short, ID[d].long], ['#6CB4F5', '#E7B25C', '#B48CF0'])}${axis()}
        <div class="pa-lg"><span><i style="background:#6CB4F5"></i>Spot</span><span><i style="background:#E7B25C"></i>${T('Déficit (court)', 'Short')}</span><span><i style="background:#B48CF0"></i>${T('Excédent (long)', 'Long')}</span></div></div>
        ${src(T('ENTSO-E, prix d’écart France (A85) et spot, au quart d’heure, en escalier', 'ENTSO-E, France imbalance prices (A85) and spot, by quarter-hour, in steps'))}`));
    }
    // 3. flows: France's net position, each border's direction and the day-ahead price gap that explains it
    const X = (xb && xb.countries && xb.countries.FR) || [], net = X.reduce((a, x) => a + (x.net || 0), 0);
    const PZ = {}; ((pr && pr.zones) || []).forEach(z => { PZ[z.code] = z.today; });
    if (X.length) { const mxg = Math.max(...X.map(x => Math.abs(x.net))) || 1;
      out.push(sec(T('Interconnexions', 'Interconnections'), `<div class="pa-card pa-list pa-xb"><div class="pa-oh"><b>${net < 0 ? T('La France exporte', 'France exports') : T('La France importe', 'France imports')}</b><span class="pa-mono">${nf(Math.abs(net) / 1000, 1)} GW</span></div>
        ${X.slice().sort((p, q) => Math.abs(q.net) - Math.abs(p.net)).map(x => { const code = String(x.partner).split(' · ')[0], z = ZN[code], gp = PZ[code] != null && PZ.FR != null ? PZ[code] - PZ.FR : null;
          return `<div><b>${z ? z[0] + ' ' + z[en() ? 2 : 1] : esc(code)}</b><span class="pa-xbar"><i class="${x.net < 0 ? 'ex' : 'im'}" style="width:${(Math.abs(x.net) / mxg * 100).toFixed(0)}%"></i></span><span class="pa-mono ${x.net < 0 ? '' : 'im'}">${x.net < 0 ? '→' : '←'} ${nf(Math.abs(x.net) / 1000, 1)}</span><span class="pa-gap">${gp == null ? '–' : sgn(gp, 0) + ' €'}</span></div>`; }).join('')}
        <p class="pa-note">${T('→ export, ← import, en GW · dernière colonne : prix du voisin moins prix France, spot du jour', '→ export, ← import, in GW · last column: neighbour price minus France price, today’s spot')}</p></div>
        ${src(T('ENTSO-E · flux physiques, dernière heure ; spot base du jour', 'ENTSO-E · physical flows, latest hour; today’s baseload spot'))}`)); }
    // 4. the mix now, with its low-carbon share and CO₂ on one line
    if (tot) out.push(sec(T('Mix en ce moment', 'Mix now'), `<div class="pa-card"><div class="pa-mixk"><div><b>${c ? nf(c.low * 100, 0) : '–'} %</b><small>${T('bas-carbone', 'low-carbon')}</small></div><div><b>${c ? nf(c.g, 0) : '–'}</b><small>gCO₂/kWh</small></div><div><b>${nf(tot / 1000, 1)}</b><small>${T('GW produits', 'GW generated')}</small></div></div>
      <div class="pa-stack">${FUEL.map(([k, , col]) => m[k] > 0 ? `<i style="width:${(m[k] / tot * 100).toFixed(2)}%;background:${col}"></i>` : '').join('')}</div>
      <div class="pa-mixl">${FUEL.filter(([k]) => m[k] > 0).sort((a, b) => m[b[0]] - m[a[0]]).map(([k, l, col]) => `<span><i style="background:${col}"></i>${l.replace(/ \(.*\)/, '')} <b>${nf(m[k] / 1000, 1)}</b></span>`).join('')}</div></div>
      ${src('ENTSO-E · ' + T('dernière heure publiée, GW · CO₂ estimé avec les facteurs de la page Mix (Méthodologie)', 'latest hour published, GW · CO₂ estimated with the Mix page factors (Methodology)'))}`));
    // 5. consumption: today's forecast (data/forecast.json) and what was measured (data/load.json); the temperature outlook
    const fz = fc && fc.zones && fc.zones.FR, fd = fz && fz.days && fz.days[paris()];
    const W = wx && wx.countries && wx.countries.FR && wx.countries.FR.series && wx.countries.FR.series.temp;
    let tw = ''; if (W && W.days) { const k = W.days.map((d, i) => d >= paris() && W.mean[i] != null && W.normal[i] != null ? W.mean[i] - W.normal[i] : null).filter(x => x != null).slice(0, 14);
      if (k.length) { const a = avgOf(k); tw = `<p class="pa-note">${T('Températures, 2 semaines :', 'Temperatures, 2 weeks:')} <b class="${a > 0.5 ? 'up' : a < -0.5 ? 'dn' : ''}">${sgn(a, 1)} °C</b> ${T('vs normale', 'vs normal')} · ${a < -0.5 ? T('plus froid, conso en hausse', 'colder, higher demand') : a > 0.5 ? T('plus doux, conso en baisse', 'milder, lower demand') : T('proche de la normale', 'close to normal')}</p>`; } }
    if (fd && fd.load) { const f = hourly(fd.load), L = ld && ld.countries && ld.countries.FR, a = L && Array.isArray(L.actual) ? hourly(L.actual) : [];
      const pk = Math.max(...f.filter(x => x != null)), ph = f.indexOf(pk);
      out.push(sec(T('Consommation', 'Consumption'), `<div class="pa-card"><div class="pa-ch"><span>${T('Réalisé et prévision', 'Actual and forecast')} · ${dayName(paris())}</span><b>${T('pic', 'peak')} ${nf(pk / 1000, 1)} GW ${T('à', 'at')} ${ph} h</b></div>
        ${line([a.length ? a : [], f], ['#14D3A9', '#6CB4F5'])}${axis()}<div class="pa-lg">${a.some(x => x != null) ? `<span><i style="background:#14D3A9"></i>${T('Réalisé', 'Actual')}</span>` : ''}<span><i style="background:#6CB4F5"></i>${T('Prévision du jour', 'Day forecast')}</span></div>${tw}</div>${src(T('ENTSO-E (consommation) · Open-Meteo (températures)', 'ENTSO-E (load) · Open-Meteo (temperatures)'))}`)); }
    out.push(full('#genmix', T('Toutes les données du système électrique', 'All the power system data')));
    return out.join('');
  }

  // ── News ──
  let nv = 'une', pendingPost = null;
  async function news() {
    if (!approved()) return `<h2 class="pa-h">${T('Veille', 'News')}</h2>` + signIn(T('L’actualité des marchés de l’électricité choisie pour vous, les textes officiels et les réponses de PowerKlock à vos questions.', 'Power market news chosen for you, official texts and PowerKlock’s answers to your questions.'));
    const [E, dg, N, md] = await Promise.all([get('newsletter.json'), get('news_digest.json'), get('news.json'), get('market_digest.json')]);
    if (typeof _nlMe !== 'undefined' && _nlMe === undefined && typeof _nlLoadMe === 'function') { try { await _nlLoadMe(); } catch (_) {} }
    const items = (N && N.items) || [], mine = E && typeof _nlMine === 'function' ? _nlMine(E) : null;
    const left = await askLeft();
    const out = [`<h2 class="pa-h">${T('Veille', 'News')}</h2><div class="pa-date">${mine && (mine.interests || []).length ? T('selon vos ' + mine.interests.length + ' sujets', 'from your ' + mine.interests.length + ' subjects') : T('édition générale', 'general edition')}</div>`,
      `<button type="button" class="pa-ask" id="pa-ask"><span>${PK.askIcon ? PK.askIcon(15) + ' ' : ''}${T('Posez une question à PowerKlock…', 'Ask PowerKlock a question…')}</span>${left != null ? `<span class="pa-left">${left} / 30</span>` : ''}</button>`,
      `<div class="pa-seg">${[['une', T('À la une', 'Top')], ['live', T('En continu', 'Live')], ['off', T('Textes officiels', 'Official texts')], ['posts', T('Posts LinkedIn', 'LinkedIn posts')]].map(([k, l]) => `<button type="button" data-nv="${k}" class="${k === nv ? 'on' : ''}">${l}</button>`).join('')}</div>`];
    const a = (u, t) => `<a href="${esc(/^https?:\/\//.test(u || '') ? u : '#')}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
    const SRC = (names, n) => typeof _newsSrcList === 'function' ? _newsSrcList(names, items, n) : esc((names || []).slice(0, n).join(' · '));   // with the source badges (News)
    const when = d => { const h = (Date.now() - new Date(d)) / 36e5; return h < 1 ? T('à l’instant', 'just now') : h < 24 ? T('il y a ' + Math.round(h) + ' h', Math.round(h) + ' h ago') : dayName(String(d).slice(0, 10)); };
    if (nv === 'une') {
      const S = (mine && mine.stories) || [], L = S[0];
      if (L) out.push(`<article class="pa-card pa-lead"><div class="pa-th">${T('À la une', 'Lead story')}</div><h3>${a(L.link, L.title)}</h3>${typeof _newsKeep === 'function' && _newsKeep(L, en()) ? `<p><b>${T('À retenir.', 'Takeaway.')}</b> ${esc(_newsKeep(L, en()))}</p>` : ''}<div class="pa-src">${SRC(L.sources, 3)}</div></article>`);
      // why the market moved (data/market_digest.json, the analyst notes of the Expert view), moved here from Today
      const ctx = (md && md.context) || [];
      if (ctx.length) out.push(sec(T('Pourquoi ça bouge', 'Why it moves'), `<div class="pa-card pa-why">${ctx.slice(0, 3).map(c => `<div><span class="${c.tone === 'up' ? 'up' : c.tone === 'down' ? 'dn' : ''}">${c.tone === 'up' ? '▲' : c.tone === 'down' ? '▼' : '•'}</span><p><b>${esc(en() ? c.topic_en || c.topic : c.topic)}</b> ${esc(en() ? c.text_en || c.text : c.text)}</p></div>`).join('')}</div>${src(T('Lectures d’analyste rédigées automatiquement à partir des données du site', 'Analyst reads written automatically from the site’s data') + (md.asof ? ' · ' + esc(dayName(md.asof)) : ''))}`));
      const D = (dg && dg.daily && dg.daily.items) || [];
      if (D.length) out.push(sec(T('L’essentiel du jour', 'Today’s essentials'), `<ol class="pa-ol">${D.map(x => `<li>${a(x.link, (en() && x.text_en) || x.text || x.title)}<small>${SRC(x.sources, 2)}</small></li>`).join('')}</ol>`));
      if (S.length > 1) out.push(sec(T('Vos sujets', 'Your subjects'), `<div class="pa-feed">${S.slice(1).map(x => `<div>${a(x.link, x.title)}<small>${SRC(x.sources, 2)}</small></div>`).join('')}</div>`));
    } else if (nv === 'posts') {
      // the team's LinkedIn posts (public.news_post, as News › LinkedIn posts): link, author, note; a post shared from
      // LinkedIn to PowerKlock (share sheet) lands in the form below
      let P = []; try { const { data } = await PKAccount.client().from('news_post').select('id, url, author, note, description, image, created_at').order('created_at', { ascending: false }).limit(40); P = data || []; } catch (_) {}
      out.push(`<div class="pa-card pa-post"><b>${T('Ajouter un post LinkedIn', 'Add a LinkedIn post')}</b><input type="url" id="pa-post-url" class="pa-in" maxlength="600" value="${esc(pendingPost || '')}" placeholder="${T('Lien du post (Partager › Copier le lien)', 'Post link (Share › Copy link)')}">
        <input type="text" id="pa-post-note" class="pa-in" maxlength="300" placeholder="${T('Pourquoi le lire (facultatif)', 'Why read it (optional)')}"><button type="button" class="pa-btn pa-wide" id="pa-post-add">${T('Ajouter', 'Add')}</button><p class="pa-note" id="pa-post-msg">${pendingPost ? T('Post reçu de LinkedIn : ajoutez une note si vous voulez, puis « Ajouter ».', 'Post received from LinkedIn: add a note if you like, then « Add ».') : T('Depuis l’app LinkedIn : Partager › PowerKlock (Android, app installée) ; ou copiez le lien ici.', 'From the LinkedIn app: Share › PowerKlock (Android, installed app); or paste the link here.')}</p></div>`);
      out.push(P.length ? `<div class="pa-feed">${P.map(x => `<div>${a(x.url, x.author || (typeof _newsAuthorOf === 'function' ? _newsAuthorOf(x.url) : '') || 'LinkedIn')}${typeof _newsPostTitle === 'function' && _newsPostTitle(x.url) ? `<p class="pa-pt">${esc(_newsPostTitle(x.url))}</p>` : ''}${x.note ? `<p class="pa-pn">${esc(x.note)}</p>` : ''}${x.image ? `<img class="pa-pimg" src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${x.description ? `<p class="pa-pd">${esc(x.description)}</p>${typeof _newsPostMore === 'function' ? _newsPostMore(x.description) : ''}` : ''}${typeof _newsPostTopics === 'function' && _newsPostTopics(x).length ? `<span class="pa-pills">${_newsPostTopics(x).map(t => `<span class="news-tag">${esc(_newsTagL(t))}</span>`).join(' ')}</span>` : ''}<small>${esc(typeof _newsPostWhen === 'function' ? _newsPostWhen(x) : when(x.created_at))}</small></div>`).join('')}</div>` : `<p class="pa-note">${T('Aucun post pour l’instant.', 'No post yet.')}</p>`);
    } else {
      const off = nv === 'off';
      // official texts: the public consultations still open first, by closing date (data/newsletter.json › cons)
      const CS = off ? ((E && E.cons) || []).filter(c => c.deadline && c.deadline >= paris()).sort((p, q) => p.deadline.localeCompare(q.deadline)) : [];
      if (CS.length) out.push(sec(T('Consultations ouvertes', 'Open consultations'), `<div class="pa-feed">${CS.map(c => `<div>${a(c.link, c.title)}<small>${esc(c.source)} · <b class="pa-dl">${T('jusqu’au', 'until')} ${esc(dayName(c.deadline))}</b></small></div>`).join('')}</div>`));
      const L = items.filter(i => off ? (i.tags || []).includes('official') : !(i.tags || []).includes('official') && !(i.tags || []).includes('research')).sort((p, q) => String(q.date).localeCompare(String(p.date))).slice(0, 40);
      out.push(L.length ? `<div class="pa-feed">${L.map(i => `<div>${a(i.link, i.title)}<small>${typeof _newsTrust === 'function' ? _newsTrust(i) : ''}${esc(i.source)} · ${esc(when(i.date))}</small>${typeof _newsPills === 'function' ? `<span class="pa-pills">${_newsPills(i)}</span>` : ''}</div>`).join('')}</div>` : `<p class="pa-note">${T('Rien pour l’instant.', 'Nothing yet.')}</p>`);
    }
    out.push(full('#intel/news', T('Toute la Veille', 'All the News')));
    return out.join('');
  }
  async function askLeft() { try { const { data } = await PKAccount.client().rpc('ask_left'); return data && data.ok ? data.left : null; } catch (_) { return null; } }

  // ── Dashboards ──
  async function boards() {
    if (!signed()) return `<h2 class="pa-h">${T('Mes tableaux', 'My boards')}</h2>` + signIn(T('Vos propres pages de graphiques, enregistrées sur votre compte et retrouvées sur chaque appareil.', 'Your own pages of charts, saved to your account and found on every device.'));
    const B = window.PKDash && PKDash.boards ? PKDash.boards() : [];
    return `<h2 class="pa-h">${T('Mes tableaux', 'My boards')}</h2><div class="pa-date">${B.length} ${T(B.length > 1 ? 'tableaux' : 'tableau', B.length > 1 ? 'boards' : 'board')}</div>
      <div class="pa-card pa-list pa-boards">${B.map(b => `<button type="button" data-board="${esc(b.id)}"><b>${esc(b.name)}</b><span>${b.n} ${T('widgets', 'widgets')} ›</span></button>`).join('') || `<p class="pa-note">${T('Aucun tableau pour l’instant.', 'No board yet.')}</p>`}</div>
      <p class="pa-note">${T('Un tableau s’ouvre en pleine page, un graphique par ligne. Ajoutez des graphiques depuis n’importe quelle page avec ☆.', 'A board opens full page, one chart per row. Add charts from any page with ☆.')}</p>${full('#dashboards', T('Gérer mes tableaux', 'Manage my boards'))}`;
  }

  // ── Alerts ──
  async function alerts() {
    if (!signed()) return `<h2 class="pa-h">${T('Alertes', 'Alerts')}</h2>` + signIn(T('Un e-mail ou une notification dès que le marché franchit un seuil : prix négatifs, Cal, jours de pointe…', 'An e-mail or a notification when the market crosses a level: negative prices, Cal, peak days…'));
    const A = window.PKAlerts, hits = A && A.hits ? A.hits() : [], rules = A && A.rules ? A.rules() : [];
    const push = window.PKPush ? await PKPush.state() : null;
    const out = [`<h2 class="pa-h">${T('Alertes', 'Alerts')}</h2><div class="pa-date">${T('aujourd’hui et demain', 'today and tomorrow')}</div>`];
    if (push && push.supported) out.push(`<div class="pa-card pa-notif"><div><b>${T('Notifications sur cet appareil', 'Notifications on this device')}</b><small>${push.on ? T('Activées : vos alertes arrivent ici, en plus de l’e-mail.', 'On: your alerts come here, as well as by e-mail.') : push.blocked ? T('Bloquées dans les réglages du téléphone pour ce site.', 'Blocked in the phone’s settings for this site.') : T('Recevez vos alertes ici, en plus de l’e-mail.', 'Get your alerts here, as well as by e-mail.')}</small></div><button type="button" class="pa-sw${push.on ? ' on' : ''}" id="pa-push" role="switch" aria-checked="${!!push.on}"${push.blocked ? ' disabled' : ''}></button></div>`);
    else if (push && push.iosHint) out.push(`<div class="pa-card pa-notif"><div><b>${T('Notifications', 'Notifications')}</b><small>${T('Sur iPhone, ajoutez d’abord PowerKlock à l’écran d’accueil (Partager › Sur l’écran d’accueil), puis ouvrez-le depuis son icône.', 'On iPhone, first add PowerKlock to the home screen (Share › Add to Home Screen), then open it from its icon.')}</small></div></div>`);
    out.push(sec(T('Déclenchées', 'Triggered'), hits.length ? hits.map(h => `<div class="pa-card pa-hit"><span class="pa-dot ${esc(h.kind)}"></span><div><b>${esc(A.label(h.kind))}</b><small>${esc(h.text)}</small></div></div>`).join('') : `<p class="pa-note">${T('Rien de déclenché pour aujourd’hui et demain.', 'Nothing triggered for today and tomorrow.')}</p>`));
    out.push(sec(T('Mes alertes', 'My alerts'), rules.length ? `<div class="pa-card pa-list">${rules.map(r => `<div class="pa-rule"><div class="pa-rt">${A.text(r)}</div><button type="button" class="pa-sw${r.active === false ? '' : ' on'}" data-rule="${esc(r.id)}" role="switch" aria-checked="${r.active !== false}"></button></div>`).join('')}</div>` : `<p class="pa-note">${T('Aucune alerte pour l’instant.', 'No alert yet.')}</p>`));
    out.push(`<button type="button" class="pa-btn pa-wide" id="pa-newal">+ ${T('Nouvelle alerte', 'New alert')}</button>`);
    return out.join('');
  }

  // ── Account ──
  async function me() {
    if (!signed()) return `<h2 class="pa-h">${T('Compte', 'Account')}</h2>` + signIn(T('Connectez-vous pour vos sujets, votre newsletter, vos alertes et vos tableaux.', 'Sign in for your subjects, newsletter, alerts and boards.')) + full('#today', T('Version complète du site', 'Full version of the site'));
    const mail = PKAccount.user.email || '', ini = (mail.match(/[a-z0-9]/i) || ['?'])[0].toUpperCase();
    const st = localStorage.getItem('pk-app-start') || 'today';
    const li = (act, b, s) => `<button type="button" class="pa-li" data-act="${act}"><span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span><i>${act === 'full' ? '↗' : '›'}</i></button>`;
    return `<div class="pa-me"><span class="pa-av pa-big">${esc(ini)}</span><div><b>${esc(mail)}</b><small>${T('Membre', 'Member')}</small></div></div>
      <div class="pa-card pa-list">${li('subjects', T('Mes sujets', 'My subjects'), T('Ce que votre Veille et votre newsletter mettent en premier', 'What your News and newsletter put first'))}
      ${li('newsletter', 'Newsletter', T('Éditions, adresse, mots-clés', 'Editions, address, keywords'))}${li('display', T('Affichage', 'Display'), T('Langue, thème', 'Language, theme'))}
      <div class="pa-li"><span><b>${T('Onglet d’ouverture', 'Opening tab')}</b><small>${T('Ce que l’app montre en premier', 'What the app shows first')}</small></span></div>
      <div class="pa-seg pa-start">${TABS.filter(t => ['today', 'grid', 'boards'].includes(t[0])).map(([k, l]) => `<button type="button" data-start="${k}" class="${k === st ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${li('install', T('Installer l’app', 'Install the app'), T('Sur l’écran d’accueil, comme une application', 'On the home screen, like an app'))}
      ${li('mcp', T('Connecteur pour Claude', 'Connector for Claude'), T('PowerKlock dans votre Claude', 'PowerKlock inside your Claude'))}${li('tour', T('Visite guidée', 'Guided tour'), T('Où trouver chaque chose', 'Where to find everything'))}
      ${li('account', T('Mon compte', 'My account'), T('Mot de passe, suppression', 'Password, deletion'))}${li('full', T('Version complète du site', 'Full version of the site'), T('Pricer PPA, BESS, historiques, cartes', 'PPA pricer, BESS, history, maps'))}
      <button type="button" class="pa-li pa-out" data-act="out"><span><b>${T('Se déconnecter', 'Sign out')}</b></span></button></div>`;
  }

  // ── sharing (the phone's own share sheet, Web Share): the morning brief as text, a chart as an image with its title,
  // source and link, an article as its title and link; nothing leaves without the reader's choice in the sheet ──
  const SHARE_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>';
  const canShare = () => !!navigator.share;
  const appUrl = t => location.origin + '/?app=1#app/' + (t || cur);
  async function shareText(title, text, url) { try { await navigator.share({ title, text, url }); } catch (_) {} }
  // a chart card as a 1080 × 1080 picture: PowerKlock, the title, the figure, the chart, the source and the address
  async function chartImage(sec) {
    const W = 1080, H = 1080, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), css = getComputedStyle(document.documentElement);
    const bg = css.getPropertyValue('--bg').trim() || '#0a0e13', tx = css.getPropertyValue('--text').trim() || '#E8EEF4', t2 = css.getPropertyValue('--text2').trim() || '#9FB0C0';
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // the logo, as everywhere the brand stands alone (the light one on a light theme)
    const logo = new Image(); logo.src = document.documentElement.getAttribute('data-theme') === 'light' ? 'assets/logo-header-light.png' : 'assets/logo-header.png';
    await new Promise(r => { logo.onload = r; logo.onerror = r; });
    if (logo.naturalWidth) { const lh = 56, lw = logo.naturalWidth * lh / logo.naturalHeight; g.drawImage(logo, 60, 52, lw, lh); }
    const h3 = (sec.querySelector('.pa-k') || {}).textContent || '', ch = sec.querySelector('.pa-ch');
    g.fillStyle = t2; g.font = '600 30px Inter, sans-serif'; g.fillText(h3.toUpperCase().slice(0, 48), 60, 170);
    if (ch) { const sp = ch.querySelector('span'), b = ch.querySelector('b');
      g.fillStyle = tx; g.font = '500 34px Inter, sans-serif'; g.fillText((sp ? sp.textContent : '').slice(0, 46), 60, 228);
      g.font = '700 54px "JetBrains Mono", Menlo, monospace'; g.fillStyle = b && b.classList.contains('up') ? '#ED6965' : b && b.classList.contains('dn') ? '#14D3A9' : tx; g.fillText((b ? b.textContent : '').slice(0, 30), 60, 300); }
    const X = 60, Y = 360, CW = 960, CH = 520;
    const bars = sec.querySelector('.pa-bars'), svg = sec.querySelector('svg.pa-line');
    if (bars) { const is = [...bars.children], w = CW / is.length;
      is.forEach((i, k) => { const h = parseFloat(i.style.height) / 100 * CH; g.fillStyle = i.classList.contains('neg') ? '#6CB4F5' : i.classList.contains('lo') ? '#14D3A9' : '#ED6965'; g.fillRect(X + k * w + 3, Y + CH - h, w - 6, h); }); }
    else if (svg) { const x = svg.cloneNode(true); x.setAttribute('width', CW); x.setAttribute('height', CH); x.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(x));
      await new Promise(r => { img.onload = r; img.onerror = r; }); try { g.drawImage(img, X, Y, CW, CH); } catch (_) {} }
    const ax = sec.querySelector('.pa-axis'); if (ax) { const ls = [...ax.children]; g.fillStyle = t2; g.font = '400 26px Inter, sans-serif'; ls.forEach((l, k) => { const tw = g.measureText(l.textContent).width; g.fillText(l.textContent, Math.min(X + CW - tw, Math.max(X, X + k * CW / Math.max(1, ls.length - 1) - tw / 2)), Y + CH + 44); }); }
    const src = (sec.querySelector('.pa-src') || {}).textContent || '';
    g.fillStyle = t2; g.font = '400 26px Inter, sans-serif'; g.fillText((T('Source : ', 'Source: ') + src.replace(/^Sources?\s*:\s*/i, '')).slice(0, 70), 60, 1000);
    g.fillStyle = '#14D3A9'; g.font = '600 28px Inter, sans-serif'; g.fillText('powerklock.com', 60, 1044);
    return new Promise(r => c.toBlob(b => r(b), 'image/png'));
  }
  async function shareChart(sec) {
    const title = 'Power.Klock · ' + ((sec.querySelector('.pa-k') || {}).textContent || '');
    const blob = await chartImage(sec), file = blob && new File([blob], 'powerklock.png', { type: 'image/png' });
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title, text: title + '\n' + appUrl() }); return; } catch (_) { return; } }
    shareText(title, title, appUrl());
  }
  // a share button beside each chart's title, each article and the morning brief
  function decorate(m) {
    if (!canShare()) return;
    m.querySelectorAll('.pa-sec').forEach(sec => { if (!sec.querySelector('.pa-bars, svg.pa-line')) return; const k = sec.querySelector('.pa-k'); if (!k || k.querySelector('.pa-shr-b')) return;
      k.insertAdjacentHTML('beforeend', `<button type="button" class="pa-shr-b" aria-label="${T('Partager ce graphique', 'Share this chart')}">${SHARE_IC}</button>`);
      k.querySelector('.pa-shr-b').addEventListener('click', () => shareChart(sec)); });
    const br = m.querySelector('.pa-brief'); if (br && !br.querySelector('.pa-shr-b')) {
      br.insertAdjacentHTML('beforeend', `<button type="button" class="pa-shr-b pa-shr-t">${SHARE_IC} ${T('Partager', 'Share')}</button>`);
      br.querySelector('.pa-shr-b').addEventListener('click', () => { const t = br.cloneNode(true); t.querySelectorAll('button').forEach(x => x.remove());
        shareText('Power.Klock · ' + T('le point du matin', 'the morning brief'), t.textContent.trim() + '\n\n' + dayName(paris(), true), appUrl('today')); }); }
    m.querySelectorAll('.pa-feed > div, .pa-ol > li, .pa-lead').forEach(it => { const a = it.querySelector('a[href^="http"]'); if (!a || it.querySelector('.pa-shr-b')) return;
      it.insertAdjacentHTML('beforeend', `<button type="button" class="pa-shr-b pa-shr-i" aria-label="${T('Partager l’article', 'Share the article')}">${SHARE_IC}</button>`);
      it.querySelector('.pa-shr-b').addEventListener('click', () => shareText(a.textContent.trim(), a.textContent.trim() + (it.querySelector('p b') ? '\n' + it.querySelector('p').textContent.trim() : ''), a.href)); });
  }

  // ── drawing and wiring ──
  let seq = 0;
  async function draw() {
    const main = root.querySelector('#pa-main'), n = ++seq;
    if (!main.innerHTML) main.innerHTML = '<div class="pa-load"></div>';
    let html = '';
    try { html = await ({ today, grid, news, boards, alerts, me }[cur] || today)(); } catch (e) { console.warn('[app]', e); html = `<p class="pa-note">${T('Données indisponibles pour l’instant.', 'Data unavailable for now.')}</p>`; }
    if (n !== seq) return;
    main.innerHTML = html; main.scrollTop = 0;
    wire(main); decorate(main);
    const up = root.querySelector('#pa-up'); if (up) up.textContent = navigator.onLine === false ? T('hors ligne', 'offline') : '';
  }
  function wire(m) {
    m.querySelectorAll('[data-full]').forEach(a => a.addEventListener('click', () => leave()));
    m.querySelectorAll('[data-auth]').forEach(b => b.addEventListener('click', () => window.PKDash && PKDash.openAuth && PKDash.openAuth(b.dataset.auth)));
    m.querySelectorAll('[data-more]').forEach(b => b.addEventListener('click', () => { const c = b.closest('.pa-fold'); c.classList.toggle('open'); b.textContent = c.classList.contains('open') ? T('Réduire', 'Show less') : T('Lire la suite', 'Read more'); }));
    m.querySelectorAll('[data-nv]').forEach(b => b.addEventListener('click', () => { nv = b.dataset.nv; draw(); }));
    const ask = m.querySelector('#pa-ask'); if (ask) ask.addEventListener('click', () => { const d = document.getElementById('ask-drawer'); if (d && d.parentNode !== document.body) document.body.appendChild(d);   // out of the hidden News page
      if (typeof _askWire === 'function') _askWire(); if (typeof window.askOpen === 'function') window.askOpen(); });
    const pa = m.querySelector('#pa-post-add'); if (pa) pa.addEventListener('click', async () => {
      const u = m.querySelector('#pa-post-url').value.trim(), msg = m.querySelector('#pa-post-msg');
      if (!/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(u)) { msg.textContent = T('Collez le lien d’un post LinkedIn.', 'Paste the link of a LinkedIn post.'); return; }
      pa.disabled = true;
      const author = typeof _newsAuthorOf === 'function' ? _newsAuthorOf(u) : null;
      const { error } = await PKAccount.client().from('news_post').insert({ url: u.split('?')[0], author: author || null, note: m.querySelector('#pa-post-note').value.trim() || null });
      if (error) { msg.textContent = T('Non ajouté : ', 'Not added: ') + error.message; pa.disabled = false; return; }
      pendingPost = null; draw();
    });
    m.querySelectorAll('[data-board]').forEach(b => b.addEventListener('click', () => { if (PKDash.select) PKDash.select(b.dataset.board); leave(); location.hash = '#dashboards'; }));
    m.querySelectorAll('[data-rule]').forEach(b => b.addEventListener('click', async () => { b.classList.toggle('on'); try { await PKAlerts.toggle(b.dataset.rule); } catch (_) {} draw(); }));
    const na = m.querySelector('#pa-newal'); if (na) na.addEventListener('click', () => window.PKSetup && PKSetup.settings('alerts'));
    const pu = m.querySelector('#pa-push'); if (pu) pu.addEventListener('click', async () => { pu.disabled = true; try { await (pu.classList.contains('on') ? PKPush.off() : PKPush.on()); } catch (e) { alert(T('Notifications non activées : ', 'Notifications not turned on: ') + (e.message || e)); } draw(); });
    m.querySelectorAll('[data-start]').forEach(b => b.addEventListener('click', () => { try { localStorage.setItem('pk-app-start', b.dataset.start); } catch (_) {} m.querySelectorAll('[data-start]').forEach(x => x.classList.toggle('on', x === b)); }));
    m.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (['subjects', 'newsletter', 'display'].includes(a) && window.PKSetup) PKSetup.settings(a);
      else if (a === 'install') install();
      else if (a === 'mcp' && window.PKDash) { PKDash.openAccount(); setTimeout(() => { const t = document.getElementById('pkd-mcp'); if (t) t.scrollIntoView({ block: 'start' }); }, 400); }
      else if (a === 'account' && window.PKDash) PKDash.openAccount();
      else if (a === 'tour' && window.PKTour) { leave(); location.hash = '#today'; setTimeout(() => PKTour.start(), 600); }
      else if (a === 'full') { leave(); location.hash = '#today'; }
      else if (a === 'out') PKAccount.signOut().then(() => draw());
    }));
  }

  // ── installing it: Android and desktop Chrome offer a prompt; iPhone needs Share › Add to Home Screen ──
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  function install() {
    if (standalone()) { alert(T('PowerKlock est déjà installé sur cet appareil.', 'PowerKlock is already installed on this device.')); return; }
    if (deferred) { deferred.prompt(); deferred.userChoice.finally(() => { deferred = null; }); return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const ov = document.createElement('div'); ov.className = 'pa-sheet-ov'; ov.setAttribute('translate', 'no');
    ov.innerHTML = `<div class="pa-sheet" role="dialog" aria-modal="true"><b>${T('Installer PowerKlock', 'Install PowerKlock')}</b>
      <ol>${ios ? `<li>${T('Touchez le bouton Partager', 'Tap the Share button')} <span class="pa-shr">⬆︎</span> ${T('en bas de Safari.', 'at the bottom of Safari.')}</li><li>${T('Choisissez « Sur l’écran d’accueil ».', 'Choose « Add to Home Screen ».')}</li><li>${T('Touchez « Ajouter » : l’icône PowerKlock apparaît, l’app s’ouvre en plein écran.', 'Tap « Add »: the PowerKlock icon appears, the app opens full screen.')}</li>`
        : `<li>${T('Ouvrez le menu du navigateur (⋮).', 'Open the browser menu (⋮).')}</li><li>${T('Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».', 'Choose « Install app » or « Add to Home screen ».')}</li>`}</ol>
      <button type="button" class="pa-btn pa-wide">${T('J’ai compris', 'Got it')}</button></div>`;
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('.pa-btn')) ov.remove(); });
    document.body.appendChild(ov);
  }

  // ── alert notifications on this device (Web Push, warehouse migration 040; sent by scripts/alerts.py, shown by sw.js) ──
  const PKPush = {
    async state() {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
      if (!ok) return { supported: false, iosHint: ios && !standalone() };
      let sub = null; try { const r = await navigator.serviceWorker.getRegistration(); sub = r && await r.pushManager.getSubscription(); } catch (_) {}
      return { supported: true, on: !!sub && Notification.permission === 'granted', blocked: Notification.permission === 'denied' };
    },
    async on() {
      const cl = PKAccount.client();
      const { data } = await cl.from('push_config').select('v').eq('k', 'vapid_public').maybeSingle();
      if (!data || !data.v) throw new Error(T('les notifications ne sont pas encore ouvertes sur le site', 'notifications are not open on the site yet'));
      if (await Notification.requestPermission() !== 'granted') throw new Error(T('autorisation refusée', 'permission refused'));
      const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
      const raw = atob(data.v.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((data.v.length + 3) % 4));
      const key = Uint8Array.from(raw, c => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const j = sub.toJSON();
      const { data: ok, error } = await cl.rpc('push_save', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent.slice(0, 200) });
      if (error || !ok) { await sub.unsubscribe(); throw error || new Error(T('non enregistré', 'not saved')); }
    },
    async off() {
      const r = await navigator.serviceWorker.getRegistration(), sub = r && await r.pushManager.getSubscription();
      if (!sub) return;
      try { await PKAccount.client().rpc('push_drop', { p_endpoint: sub.endpoint }); } catch (_) {}
      await sub.unsubscribe();
    },
  };
  window.PKPush = PKPush;

  // the icon's badge: the alerts of today and tomorrow (installed app)
  document.addEventListener('pk-alerts', e => {
    const n = (e.detail && e.detail.n) || 0, b = document.getElementById('pa-badge');
    if (b) { b.hidden = !n; b.textContent = n; }
    try { if (standalone() && navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()); } catch (_) {}
    if (cur === 'alerts' && H.classList.contains('pk-app')) draw();
  });

  // the service worker: the site and its last data stay readable without a network (sw.js)
  if ('serviceWorker' in navigator && location.protocol === 'https:') window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('[sw]', e)));

  function boot() {
    // launched from the home screen: straight into the app (the manifest opens /?app=1)
    if ((/[?&]app=1/.test(location.search) || (standalone() && !location.hash)) && !/^#app/.test(location.hash)) history.replaceState(null, '', location.pathname + '#app/' + (localStorage.getItem('pk-app-start') || 'today'));
    window.addEventListener('hashchange', route);
    window.addEventListener('online', () => { fresh(); if (H.classList.contains('pk-app')) draw(); });
    window.addEventListener('offline', () => { const up = document.getElementById('pa-up'); if (up) up.textContent = T('hors ligne', 'offline'); });
    if (window.PKAccount && PKAccount.onChange) PKAccount.onChange(() => { if (H.classList.contains('pk-app')) show(cur); });
    route();
  }
  window.PKApp = { open: t => go(t || 'today'), install, sharePost: u => { pendingPost = u; nv = 'posts'; if (!H.classList.contains('pk-app')) enter(); go('news'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
