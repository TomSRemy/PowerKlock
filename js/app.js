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
  // the app's light data file (data/app.json, scripts/build_app_json.py): what Today and Grid draw, cut from the site's
  // data files and kept under their names with the same shape (about 60 KB instead of about 2 MB of history files).
  // Read first; a file it does not hold, and every file when app.json is missing or older than two hours (its job
  // stopped), is read from the site's own files as before. France's generation of the day is never in it: Grid reads
  // it live (get()). tests/test_app_json.py checks that both ways draw the same screens.
  const APP_MAX_AGE = 2 * 3600e3;
  const bundle = () => C['app.json'] || (C['app.json'] = fetch(BASE() + 'app.json?t=' + Math.floor(Date.now() / 3e5)).then(r => r.ok ? r.json() : null)
    .then(j => j && j.files && Date.now() - Date.parse(j.built) < APP_MAX_AGE ? j.files : null).catch(() => null));
  const lite = async p => { const b = await bundle(); return b && b[p] != null ? b[p] : get(p); };
  const signed = () => !!(window.PKAccount && PKAccount.user);
  const approved = () => signed() && !H.classList.contains('pk-public');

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
    root.innerHTML = `<header class="pa-top"><img src="assets/logo-header-beta.png" alt="PowerKlock" class="pa-logo"><span class="pa-sp"></span><span class="pa-up" id="pa-up"></span>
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
  const axis = () => `<div class="pa-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>`;
  const hourly = arr => { if (!Array.isArray(arr) || !arr.length) return []; const per = arr.length / 24; if (per <= 1) return arr.slice(0, 24); const out = []; for (let i = 0; i < 24; i++) { const v = arr.slice(i * per, (i + 1) * per).filter(x => x != null); out.push(v.length ? v.reduce((a, b) => a + b, 0) / v.length : null); } return out; };

  // ── Today, v2: a chart or a picture per block, one line of figures at most, the explanations behind « i »
  // (the owner, 6 Dec. 2026: « beaucoup de texte, je préfère une approche plus graphique ») ──
  const avgOf = a => { const v = (a || []).filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const dirOf = (c, base) => c == null || isNaN(c) ? 'flat' : Math.abs(base ? c / base * 100 : c) < 0.5 ? 'flat' : c > 0 ? 'up' : 'down';   // rise red, fall green, steady grey under 0.5 %
  const cls = d => d === 'up' ? 'up' : d === 'down' ? 'dn' : 'fl';
  const sgn = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const arr = d => d === 'up' ? '▲' : d === 'down' ? '▼' : '=';
  const COL = { up: '#ED6965', down: '#14D3A9', flat: '#8D99AE' };
  const shortDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const monthName = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  // a block: title, the picture, one short grey source line; the method and caveats behind « i »
  const blk = (title, body, source, info, right) => body ? `<section class="pa-sec"><h3 class="pa-k"><span>${title}</span>${right ? `<em class="pa-kd">${right}</em>` : ''}${info ? `<button type="button" class="pa-i" data-i aria-label="${T('Méthode et sources', 'Method and sources')}">i</button>` : ''}</h3>${body}${info ? `<p class="pa-info" hidden>${info}</p>` : ''}${source ? `<p class="pa-src">${source}</p>` : ''}</section>` : '';
  // a sparkline: one point per session or week, straight lines (CLAUDE.md), the last point in the colour of its change
  function spark(v, dir, h = 30) {
    const s = v.filter(x => x != null); if (s.length < 2) return '';
    const mx = Math.max(...s), mn = Math.min(...s), n = v.length, X = i => (i * 100 / (n - 1)).toFixed(1), Y = x => (h - 3 - (x - mn) / ((mx - mn) || 1) * (h - 6)).toFixed(1);
    const pts = v.map((x, i) => x == null ? null : X(i) + ',' + Y(x)).filter(Boolean);
    return `<svg class="pa-spk" viewBox="0 0 100 ${h}" preserveAspectRatio="none"><polyline points="${pts.join(' ')}" fill="none" stroke="var(--text3)" stroke-width="1.4" vector-effect="non-scaling-stroke"/><circle cx="${X(n - 1)}" cy="${Y(v[n - 1])}" r="2.6" fill="${COL[dir]}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const spread2 = hs => { const v = hs.filter(x => x != null).sort((a, b) => a - b); return v.length >= 4 ? (v[v.length - 1] + v[v.length - 2] - v[0] - v[1]) / 2 : null; };
  const goCsv = async () => { const b = await bundle(); return b && typeof b['go_prices.csv'] === 'string' ? b['go_prices.csv'] : C['go_prices.csv'] || (C['go_prices.csv'] = fetch(BASE() + 'go_prices.csv?t=' + Math.floor(Date.now() / 3e5)).then(r => r.ok ? r.text() : '').catch(() => '')); };
  async function today() {
    const [E, tmr, tdy, ydy, neg, pp, fm, cm, fc, cap, bd, ev, ac, gc] = await Promise.all([lite('newsletter.json'), lite('history/daily/' + paris(1) + '.json'), lite('history/daily/' + paris() + '.json'), lite('history/daily/' + paris(-1) + '.json'),
      lite('neg_forecast.json'), lite('rte_pp.json'), lite('fr_market.json'), lite('commodities.json'), lite('history/fr_market_contracts_FR.json'), lite('history/fr_capture.json'), lite('history/bess_da.json'), lite('events.json'), lite('auction_calendar.json'), goCsv()]);
    const out = [`<h2 class="pa-h">${T('Aujourd’hui', 'Today')}</h2><div class="pa-date">${dayName(paris(), true)}</div>`];
    // the reader's favourite zones (decision D11, js/scope.js PKFav): the first one leads, the others follow in a short list; none: France
    const FV = window.PKFav ? PKFav.list() : [], Z0 = FV[0] || 'FR', zN = c => c === 'FR' ? 'France' : PKFav.name(c);
    const ZA = (j, c) => j && j.zones && j.zones[c] && j.zones[c].avg != null ? j.zones[c] : null, FR = j => ZA(j, Z0);
    // 1. the spot: tomorrow against today once published (about 13:00), else today against yesterday; bars = one price per hour
    const hasT = !!FR(tmr), D = hasT ? [paris(1), FR(tmr)] : FR(tdy) ? [paris(), FR(tdy)] : null, R = hasT ? FR(tdy) : FR(ydy);
    if (D) {
      const z = D[1], hs = hourly(z.hourly), rh = R ? hourly(R.hourly) : [], v = hs.filter(x => x != null), mn = Math.min(...v), mx = Math.max(...v), lo = [...v].sort((a, b) => a - b)[Math.floor(v.length / 4)];
      const c = R ? z.avg - R.avg : null, d = dirOf(c, R && R.avg), pb = z.peakAvg != null ? z.peakAvg - z.avg : null, sp = spread2(hs), spR = spread2(rh), nh = z.negH != null ? z.negH : z.negHours;
      const tf = Z0 === 'FR' && !hasT && neg && neg.days && neg.days[paris(1)] ? avgOf(neg.days[paris(1)].price) : null;   // the forecast is France's
      const star = FV.length ? '<b class="pk-fav-star" aria-hidden="true">★</b>' : '';
      out.push(blk(star + (Z0 === 'FR' ? (hasT ? T('Spot France · demain', 'France spot · tomorrow') : T('Spot France · aujourd’hui', 'France spot · today'))
        : T('Spot ', '') + esc(zN(Z0)) + T('', ' spot') + (hasT ? T(' · demain', ' · tomorrow') : T(' · aujourd’hui', ' · today'))), `<div class="pa-card pa-hero">
        <div class="pa-hv"><b>${nf(z.avg, 2)}</b><span>€/MWh</span>${c != null ? `<i class="${cls(d)}">${arr(d)} ${sgn(c / R.avg * 100, 1)} %</i>` : ''}${tf != null ? `<span class="pa-chip">${T('demain', 'tomorrow')} ≈ ${nf(tf, 0)} €</span>` : ''}</div>
        ${bars(hs, lo)}<div class="pa-axis"><span>0 h</span><span>↓ ${hs.indexOf(mn)} h · ${nf(mn, 0)}</span><span>↑ ${hs.indexOf(mx)} h · ${nf(mx, 0)}</span><span>24 h</span></div>
        <div class="pa-hk"><div><small>${T('Pointe − base', 'Peak − base')}</small><b>${sgn(pb, 1)}</b></div><div><small>${T('Spread 2 h', '2 h spread')}</small><b class="${spR != null ? cls(dirOf(sp - spR, spR)) : ''}">${nf(sp, 0)}</b></div><div><small>${T('Heures ≤ 0', 'Hours ≤ 0')}</small><b>${nf(nh, nh % 1 ? 2 : 0)} h</b></div></div></div>`,
        'ENTSO-E · ' + esc(dayName(D[0])),
        T('Moyenne publiée du jour de livraison et un prix par heure (barres plates). Variation contre ', 'Published average of the delivery day and one price per hour (flat bars). Change against ') + (hasT ? T('aujourd’hui', 'today') : T('hier', 'yesterday')) + T('. Spread 2 h : moyenne des 2 heures les plus chères moins celle des 2 moins chères, ce que capte une batterie de 2 h sur un cycle. Demain est publié vers 13 h ; avant, la prévision PowerKlock.', '. 2 h spread: mean of the 2 dearest hours minus the 2 cheapest, what a 2 h battery captures on one cycle. Tomorrow comes out about 13:00; before, the PowerKlock forecast.')));
    }
    if (FV.length > 1) {
      const rows = FV.slice(1).map(c => { const a = hasT ? ZA(tmr, c) : ZA(tdy, c), b = hasT ? ZA(tdy, c) : ZA(ydy, c); if (!a) return '';
        const ch = b ? a.avg - b.avg : null, d = dirOf(ch, b && b.avg);
        return `<div class="pa-fz"><span><b class="pk-fav-star" aria-hidden="true">★</b>${esc(zN(c))}</span><b>${nf(a.avg, 2)}<em> €/MWh</em></b><i class="${cls(d)}">${ch != null ? arr(d) + ' ' + sgn(ch / b.avg * 100, 1) + ' %' : ''}</i></div>`; }).join('');
      if (rows) out.push(blk(T('Vos autres zones · ', 'Your other zones · ') + (hasT ? T('demain', 'tomorrow') : T('aujourd’hui', 'today')), `<div class="pa-card pa-fzs">${rows}</div>`, 'ENTSO-E', ''));
    }
    // 2. the morning brief, two lines, unfolded on a tap
    const brief = E && ((en() && E.brief_en) || E.brief);
    if (brief) out.push(`<div class="pa-card pa-brief pa-fold"><p><b>${T('Le point du matin.', 'The morning brief.')}</b> ${esc(String(brief).split(/\n\s*\n/)[0])}</p><button type="button" class="pa-more" data-more>${T('Lire la suite', 'Read more')}</button></div>`);
    // 3. the forward curve and its drivers: each tile its last 30 sessions, its price and its change on the session before
    const CF = (fc && fc.FR) || {}, byName = n => Object.values(CF).find(x => x.marketName === n);
    const FC = (fm && fm.forwardCurve) || [], f = t => FC.find(x => x.tenor === t);
    const last30 = pts => pts.slice(-30);
    const ft = (lbl, pts, u, href, dec = 2) => { if (!pts || pts.length < 2) return ''; const v = pts.map(p => p[1]), a = v[v.length - 1], b = v[v.length - 2], p = b ? (a / b - 1) * 100 : 0, d = dirOf(p);
      return `<a class="pa-ft" href="${href}" data-full><span>${lbl}</span><b>${nf(a, dec)}<em>${u}</em></b><i class="${cls(d)}">${arr(d)} ${nf(Math.abs(p), 1)} %</i>${spark(v.slice(-30), d)}</a>`; };
    const fpts = t => { const r = f(t), c = r && byName(r.contract); return c && c.points ? last30(Object.entries(c.points).sort((x, y) => x[0].localeCompare(y[0]))) : null; };
    const fname = t => { const r = f(t); return r ? String(r.contract).replace(/^FR |\s*base$/g, '').replace(/^Q(\d) (\d\d)$/, 'Q$1-$2') : t; };
    const cy = f('Y+1') ? String(f('Y+1').contract).match(/20\d\d/) : null, ty = cm && cm.calYears && cm.calYears.ttf && cy ? cm.calYears.ttf[cy[0]] : null;
    const ttfPts = ty ? last30(ty.dates.map((d, i) => [d, ty.values[i]])) : null;
    const eua = cm && cm.series && cm.series.eua, euaPts = eua ? last30(eua.points) : null;
    const goPts = gc && cy ? last30(gc.split('\n').slice(1).map(l => l.split(',')).filter(r => r[4] === 'GO AIB Renewable' && r[5] === cy[0] && r[6]).map(r => [r[1], r[7] ? (+r[6] + +r[7]) / 2 : +r[6]]).sort((x, y) => x[0].localeCompare(y[0]))) : null;
    const fw = [ft('Cal+1 <s>' + fname('Y+1') + '</s>', fpts('Y+1'), '€', '#markets/forwards'), ft('Q+1 <s>' + fname('Q+1') + '</s>', fpts('Q+1'), '€', '#markets/forwards'), ft('M+1 <s>' + fname('M+1') + '</s>', fpts('M+1'), '€', '#markets/forwards'),
      ft('TTF <s>Cal' + (cy ? cy[0].slice(2) : '') + '</s>', ttfPts, '€', '#markets/fuels'), ft('EUA <s>' + (eua ? (window.PKI18n ? PKI18n.num : String)(String(eua.contract || '').replace(/^CO2 EUA /, '')) : '') + '</s>', euaPts, '€/t', '#markets/fuels'), ft('GO <s>' + (cy ? cy[0] : '') + '</s>', goPts, '€', '#markets/go')].join('');
    if (fw) out.push(blk(T('Courbe et commodités', 'Curve and commodities'), `<div class="pa-fts">${fw}</div>`, 'EEX · ICE · Commerg',
      T('Électricité France base (EEX), gaz TTF Cal et quotas EUA (relevés quotidiens PowerKlock), garanties d’origine (Commerg, chaque semaine). Courbe grise : 30 dernières séances (30 semaines pour les GO). Pourcentage : variation sur la séance précédente, en rouge si le prix monte, en vert s’il baisse. Prix en €/MWh, EUA en €/t.', 'France baseload power (EEX), TTF Cal gas and EUA allowances (PowerKlock daily closes), guarantees of origin (Commerg, weekly). Grey line: last 30 sessions (30 weeks for GO). Percentage: change on the previous session, red if the price rises, green if it falls. Prices in €/MWh, EUA in €/t.'),
      fm && fm.forwardCurveDate ? esc(shortDate(fm.forwardCurveDate)) : ''));
    // 4. the assets, month to date against the same days a year earlier: a bar for now, a tick for last year
    const rows = []; let ref = '';
    if (cap && cap.days && cap.days.length) {
      const ix = {}; cap.fields.forEach((k, i) => { ix[k] = i + 1; });
      const last = cap.days[cap.days.length - 1][0], ym = last.slice(0, 7), dd = last.slice(8), lym = (+ym.slice(0, 4) - 1) + ym.slice(4); ref = monthName(lym);
      const agg = m => { const r = cap.days.filter(d => d[0].slice(0, 7) === m && d[0].slice(8) <= dd); if (!r.length) return null; const s = k => r.reduce((a, d) => a + (d[ix[k]] || 0), 0);
        const base = s('pSum') / s('pN'); return { s: s('sE') ? s('sR') / s('sE') / base * 100 : null, w: s('wE') ? s('wR') / s('wE') / base * 100 : null, n: r.reduce((a, d) => a + (d[ix.pN] ? (d[ix.pN] - d[ix.pNPos]) / d[ix.pN] * 24 : 0), 0) }; };
      const a = agg(ym), b = agg(lym) || {};
      if (a) { if (a.s != null) rows.push([T('Capture solaire', 'Solar capture'), a.s, b.s, '%', 0, 120]); if (a.w != null) rows.push([T('Capture éolien', 'Wind capture'), a.w, b.w, '%', 0, 120]);
        rows.push([T('Heures ≤ 0 €', 'Hours ≤ 0 €'), a.n, b.n, 'h', a.n % 1 ? 1 : 0, Math.max(1, a.n, b.n || 0) * 1.25]); }
    }
    // a 2 h battery's day-ahead revenue, month to date against the same month a year earlier (monthly means: one quiet or wild
    // day does not swing it like a single day against a 30-day mean)
    const BM = (bd && bd.months) || [], bm = BM[BM.length - 1], bl = bm ? BM.find(x => x.m === (+bm.m.slice(0, 4) - 1) + bm.m.slice(4)) : null;
    if (bm && bm['2h']) rows.push([T('Batterie 2 h', 'Battery 2 h'), bm['2h'].pf, bl && bl['2h'] ? bl['2h'].pf : null, T('€/MW/j', '€/MW/d'), 0, Math.max(bm['2h'].pf, (bl && bl['2h'] ? bl['2h'].pf : 0)) * 1.2]);
    if (rows.length) out.push(blk(T('Vos actifs · mois en cours', 'Your assets · month to date'), `<div class="pa-card pa-bul">${rows.map(([l, v, r, u, dec, max]) => { const d = r != null ? dirOf(v - r, Math.abs(r) || 1) : 'flat';
        return `<div><span>${l}</span><div class="pa-bt"><i class="${cls(d)}" style="width:${Math.min(100, v / max * 100).toFixed(1)}%"></i>${r != null ? `<u style="left:${Math.min(100, r / max * 100).toFixed(1)}%"></u>` : ''}</div><b>${nf(v, dec)}<em>${u}</em></b><small>${r != null ? nf(r, dec) : '–'}</small></div>`; }).join('')}
      <div class="pa-bl"><span><i class="pa-bl-b"></i>${T('mois en cours', 'month to date')}</span><span><i class="pa-bl-t"></i>${esc(ref || T('N-1', 'a year ago'))}</span></div></div>`,
      'RTE éCO2mix × ENTSO-E · PowerKlock',
      T('Taux de capture : prix moyen pondéré par la production ÷ prix base, sur les jours écoulés du mois, comparé aux mêmes jours un an plus tôt (trait blanc). En décembre, la capture solaire dépasse souvent 100 % (déc. 2023 : 104 %, déc. 2024 : 106 %) : chaque jour le solaire capte un peu moins que la base, mais il produit plus les jours où les prix sont hauts (ciel dégagé et froid), ce qui relève la moyenne du mois. Heures ≤ 0 € : heures de prix nul ou négatif. Batterie 2 h : revenu de l’arbitrage day-ahead optimal, 2 cycles par jour au plus, moyenne par jour du mois comparée au même mois un an plus tôt.', 'Capture rate: production-weighted average price ÷ baseload price, over the days of the month so far, against the same days a year earlier (white tick). In December solar capture often tops 100 % (Dec 2023: 104 %, Dec 2024: 106 %): each day solar captures a little less than baseload, but it produces more on the days when prices are high (clear, cold skies), which lifts the month\'s average. Hours ≤ 0 €: hours at a zero or negative price. Battery 2 h: revenue of the optimal day-ahead arbitrage, at most 2 cycles a day, mean per day of the month against the same month a year earlier.')));
    // 5. the next days: today's average, then PowerKlock's forecast, as columns; a blue dot when negative hours are expected
    const ND = neg && neg.days ? Object.keys(neg.days).filter(d => d > (D ? D[0] : paris())).sort().slice(0, 6) : [];
    if (D && ND.length) { const cols = [[D[0], D[1].avg, 0, true], ...ND.map(d => [d, avgOf(neg.days[d].price), neg.days[d].expected_hours || 0, false])], mxc = Math.max(...cols.map(x => x[1] || 0)) || 1;
      out.push(blk(T('Les prochains jours', 'The next days'), `<div class="pa-card pa-cols">${cols.map(([d, v, eh, real]) => `<div><b>${nf(v, 0)}</b><i class="${real ? 'real' : ''}" style="height:${(12 + 78 * (v || 0) / mxc).toFixed(0)}%"></i>${eh >= 0.5 ? '<u></u>' : ''}<small>${esc(dayName(d))}</small></div>`).join('')}</div>`,
        T('PowerKlock · €/MWh', 'PowerKlock · €/MWh'), T('Première colonne : spot publié. Suivantes : prévision PowerKlock du spot France, moyenne du jour (fourchette dans la vue Expert). Point bleu : au moins une demi-heure de prix négatif attendue.', 'First column: published spot. Next: PowerKlock forecast of the France spot, daily average (range in the Expert view). Blue dot: at least half an hour of negative prices expected.'))); }
    // 6. the next 30 days on one strip, a lane per kind; a tap on a dot names it (data/rte_pp.json, data/auction_calendar.json,
    //    newsletter consultations, data/events.json)
    const t0 = Date.parse(paris() + 'T12:00:00Z'), day = d => Math.round((Date.parse(d + 'T12:00:00Z') - t0) / 864e5), H30 = 30;
    const LN = [['pp', T('PP', 'PP'), '#E7B25C'], ['eua', 'EUA', '#B48CF0'], ['go', 'GO', '#4FC3D9'], ['cons', T('Consult.', 'Consult.'), '#F28FB1'], ['reg', T('Régl.', 'Reg.'), '#C4A57B']], ev2 = [];
    if (pp && pp.days) Object.keys(pp.days).filter(d => pp.days[d].pp || pp.days[d].pp1 || pp.days[d].pp2).forEach(d => ev2.push(['pp', d, T('Jour de pointe PP', 'Peak day PP') + (pp.days[d].pp2 ? ' 2' : pp.days[d].pp1 ? ' 1' : '') + ' · RTE']));
    ((ac && ac.auctions) || []).forEach(x => ev2.push([x.type === 'go_fr' ? 'go' : 'eua', x.date, (en() ? x.label_en : x.label_fr) + ' · EEX']));
    ((E && E.cons) || []).filter(c => c.deadline).forEach(c => ev2.push(['cons', c.deadline, T('Fin de consultation · ', 'Consultation closes · ') + c.title]));
    ((ev && ev.items) || []).forEach(x => ev2.push(['reg', x.date, (x.short || x.title)[en() ? 1 : 0] + ' · ' + ((x.source || [])[0] || '')]));
    const win = ev2.filter(x => day(x[1]) >= 0 && day(x[1]) < H30).sort((a, b) => a[1].localeCompare(b[1]));
    const nx = win.find(x => x[0] !== 'eua') || win[0], later = ev2.filter(x => day(x[1]) >= H30 && x[0] !== 'eua').sort((a, b) => a[1].localeCompare(b[1]))[0];
    if (win.length || later) out.push(blk(T('Agenda · 30 jours', 'Calendar · 30 days'), `<div class="pa-card pa-tl">${LN.map(([k, l, col]) => `<div class="pa-ln"><span>${l}</span><div>${win.filter(x => x[0] === k).map(x => `<button type="button" data-tip="${esc(shortDate(x[1]) + ' · ' + x[2])}" style="left:${(day(x[1]) / (H30 - 1) * 100).toFixed(1)}%;background:${col}" aria-label="${esc(x[2])}"></button>`).join('')}</div></div>`).join('')}
      <div class="pa-ln pa-lax"><span></span><div>${[0, 7, 14, 21, 28].map(k => `<em style="left:${(k / (H30 - 1) * 100).toFixed(1)}%">${esc(shortDate(new Date(t0 + k * 864e5).toISOString().slice(0, 10)))}</em>`).join('')}</div></div>
      <p class="pa-tip" data-tipout>${nx ? `<b>${esc(shortDate(nx[1]))}</b> ${esc(nx[2])}` : ''}${later ? `<br><span>${T('ensuite', 'then')} : ${esc(shortDate(later[1]))} ${esc(later[2])}</span>` : ''}</p></div>`,
      'RTE · EEX · ' + T('ministère', 'ministry') + ' · PowerKlock',
      T('Une ligne par type : jours de pointe PP (RTE), enchères de quotas EUA et ETS2 et enchères de garanties d’origine de l’État (EEX), fins de consultation publique (ministère), échéances réglementaires (PowerKlock › Événements, dates vérifiées à la source). Touchez un point pour le nommer.', 'One line per kind: PP peak days (RTE), EUA and ETS2 allowance auctions and the State\'s guarantee-of-origin auctions (EEX), public consultations closing (ministry), regulatory deadlines (PowerKlock › Events, dates checked at the source). Tap a dot to name it.')));
    out.push(full('#today?v=2', T('Vue Expert complète', 'Full Expert view')));
    return out.join('');
  }

  // ── Grid, v2: what holds the French prices, in pictures (the owner, 6 Dec. 2026: « vision réseau un peu faible ») ──
  // the mix's CO₂ intensity, renewable and low-carbon shares: the factors and colours of the site's Generation mix page
  // (js/genmix.js › GM_FUEL_META), so both give the same figure (Methodology)
  const META = () => window.GM_FUEL_META || { nuclear: { co2: 12, color: '#9B6BC4' }, wind: { co2: 11, color: '#14D3A9' }, solar: { co2: 45, color: '#FBBF24' }, hydro: { co2: 24, color: '#5CB2F5' }, biomass: { co2: 230, color: '#4E8A2C' }, fossil: { co2: 650, color: '#ED6965' }, other: { co2: 400, color: '#8D99AE' } };
  const FUEL = [['nuclear', T('Nucléaire', 'Nuclear')], ['hydro', T('Hydraulique', 'Hydro')], ['wind', T('Éolien', 'Wind')], ['solar', T('Solaire', 'Solar')], ['fossil', T('Fossile', 'Fossil')], ['biomass', T('Biomasse', 'Biomass')], ['other', T('Autres', 'Other')]]
    .map(([k, l]) => [k, l, (META()[k] || {}).color || '#8D99AE']);
  const ZN = { FR: ['🇫🇷', 'France', 'France'], DE_LU: ['🇩🇪', 'Allemagne', 'Germany'], ES: ['🇪🇸', 'Espagne', 'Spain'], BE: ['🇧🇪', 'Belgique', 'Belgium'], GB: ['🇬🇧', 'Grande-Bretagne', 'Great Britain'], IT_NORD: ['🇮🇹', 'Italie Nord', 'Italy North'], CH: ['🇨🇭', 'Suisse', 'Switzerland'] };
  function co2(m) { const M = META(); let e = 0, t = 0;
    FUEL.forEach(([k]) => { const x = m[k] || 0; if (x > 0) { e += x * ((M[k] || {}).co2 || 0); t += x; } });
    if (!t) return null; const ren = (m.wind || 0) + (m.solar || 0) + (m.hydro || 0) + (m.biomass || 0);
    return { g: e / t, ren: ren / t, low: (ren + (m.nuclear || 0)) / t }; }
  // prices in steps (CLAUDE.md): one flat price over each quarter-hour, never joined point to point
  function steps(series, colors, h = 130) {
    const all = series.flat().filter(x => x != null); if (!all.length) return '';
    let mx = Math.max(...all), mn = Math.min(...all); const pad = (mx - mn) * 0.06 || 1; mx += pad; mn = mn < 0 ? mn - pad : mn - pad;   // the axis fits the prices (a zero line when they go negative)
    const n = Math.max(...series.map(s => s.length)), w = 300 / n, y = v => (h - 2 - (v - mn) / ((mx - mn) || 1) * (h - 6)).toFixed(1);
    const zero = mn < 0 ? `<line x1="0" x2="300" y1="${y(0)}" y2="${y(0)}" stroke="var(--border2)" stroke-dasharray="3 3"/>` : '';
    return `<svg class="pa-line" viewBox="0 0 300 ${h}" preserveAspectRatio="none">${zero}${series.map((s, k) => { let d = '', open = false;
      s.forEach((v, i) => { if (v == null) { open = false; return; } const x0 = (i * w).toFixed(2), x1 = ((i + 1) * w).toFixed(2); d += open ? `V${y(v)}H${x1}` : `M${x0},${y(v)}H${x1}`; open = true; });
      return `<path d="${d}" fill="none" stroke="${colors[k]}" stroke-width="${k ? 1.6 : 2}" vector-effect="non-scaling-stroke"${k === 2 ? ' stroke-opacity=".85"' : ''}/>`; }).join('')}</svg>`;
  }
  const unitName = u => String(u || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  // ── Grid, v3 (10 Dec. 2026): what a trader checks on the grid in ten seconds: the margin today and tomorrow, the PP /
  // Tempo signal, nuclear and the forced outages since yesterday, the cross-border position, the two imbalance prices,
  // wind and solar against their forecast, the mix, the load. A chart per block, figures with their comparison, the
  // method behind « i ». Physical quantities take a good / bad tone (owner, D2): more margin, more nuclear, more
  // renewables or more export = green, the reverse = red; prices keep rise = red, fall = green. ──
  const tone = (c, base, upGood = true) => { const d = dirOf(c, base); return d === 'flat' ? 'fl' : (d === 'up') === upGood ? 'dn' : 'up'; };
  const dlt = (c, base, u, upGood, dec = 1) => c == null || isNaN(c) ? '' : `<i class="${tone(c, base, upGood)}">${arr(dirOf(c, base))} ${sgn(c, dec)}${u}</i>`;
  const pMid = d => { const t = Date.parse(d + 'T00:00:00Z'); return t - (+new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(t)) * 36e5; };   // midnight in Paris, as a time
  const dayAdd = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
  const FCOL = f => (META()[f === 'gas' || f === 'coal' || f === 'oil' ? 'fossil' : f === 'pumped storage' ? 'hydro' : f] || {}).color || '#8D99AE';
  // a small chart of physical quantities: straight lines between the points (CLAUDE.md), an optional zero line and fills
  function plot(S, h = 70, o = {}) {
    const all = S.flatMap(s => s.v).filter(x => x != null); if (!all.length) return '';
    let mx = o.max != null ? o.max : Math.max(...all), mn = o.min != null ? o.min : Math.min(...all); if (o.zero) { mx = Math.max(mx, 0); mn = Math.min(mn, 0); }
    const pad = (mx - mn) * 0.07 || 1; mx += pad; mn -= pad;
    const n = o.n || Math.max(...S.map(s => s.v.length)), X = i => (i * 300 / ((n - 1) || 1)).toFixed(1), Y = v => (h - (v - mn) / (mx - mn) * h).toFixed(1);
    const segs = v => { const out = []; let c = []; v.forEach((x, i) => { if (x != null) c.push([i, x]); else if (c.length) { out.push(c); c = []; } }); if (c.length) out.push(c); return out; };
    return `<svg class="pa-line pa-plot" style="height:${h}px" viewBox="0 0 300 ${h}" preserveAspectRatio="none">${S.map(s => segs(s.v).map(sg => { const p = sg.map(([i, x]) => X(i) + ',' + Y(x)).join(' L');
      return (s.fill ? `<path d="M${X(sg[0][0])},${Y(0)} L${p} L${X(sg[sg.length - 1][0])},${Y(0)}Z" fill="${s.fill}"/>` : '') + (s.col ? `<path d="M${p}" fill="none" stroke="${s.col}" stroke-width="${s.w || 1.8}" vector-effect="non-scaling-stroke"${s.dash ? ' stroke-dasharray="4 3" stroke-opacity=".8"' : ''}/>` : ''); }).join('')).join('')}${o.zero ? `<line x1="0" x2="300" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--text3)" stroke-width="1" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
  }
  const ax3 = () => `<div class="pa-axis"><span>0 h</span><span>12 h</span><span>24 h</span></div>`;
  async function grid() {
    if (!approved()) return `<h2 class="pa-h">${T('Réseau', 'Grid')}</h2>` + signIn(T('Ce qui tient les prix : marge du jour et de demain, signal PP, nucléaire et arrêts fortuits, échanges aux frontières, prix d’écart, éolien et solaire face à leur prévision.', 'What holds the prices: today’s and tomorrow’s margin, PP signal, nuclear and forced outages, cross-border position, imbalance prices, wind and solar against their forecast.'));
    const D0 = paris(), D1 = paris(1), Dm = paris(-1), mo = D0.slice(0, 7), pm = (() => { const d = new Date(mo + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
    const [g, ld, fc, xb, pr, cm, ou, im, imP, wx, td, pp, ppr, fl, flP] = await Promise.all([lite('genmix.json'), lite('load.json'), lite('forecast.json'), lite('crossborder.json'), lite('prices.json'), lite('commodities.json'), lite('history/fr_outages.json'),
      lite('history/fr_imbalance_price/' + mo + '.json'), lite('history/fr_imbalance_price/' + pm + '.json'), lite('weather_outlook.json'), get('history/daily/' + D0 + '.json'), lite('rte_pp.json'), lite('rte_pp_raw.json'),
      lite('history/flows/' + mo + '.json'), Dm.slice(0, 7) !== mo ? lite('history/flows/' + pm + '.json') : null]);
    const m = (g && g.countries && g.countries.FR) || {}, tot = m.total || FUEL.reduce((a, [k]) => a + (m[k] || 0), 0), c = co2(m);
    const upd = g && g.updated ? new Date(g.updated).toLocaleTimeString(en() ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '';
    const out = [`<h2 class="pa-h">${T('Réseau', 'Grid')} <span class="pa-hf">🇫🇷</span></h2><div class="pa-date">${T('ce qui tient les prix', 'what holds the prices')}${upd ? ' · ' + upd : ''}</div>`];
    const now = Date.now(), GW = v => v == null ? null : v / 1000;
    // the outage messages: the latest revision of each (ENTSO-E REMIT)
    const best = {}; ((ou && ou.events) || []).forEach(e => { if (!best[e.id] || e.rev > best[e.id].rev) best[e.id] = e; });
    const EV = Object.values(best).filter(e => e.unavail > 0).map(e => Object.assign({ t0: Date.parse(e.start), t1: Date.parse(e.end) }, e));
    const nucU = d => { const a = pMid(d), b = pMid(dayAdd(d, 1)); return EV.reduce((s, e) => e.fuel === 'nuclear' ? s + e.unavail * Math.max(0, Math.min(b, e.t1) - Math.max(a, e.t0)) / (b - a) : s, 0); };   // mean nuclear MW declared unavailable over a day
    const NA = cm && cm.series && cm.series.fr_nuc_avail, NF = cm && cm.series && cm.series.fr_nuc_avail_fc, NP = (NA && NA.points) || [], nmap = {}; NP.forEach(p => { nmap[p[0]] = p[1]; });
    const nlast = NP.length ? NP[NP.length - 1] : null;
    // nuclear available on a day: the published series; after its last day, that day's figure corrected by the change in declared outages
    const nucOf = d => nmap[d] != null ? nmap[d] : nlast && EV.length ? nlast[1] + nucU(nlast[0]) - nucU(d) : nlast ? nlast[1] : null;

    // 1. the margin, today and tomorrow: nuclear available + forecast wind and solar − forecast load, by quarter-hour
    const fz = fc && fc.zones && fc.zones.FR, FD = (fz && fz.days) || {};
    const marg = d => { const f = FD[d], nu = nucOf(d); if (!f || !f.load || nu == null) return null;
      const v = f.load.map((l, i) => l == null || (f.wind || [])[i] == null || (f.solar || [])[i] == null ? null : (nu + f.wind[i] + f.solar[i] - l) / 1000), ok = v.filter(x => x != null); if (!ok.length) return null;
      const mn = Math.min(...ok), i = v.indexOf(mn), res = avgOf(f.wind.map((w, k) => w == null || f.solar[k] == null ? null : w + f.solar[k]));
      return { v, mn, h: Math.floor(i / (v.length / 24)), nu: nu / 1000, res: res / 1000, pk: Math.max(...f.load.filter(x => x != null)) / 1000 }; };
    const M0 = marg(D0), M1 = marg(D1), Mm = marg(Dm);
    if (M0 || M1) { const all = [M0, M1].filter(Boolean).flatMap(x => x.v).filter(x => x != null), mx = Math.max(...all, 0), mn = Math.min(...all, 0);
      const cell = (M, lbl, ref, vs) => M ? `<div><div class="pa-mv"><small>${lbl}</small><b>${sgn(M.mn, 1)}</b><span>GW · ${M.h} h</span></div>${ref ? `<div class="pa-md">${dlt(M.mn - ref.mn, Math.max(1, Math.abs(ref.mn)), ' GW', true)} <span>vs ${vs}</span></div>` : '<div class="pa-md">&nbsp;</div>'}
        ${plot([{ v: M.v.map(x => x == null ? null : Math.max(x, 0)), fill: 'rgba(20,211,169,.45)' }, { v: M.v.map(x => x == null ? null : Math.min(x, 0)), fill: 'rgba(237,105,101,.5)' }, { v: M.v, col: 'var(--text)', w: 1.4 }], 74, { zero: true, max: mx, min: mn })}${ax3()}</div>`
        : `<div><div class="pa-mv"><small>${lbl}</small><b>–</b></div><div class="pa-md"><span>${T('prévisions vers 18 h', 'forecasts about 18:00')}</span></div></div>`;
      const A = M1 || M0, B = M1 ? M0 : Mm, vsl = M1 ? T('aujourd’hui', 'today') : T('hier', 'yesterday');
      const tile = (l, v, r, upGood) => `<div><small>${l}</small><b>${nf(v, 1)}<s> GW</s></b>${r != null ? `<em>${dlt(v - r, r, ' GW', upGood)}</em>` : ''}</div>`;
      out.push(blk(T('Marge · nucléaire + éolien + solaire − conso', 'Margin · nuclear + wind + solar − load'), `<div class="pa-card"><div class="pa-two">${cell(M0, T('Aujourd’hui · creux', 'Today · low'), Mm, T('hier', 'yday'))}${cell(M1, T('Demain · creux', 'Tomorrow · low'), M0, T('auj.', 'today'))}</div>
        <div class="pa-lg pa-lgw"><span><i style="background:#14D3A9"></i>${T('excédent', 'surplus')}</span><span><i style="background:#ED6965"></i>${T('à couvrir (hydro, thermique, import)', 'to cover (hydro, thermal, imports)')}</span></div>
        <div class="pa-hkt">${M1 ? T('Demain', 'Tomorrow') : T('Aujourd’hui', 'Today')}${B ? ' vs ' + vsl : ''}</div>
        <div class="pa-hk pa-hk3">${tile(T('Nucléaire', 'Nuclear'), A.nu, B && B.nu, true)}${tile(T('Éolien + PV moy.', 'Wind + PV avg'), A.res, B && B.res, true)}${tile(T('Conso · pic', 'Load · peak'), A.pk, B && B.pk, false)}</div></div>`,
        'ENTSO-E · RTE · PowerKlock',
        T('Marge par quart d’heure, en GW : nucléaire disponible du jour + prévisions d’éolien et de solaire du gestionnaire de réseau − prévision de consommation. Au-dessus de zéro (vert) le nucléaire et les renouvelables couvrent seuls la consommation ; en dessous (rouge), l’hydraulique, le thermique et les imports doivent couvrir l’écart : plus le creux est profond, plus le système est tendu et le prix sensible. Chiffre : le creux du jour et son heure, comparé à la veille. Tuiles : nucléaire disponible, moyenne de l’éolien et du solaire prévus et pic de consommation prévu, pour demain dès que les prévisions sont publiées (vers 18 h), comparés à aujourd’hui. Nucléaire de demain : celui d’aujourd’hui corrigé de la variation des indisponibilités déclarées (REMIT). Vert : plus de marge ; rouge : moins.', 'Margin by quarter-hour, in GW: the day’s available nuclear + the system operator’s wind and solar forecasts − the load forecast. Above zero (green) nuclear and renewables cover the load alone; below (red), hydro, thermal plants and imports must cover the gap: the deeper the low, the tighter the system and the more sensitive the price. Figure: the day’s low and its hour, against the day before. Tiles: available nuclear, mean forecast wind and solar and forecast peak load, for tomorrow once the forecasts are out (about 18:00), against today. Tomorrow’s nuclear: today’s corrected by the change in declared unavailability (REMIT). Green: more margin; red: less.')));
    }

    // 2. the PP signal (= red Tempo day since 1 Nov. 2026): the last three weeks and tomorrow, a square per day
    if (pp && pp.days) { const TV = (ppr && ppr.answer && ppr.answer.values) || {}, known = pp.known || D0, st = d => (pp.days[d] && (pp.days[d].pp || pp.days[d].pp1 || pp.days[d].pp2)) ? 'r' : d > known ? 'q' : TV[d] === 'WHITE' ? 'w' : TV[d] === 'BLUE' ? 'b' : 'n';
      const ds = [...Array(23)].map((_, i) => dayAdd(D1, i - 22)), season = Object.keys(pp.days).filter(d => d >= (D0.slice(5) >= '09' ? D0.slice(0, 4) : +D0.slice(0, 4) - 1) + '-11-01' && st(d) === 'r').length;
      const lab = { r: T('jour PP', 'PP day'), q: T('à 10 h 30', 'at 10:30'), w: T('pas de PP', 'no PP'), b: T('pas de PP', 'no PP'), n: T('pas de PP', 'no PP') };
      out.push(blk(T('Signal PP · Tempo', 'PP signal · Tempo'), `<div class="pa-card pa-pp"><div class="pa-pps">${ds.map(d => `<i class="${st(d)}${d === D0 ? ' t' : ''}" title="${esc(shortDate(d))}"></i>`).join('')}</div>
        <div class="pa-axis"><span>${esc(shortDate(ds[0]))}</span><span>${T('auj.', 'today')} · <b class="${st(D0) === 'r' ? 'up' : ''}">${lab[st(D0)]}</b></span><span>${T('demain', 'tomorrow')} · <b class="${st(D1) === 'r' ? 'up' : ''}">${lab[st(D1)]}</b></span></div>
        <div class="pa-lg pa-lgw"><span><i class="pa-sq" style="background:#ED6965"></i>${T('PP · rouge', 'PP · red')}</span>${Object.keys(TV).length ? `<span><i class="pa-sq" style="background:#E8ECF2"></i>${T('blanc', 'white')}</span><span><i class="pa-sq" style="background:#4E8FE0"></i>${T('bleu', 'blue')}</span>` : ''}<span>${season} ${T('jours PP cet hiver', 'PP days this winter')}</span></div></div>`,
        'RTE',
        T('Jours de pointe PP du mécanisme de capacité, signalés par RTE la veille vers 10 h 30 ; depuis le 1ᵉʳ novembre 2026, tout jour PP est aussi un jour Tempo rouge. Un carré par jour sur trois semaines, jusqu’à demain (cadre : aujourd’hui ; carré vide : couleur pas encore publiée). Les couleurs blanc et bleu sont celles du calendrier Tempo de RTE.', 'PP peak days of the capacity mechanism, signalled by RTE the day before about 10:30; since 1 November 2026 every PP day is also a red Tempo day. One square per day over three weeks, up to tomorrow (frame: today; empty square: colour not published yet). White and blue are the colours of RTE’s Tempo calendar.'))); }

    // 3. nuclear: 14 days available (line) and the operator's forecast (dashed); then the forced outages begun since
    //    yesterday, all fuels, as bars sized by MW
    if (NP.length > 14) {
      const P = NP.slice(-14), l = P[P.length - 1], w0 = P[P.length - 8], fmap = {}; ((NF && NF.points) || []).forEach(p => { fmap[p[0]] = p[1]; });
      const ch = (l[1] - w0[1]) / 1000, off = EV.filter(e => e.fuel === 'nuclear' && e.t0 <= now && now < e.t1), offGW = off.reduce((a, e) => a + e.unavail, 0) / 1000;
      const nx = off.filter(e => e.t1 > now).sort((a, b) => a.t1 - b.t1)[0];
      out.push(blk(T('Nucléaire disponible', 'Nuclear available'), `<div class="pa-card"><div class="pa-hv pa-hv2"><b>${nf(l[1] / 1000, 1)}</b><span>GW</span>${dlt(ch, w0[1] / 1000, ' GW', true)}<span>vs ${T('J-7', 'D-7')}</span></div>
        ${plot([{ v: P.map(p => p[1] / 1000), col: '#9B6BC4', w: 2.2 }, { v: P.map(p => fmap[p[0]] != null ? fmap[p[0]] / 1000 : null), col: '#8D99AE', dash: true }], 64)}<div class="pa-axis"><span>${esc(shortDate(P[0][0]))}</span>${nx ? `<span>${T('prochain retour', 'next back')} : ${esc(unitName(nx.unit))} · ${esc(shortDate(nx.end.slice(0, 10)))}</span>` : ''}<span>${esc(shortDate(l[0]))}</span></div>
        <div class="pa-lg pa-lgw"><span><i style="background:#9B6BC4"></i>${T('disponible', 'available')}</span><span><i class="pa-dash"></i>${T('prévision exploitant', 'operator forecast')}</span>${off.length ? `<span class="pa-lr"><b>${off.length}</b> ${T('à l’arrêt', 'offline')} · <b>${nf(offGW, 1)} GW</b></span>` : ''}</div></div>`,
        'ENTSO-E REMIT · PowerKlock',
        T('Disponibilité du parc nucléaire chaque jour sur 14 jours (estimée les derniers jours à partir des indisponibilités déclarées) et prévision de l’exploitant en pointillé, comparée à il y a 7 jours (vert : plus de nucléaire). À droite de la légende : tranches à l’arrêt en ce moment et puissance indisponible ; sous le graphique, la prochaine tranche attendue.', 'Nuclear fleet availability each day over 14 days (estimated over the last days from the declared unavailabilities), operator forecast dashed, against 7 days ago (green: more nuclear). Right of the legend: units offline now and the power unavailable; under the chart, the next unit due back.')));
    }
    if (EV.length) { const y0 = pMid(Dm), F = EV.filter(e => e.type === 'forced'), nw = F.filter(e => e.t0 >= y0 && e.t0 <= now).sort((a, b) => b.unavail - a.unavail), on = t => F.reduce((a, e) => e.t0 <= t && t < e.t1 ? a + e.unavail : a, 0) / 1000;
      const f0 = on(now), f1 = on(now - 864e5), mxu = nw.length ? nw[0].unavail : 1, hm = t => new Date(t).toLocaleTimeString(en() ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
      out.push(blk(T('Arrêts fortuits depuis hier', 'Forced outages since yesterday'), `<div class="pa-card"><div class="pa-hv pa-hv2"><b>${nf(f0, 1)}</b><span>GW ${T('en cours', 'now')}</span>${dlt(f0 - f1, Math.max(0.2, f1), ' GW', false)}<span>vs ${T('hier', 'yday')}</span></div>
        ${nw.length ? `<div class="pa-hbs pa-hbs2">${nw.slice(0, 5).map(e => `<div><span><i style="background:${FCOL(e.fuel)}"></i>${esc(unitName(e.unit))}</span><div><i style="width:${Math.max(4, e.unavail / mxu * 100).toFixed(0)}%;background:${e.t1 <= now ? '#8D99AE' : '#E7B25C'}"></i></div><b>${nf(e.unavail, 0)}</b><small>${e.t1 <= now ? T('revenu', 'back') : esc(paris() === new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(e.t1) ? hm(e.t1) : shortDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(e.t1)))}</small></div>`).join('')}</div>
          <div class="pa-lg pa-lgw"><span>MW</span><span><i style="background:#E7B25C"></i>${T('en cours', 'ongoing')}</span><span><i style="background:#8D99AE"></i>${T('revenu', 'back')}</span><span class="pa-lr"><b>${nw.length}</b> ${T('depuis hier', 'since yday')}</span></div>` : `<p class="pa-note">${T('Aucun arrêt fortuit déclaré depuis hier.', 'No forced outage declared since yesterday.')}</p>`}</div>`,
        'ENTSO-E REMIT',
        T('Indisponibilités fortuites des centrales françaises (toutes filières, messages REMIT, dernière révision de chacun). Chiffre : puissance en arrêt fortuit en ce moment, comparée à la même heure hier (rouge : plus d’arrêts). Barres : arrêts commencés depuis hier 0 h, longueur selon les MW indisponibles, point de la couleur de la filière, avec l’heure ou la date de retour déclarée ; les cinq plus gros sont listés, leur nombre total est à droite de la légende.', 'Forced unavailability of French plants (all fuels, REMIT messages, latest revision of each). Figure: capacity in forced outage now, against the same hour yesterday (red: more outages). Bars: outages begun since yesterday 00:00, length by the MW unavailable, dot in the fuel’s colour, with the declared return time or date; the five largest are listed, their total number is right of the legend.')));
    }

    // 4. the cross-border position: France in the middle, an arrow per border sized by GW and coloured by the neighbour's
    //    price against France; then the net position hour by hour against yesterday. Hourly physical flows
    //    (data/history/flows/<month>.json, + = import); data/crossborder.json when that file is missing
    const FL = Object.assign({}, (flP && flP.days) || {}, (fl && fl.days) || {}), fr = d => FL[d] && FL[d].FR, HN = { DE: 'DE_LU', IT: 'IT_NORD' };
    const netH = d => { const b = fr(d); if (!b) return null; const ks = Object.keys(b), n = Math.max(...ks.map(k => b[k].length)); return [...Array(n)].map((_, i) => ks.every(k => b[k][i] != null) ? -ks.reduce((a, k) => a + b[k][i], 0) / 1000 : null); };   // GW, + = export
    let nT = netH(D0), nY = netH(Dm), xd = D0;
    // the last hour published is often partial: the hour before it is the latest complete one
    const lastOf = v => { if (!v) return -1; const k = v.reduce((a, x, i) => x != null ? i : a, -1); return k >= 0 && k < v.length - 1 ? k - 1 : k; }; let hi = lastOf(nT); if (nT) nT = nT.map((x, i) => i > hi ? null : x);
    if (hi < 0 && nY) { xd = Dm; hi = lastOf(nY); }
    let X = hi >= 0 ? Object.keys(fr(xd)).map(k => ({ partner: HN[k] || k, net: fr(xd)[k][hi] })).filter(x => x.net != null) : ((xb && xb.countries && xb.countries.FR) || []);
    const net = X.reduce((a, x) => a + (x.net || 0), 0);
    const PZ = {}; ((pr && pr.zones) || []).forEach(z => { PZ[z.code] = z.today; });
    if (X.length) {
      const POS = { GB: [62, 44], BE: [168, 24], DE_LU: [270, 56], CH: [276, 124], IT_NORD: [238, 186], ES: [62, 176] }, F = [160, 108], mxg = Math.max(...X.map(x => Math.abs(x.net))) || 1;
      const ar = X.map(x => { const code = String(x.partner).split(' · ')[0], p = POS[code]; if (!p) return '';
        const gp = PZ[code] != null && PZ.FR != null ? PZ[code] - PZ.FR : null, col = COL[gp == null ? 'flat' : dirOf(gp, PZ.FR)], wdt = (1.5 + 9 * Math.abs(x.net) / mxg).toFixed(1);
        const dx = p[0] - F[0], dy = p[1] - F[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, a0 = [F[0] + ux * 32, F[1] + uy * 32], a1 = [p[0] - ux * 22, p[1] - uy * 22], [s, e] = x.net < 0 ? [a0, a1] : [a1, a0];
        const ang = Math.atan2(e[1] - s[1], e[0] - s[0]), hs = 7 + +wdt * 0.6;
        const head = `M${e[0].toFixed(1)},${e[1].toFixed(1)} L${(e[0] - hs * Math.cos(ang - 0.5)).toFixed(1)},${(e[1] - hs * Math.sin(ang - 0.5)).toFixed(1)} L${(e[0] - hs * Math.cos(ang + 0.5)).toFixed(1)},${(e[1] - hs * Math.sin(ang + 0.5)).toFixed(1)}Z`;
        const sx = (e[0] - Math.cos(ang) * hs * 0.8).toFixed(1), sy = (e[1] - Math.sin(ang) * hs * 0.8).toFixed(1);
        return `${Math.abs(x.net) >= 1 ? `<line x1="${s[0].toFixed(1)}" y1="${s[1].toFixed(1)}" x2="${sx}" y2="${sy}" stroke="${col}" stroke-width="${wdt}" stroke-linecap="round" opacity=".9"/><path d="${head}" fill="${col}"/>` : ''}
          <circle cx="${p[0]}" cy="${p[1]}" r="20" fill="var(--bg3)" stroke="var(--border2)"/><text x="${p[0]}" y="${p[1] - 3}" text-anchor="middle" class="pa-xn">${code.slice(0, 2)}</text><text x="${p[0]}" y="${p[1] + 10}" text-anchor="middle" class="pa-xv">${nf(Math.abs(x.net) / 1000, 1)}</text>
          ${gp != null ? `<text x="${p[0]}" y="${p[1] + (p[1] < F[1] ? -26 : 33)}" text-anchor="middle" class="pa-xg" fill="${col}">${sgn(gp, 0)} €</text>` : ''}`; }).join('');
      const ex = -net / 1000, ref = hi >= 0 && xd === D0 && nY ? nY[hi] : null;   // GW exported (negative: imported), and the same hour yesterday
      const lineX = nT && nY && xd === D0 ? `${plot([{ v: nY, col: '#8D99AE', dash: true }, { v: nT, col: 'var(--accent)', w: 2.2 }], 56, { zero: true, n: 24 })}<div class="pa-axis"><span>0 h</span><span>${T('solde par heure · export ↑ import ↓', 'net by hour · export ↑ import ↓')}</span><span>24 h</span></div>` : '';
      out.push(blk(T('Position aux frontières', 'Cross-border position'), `<div class="pa-card pa-xmap"><div class="pa-hv pa-hv2"><b>${nf(Math.abs(ex), 1)}</b><span>GW ${ex >= 0 ? T('export net', 'net export') : T('import net', 'net import')}${hi >= 0 ? ' · ' + hi + ' h' : ''}</span>${ref != null ? `${dlt(ex - ref, Math.max(0.5, Math.abs(ref)), ' GW', true)}<span>vs ${T('hier', 'yday')}</span>` : ''}</div>
        <svg viewBox="0 0 320 236"><g transform="translate(0,12)">${ar}<circle cx="${F[0]}" cy="${F[1]}" r="30" fill="rgba(20,211,169,.1)" stroke="var(--accent)"/><text x="${F[0]}" y="${F[1] - 4}" text-anchor="middle" class="pa-xn">FR</text><text x="${F[0]}" y="${F[1] + 12}" text-anchor="middle" class="pa-xv">${net < 0 ? '→' : '←'} ${nf(Math.abs(net) / 1000, 1)}</text></g></svg>
        ${lineX}<div class="pa-lg pa-lgw"><span><i style="background:#ED6965"></i>${T('voisin plus cher', 'neighbour dearer')}</span><span><i style="background:#14D3A9"></i>${T('moins cher', 'cheaper')}</span>${lineX ? `<span><i style="background:var(--accent)"></i>${T('auj.', 'today')}</span><span><i class="pa-dash"></i>${T('hier', 'yday')}</span>` : '<span>GW</span>'}</div></div>`,
        (hi >= 0 ? 'Energy-Charts · ENTSO-E' : 'ENTSO-E') + (xd !== D0 ? ' · ' + esc(dayName(xd)) : ''),
        T('Flux physiques de la dernière heure complète, en GW (épaisseur de la flèche ; au centre, le solde de la France, → export, ← import), et écart de prix spot du jour entre le voisin et la France, en €/MWh (rouge : le voisin est plus cher, vert : moins cher). L’électricité va en général vers le pays le plus cher. Courbe : solde de la France heure par heure, aujourd’hui et hier en pointillé ; le chiffre est comparé à la même heure hier (vert : plus d’export).', 'Physical flows of the latest complete hour, in GW (arrow width; in the middle, France’s balance, → export, ← import), and the day’s spot price gap between the neighbour and France, in €/MWh (red: the neighbour is dearer, green: cheaper). Power usually flows towards the dearer country. Line: France’s balance hour by hour, today and yesterday dashed; the figure is compared with the same hour yesterday (green: more export).')));
    }

    // 5. the two imbalance prices of the latest day published, by quarter-hour, in steps: PRE− (paid by a short balance
    //    responsible party) and PRE+ (received by a long one), against that day's spot
    const ID = Object.assign({}, (imP && imP.days) || {}, (im && im.days) || {}), idays = Object.keys(ID).sort();
    if (idays.length) {
      const dd = idays[idays.length - 1], dp = idays[idays.length - 2], [da, daP] = await Promise.all([lite('history/daily/' + dd + '.json'), dp ? lite('history/daily/' + dp + '.json') : null]);
      const sp = da && da.zones && da.zones.FR && da.zones.FR.hourly, I = ID[dd], Ip = dp ? ID[dp] : null, spA = da && da.zones && da.zones.FR ? da.zones.FR.avg : null;
      const kt = (l, k, col) => { const a = avgOf(I[k]), b = Ip ? avgOf(Ip[k]) : null, p = a != null && b ? (a / b - 1) * 100 : null, d = dirOf(p);
        return `<div><small><i style="background:${col}"></i>${l}</small><b>${nf(a, 0)}<s> €</s></b>${p != null ? `<em><i class="${cls(d)}">${arr(d)} ${sgn(p, 0)} %</i> <span>vs ${T('J-1', 'D-1')}</span></em>` : ''}</div>`; };
      const sprd = avgOf(I.short.map((x, i) => x != null && I.long[i] != null ? x - I.long[i] : null)), sprdP = Ip ? avgOf(Ip.short.map((x, i) => x != null && Ip.long[i] != null ? x - Ip.long[i] : null)) : null, ds = sprdP != null ? dirOf(sprd - sprdP, Math.max(1, Math.abs(sprdP))) : 'flat';
      out.push(blk(T('Prix d’écart · PRE− et PRE+', 'Imbalance prices · PRE− and PRE+'), `<div class="pa-card">${steps([sp && sp.length === I.short.length ? sp : [], I.short, I.long], ['#6CB4F5', '#E7B25C', '#B48CF0'], 110)}${axis()}
        <div class="pa-lg"><span><i style="background:#6CB4F5"></i>Spot${spA != null ? ' · ' + T('moy. ', 'avg ') + nf(spA, 0) + ' €' : ''}</span><span><i style="background:#E7B25C"></i>PRE−</span><span><i style="background:#B48CF0"></i>PRE+</span></div>
        <div class="pa-hk pa-hk3">${kt(T('PRE− · court', 'PRE− · short'), 'short', '#E7B25C')}${kt('PRE+ · long', 'long', '#B48CF0')}<div><small>PRE− − PRE+</small><b>${nf(sprd, 0)}<s> €</s></b>${sprdP != null ? `<em><i class="${cls(ds)}">${arr(ds)} ${sgn(sprd - sprdP, 0)} €</i> <span>vs ${T('J-1', 'D-1')}</span></em>` : ''}</div></div></div>`,
        'ENTSO-E · ' + esc(dayName(dd)) + ' · €/MWh',
        T('Prix de règlement des écarts France (ENTSO-E A85) du dernier jour publié, un prix par quart d’heure, en escalier : PRE− est payé par un responsable d’équilibre en déficit (court), PRE+ est reçu par celui qui est en excédent (long) ; en bleu, le spot du même jour. Tuiles : moyenne du jour de chaque prix, comparée à la veille (rouge : en hausse), et écart moyen entre les deux prix. C’est le coût du profil pour l’agrégation et la valeur de la flexibilité.', 'France imbalance settlement prices (ENTSO-E A85) of the latest day published, one price per quarter-hour, in steps: PRE− is paid by a balance responsible party that is short, PRE+ is received by one that is long; in blue, the same day’s spot. Tiles: each price’s daily mean against the day before (red: rising), and the mean gap between the two prices. It is the profile cost for aggregation and the value of flexibility.')));
    }

    // 6. wind and solar today: measured against the day-ahead forecast, side by side
    const z = td && td.zones && td.zones.FR, f0 = FD[D0];
    let lastI = -1; if (z && Array.isArray(z.nuclear)) lastI = z.nuclear.map((_, i) => FUEL.reduce((a, [k]) => a + ((z[k] || [])[i] || 0), 0) > 0 ? i : -1).reduce((a, b) => Math.max(a, b), -1);
    if (f0 && (f0.wind || f0.solar)) { const one = (k, lbl, col) => { const f = (f0[k] || []).map(GW), a = z && Array.isArray(z[k]) && z[k].length === f.length ? z[k].map((x, i) => i <= lastI ? GW(x) : null) : [], i = a.length ? lastI : -1, has = i >= 0 && f[i] != null;
        const sa = has ? avgOf(a.slice(0, i + 1)) : null, sf = has ? avgOf(f.slice(0, i + 1)) : null, dv = has ? sa - sf : null;
        return `<div><div class="pa-mv"><small><i style="background:${col}"></i>${lbl}</small><b>${nf(has ? a[i] : avgOf(f), 1)}</b><span>GW${has ? '' : T(' prévus', ' forecast')}</span></div><div class="pa-md">${has ? `${dlt(dv, Math.max(0.2, sf), ' GW', true)} <span>vs ${T('prévision', 'forecast')}</span>` : `<span>${T('moyenne du jour', 'daily mean')}</span>`}</div>
          ${plot([{ v: f, col: '#8D99AE', dash: true }, { v: a, col, w: 2.2 }], 64, { min: 0, n: f.length })}${ax3()}</div>`; };
      out.push(blk(T('Éolien et solaire · réalisé vs prévision', 'Wind and solar · actual vs forecast'), `<div class="pa-card"><div class="pa-two">${one('wind', T('Éolien', 'Wind'), FUEL[2][2])}${one('solar', T('Solaire', 'Solar'), FUEL[3][2])}</div>
        <div class="pa-lg"><span><i style="background:var(--text2)"></i>${T('réalisé', 'actual')}</span><span><i class="pa-dash"></i>${T('prévision J-1', 'day-ahead forecast')}</span></div></div>`,
        'ENTSO-E · Energy-Charts',
        T('Production éolienne et solaire du jour au quart d’heure, en GW : réalisé (trait plein) et prévision de la veille du gestionnaire de réseau (pointillé). Chiffre : dernière valeur mesurée ; écart : moyenne du réalisé moins moyenne de la prévision depuis minuit (vert : plus de production que prévu, ce qui pèse sur les prix infrajournaliers et d’écart ; rouge : moins).', 'Wind and solar generation today by quarter-hour, in GW: actual (solid) and the system operator’s day-ahead forecast (dashed). Figure: latest measured value; gap: mean actual minus mean forecast since midnight (green: more output than forecast, which weighs on intraday and imbalance prices; red: less).')));
    }

    // 7. the mix: now as one stacked bar, and today so far as a stacked area by quarter-hour (data/history/daily/<today>.json)
    if (tot) {
      let area = '';
      if (z && Array.isArray(z.nuclear)) { const n = z.nuclear.length, tt = [...Array(n)].map((_, i) => FUEL.reduce((a, [k]) => a + ((z[k] || [])[i] || 0), 0)), mxa = Math.max(...tt) * 1.05 || 1;
        if (lastI > 3) { const base = Array(lastI + 1).fill(0), X0 = i => (i * 300 / (n - 1)).toFixed(1), Y0 = v => (100 - v / mxa * 100).toFixed(1);
          area = `<svg class="pa-line pa-area" viewBox="0 0 300 100" preserveAspectRatio="none">${FUEL.map(([k, , col]) => { const lo = base.slice(), hi = base.map((b, i) => b + ((z[k] || [])[i] || 0)); hi.forEach((v, i) => { base[i] = v; });
            if (!hi.some((v, i) => v > lo[i])) return ''; return `<path d="M${hi.map((v, i) => X0(i) + ',' + Y0(v)).join(' L')} L${lo.map((v, i) => X0(i) + ',' + Y0(v)).reverse().join(' L')}Z" fill="${col}" opacity=".9"/>`; }).join('')}</svg>${axis()}`; } }
      out.push(blk(T('Mix de production', 'Generation mix'), `<div class="pa-card"><div class="pa-hv pa-hv2"><b>${c ? nf(c.low * 100, 0) : '–'}</b><span>% ${T('bas-carbone', 'low-carbon')}</span><span class="pa-chip">${c ? nf(c.g, 0) : '–'} gCO₂/kWh</span><span class="pa-chip">${nf(tot / 1000, 1)} GW</span></div>
        <div class="pa-stack">${FUEL.map(([k, , col]) => m[k] > 0 ? `<i style="width:${(m[k] / tot * 100).toFixed(2)}%;background:${col}"></i>` : '').join('')}</div>${area}
        <div class="pa-lg pa-lgw">${FUEL.filter(([k]) => m[k] > 0).map(([k, l, col]) => `<span><i style="background:${col}"></i>${l}</span>`).join('')}</div></div>`,
        'ENTSO-E · ' + (upd ? T('dernière heure', 'latest hour') + ' ' + upd : ''),
        T('Barre : production de la dernière heure publiée, par filière. Aire : la journée en cours au quart d’heure, en MW empilés. CO₂ estimé avec les facteurs de la page Mix de production (Méthodologie) ; bas-carbone = nucléaire + renouvelables.', 'Bar: generation of the latest hour published, by fuel. Area: today so far by quarter-hour, stacked MW. CO₂ estimated with the Generation mix page factors (Methodology); low-carbon = nuclear + renewables.')));
    }
    // 8. consumption: today's forecast (data/forecast.json) and what was measured (data/load.json); the temperature outlook
    const W = wx && wx.countries && wx.countries.FR && wx.countries.FR.series && wx.countries.FR.series.temp;
    let ta = null; if (W && W.days) { const k = W.days.map((d, i) => d >= D0 && W.mean[i] != null && W.normal[i] != null ? W.mean[i] - W.normal[i] : null).filter(x => x != null).slice(0, 14); if (k.length) ta = avgOf(k); }
    if (f0 && f0.load) { const f = hourly(f0.load).map(GW), L = ld && ld.countries && ld.countries.FR, a = L && Array.isArray(L.actual) ? hourly(L.actual).map(GW) : [];
      const pk = Math.max(...f.filter(x => x != null)), ph = f.indexOf(pk), fy = FD[Dm] && FD[Dm].load ? Math.max(...FD[Dm].load.filter(x => x != null)) / 1000 : null;
      out.push(blk(T('Consommation', 'Consumption'), `<div class="pa-card"><div class="pa-hv pa-hv2"><b>${nf(pk, 1)}</b><span>GW ${T('pic', 'peak')} · ${ph} h</span>${fy != null ? `${dlt(pk - fy, fy, ' GW', false)}<span>vs ${T('hier', 'yday')}</span>` : ''}</div>
        ${plot([{ v: f, col: '#6CB4F5', dash: true }, { v: a, col: '#14D3A9', w: 2.2 }], 72, { n: 24 })}${axis()}<div class="pa-lg">${a.some(x => x != null) ? `<span><i style="background:#14D3A9"></i>${T('réalisé', 'actual')}</span>` : ''}<span><i class="pa-dash" style="border-color:#6CB4F5"></i>${T('prévision', 'forecast')}</span>${ta != null ? `<span class="pa-lr ${tone(ta, null, true)}">${sgn(ta, 1)} °C ${T('vs normale · 14 j', 'vs normal · 14 d')}</span>` : ''}</div></div>`,
        'ENTSO-E · Open-Meteo',
        T('Consommation France du jour : réalisé et prévision, en GW ; le pic prévu est comparé à celui d’hier (rouge : plus de consommation). À droite de la légende : écart moyen de température à la normale sur les 14 prochains jours (plus froid, en rouge : la consommation monte).', 'France load today: actual and forecast, in GW; the forecast peak is compared with yesterday’s (red: more demand). Right of the legend: average temperature gap to normal over the next 14 days (colder, in red: demand rises).'))); }
    out.push(full('#genmix', T('Toutes les données du système électrique', 'All the power system data')));
    return out.join('');
  }

  // ── News ──
  let nv = 'une', pendingPost = null;
  // the country filter of the site's News feed (js/news.js › _newsCty, owner 11 Dec. 2026: « France » in the app too):
  // the same choice (pk-news-cty, France by default in French), the same rule (strict: the articles ABOUT the country,
  // plus EU-level topics unless turned off on the site; loose: French sources and articles that name France), the
  // same data (data/news.json › countries_strict). Shared with the site: turned off here, it is off there too.
  const NC = { get: () => typeof _newsCty === 'function' ? _newsCty() : '', set: c => { if (typeof _newsSetCty === 'function') _newsSetCty(c); },
    match: i => { const c = NC.get(); return !c || typeof _newsCtyMatch !== 'function' || _newsCtyMatch(i, c, _newsStrict(), _newsEU()); } };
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
      // why the market moved (data/market_digest.json: the PowerKlock morning brief's topics, then the afternoon's computed
      // « depuis ce matin » line), as in the Expert view
      const ctx = (md && md.context) || [];
      if (ctx.length) out.push(sec(T('Pourquoi ça bouge', 'Why it moves'), `<div class="pa-card pa-why">${ctx.slice(0, 5).map(c => `<div><span class="${c.tone === 'up' ? 'up' : c.tone === 'down' ? 'dn' : ''}">${c.tone === 'up' ? '▲' : c.tone === 'down' ? '▼' : '•'}</span><p><b>${esc(en() ? c.topic_en || c.topic : c.topic)}</b> ${esc(en() ? c.text_en || c.text : c.text)}</p></div>`).join('')}</div>${src(T('Point du matin <span translate="no">PowerKlock</span>', '<span translate="no">PowerKlock</span> morning brief') + (ctx.some(c => c.kind === 'since') ? T(' ; « Depuis ce matin » calculé à partir des données du site', '; « Since this morning » computed from the site’s data') : '') + (md.asof ? ' · ' + esc(dayName(md.asof)) : ''))}`));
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
      const L0 = items.filter(i => off ? (i.tags || []).includes('official') : !(i.tags || []).includes('official') && !(i.tags || []).includes('research'));
      const cty = NC.get(), L = L0.filter(NC.match).sort((p, q) => String(q.date).localeCompare(String(p.date))).slice(0, 40);
      const cn = cty ? ((typeof _NEWS_CN === 'function' && _NEWS_CN()[cty]) || cty) : 'France', strict = typeof _newsStrict === 'function' && _newsStrict(), eu = strict && typeof _newsEU === 'function' && _newsEU() && cty !== 'EU';
      out.push(`<div class="pa-cty"><button type="button" class="pa-cty-b${cty ? ' on' : ''}" data-cty="${cty ? '' : 'FR'}" aria-pressed="${!!cty}">${cty === 'FR' || !cty ? '🇫🇷 ' : ''}${esc(cn)}</button><span>${cty
        ? `${L0.filter(NC.match).length} ${T('sur', 'of')} ${L0.length} · ${strict ? T(`ceux qui parlent du pays${eu ? ' et les sujets européens' : ''}`, `those about the country${eu ? ' and EU-level topics' : ''}`) : cty === 'FR' ? T('sources françaises et articles qui citent la France', 'French sources and articles that name France') : T('articles qui citent le pays', 'articles that name the country')}`
        : T('tous les pays · touchez pour ne garder que la France', 'every country · tap to keep France only')}</span></div>`);
      out.push(L.length ? `<div class="pa-feed">${L.map(i => `<div>${a(i.link, i.title)}<small>${typeof _newsTrust === 'function' ? _newsTrust(i) : ''}${esc(i.source)} · ${esc(when(i.date))}</small>${typeof _newsPills === 'function' ? `<span class="pa-pills">${_newsPills(i)}</span>` : ''}</div>`).join('')}</div>` : `<p class="pa-note">${cty && L0.length ? T(`Aucun article sur ce pays (${esc(cn)}) pour l’instant.`, `No article about this country (${esc(cn)}) yet.`) : T('Rien pour l’instant.', 'Nothing yet.')}</p>`);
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
      <div class="pa-card pa-list pa-boards">${B.map(b => `<button type="button" data-board="${esc(b.id)}"><b>${esc(window.PKI18n ? PKI18n.tr(b.name) : b.name)}</b><span>${b.n} ${T('widgets', 'widgets')} ›</span></button>`).join('') || `<p class="pa-note">${T('Aucun tableau pour l’instant.', 'No board yet.')}</p>`}</div>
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
    const logo = new Image(); logo.src = document.documentElement.getAttribute('data-theme') === 'light' ? 'assets/logo-header-beta-light.png' : 'assets/logo-header-beta.png';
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
    m.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { const p = b.closest('.pa-sec').querySelector('.pa-info'); if (p) { p.hidden = !p.hidden; b.classList.toggle('on', !p.hidden); } }));
    m.querySelectorAll('[data-tip]').forEach(b => b.addEventListener('click', () => { const o = b.closest('.pa-tl').querySelector('[data-tipout]'); if (o) o.textContent = b.dataset.tip; }));
    m.querySelectorAll('[data-more]').forEach(b => b.addEventListener('click', () => { const c = b.closest('.pa-fold'); c.classList.toggle('open'); b.textContent = c.classList.contains('open') ? T('Réduire', 'Show less') : T('Lire la suite', 'Read more'); }));
    m.querySelectorAll('[data-nv]').forEach(b => b.addEventListener('click', () => { nv = b.dataset.nv; draw(); }));
    m.querySelectorAll('[data-cty]').forEach(b => b.addEventListener('click', () => { NC.set(b.dataset.cty); draw(); }));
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
