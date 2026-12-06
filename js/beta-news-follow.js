// Veille › À la une › « Suivre un dossier ou une entreprise » (owner, note 243, 5 Dec. 2026: « Suivre un sujet » was not
// useful; « dossier ou entreprise c'est pas mal »; approved for the beta 6 Dec. 2026, « sans limite »). Beta only:
// replaces the keyword block of js/news_home.js. The 16 dossiers and companies of data/news_follow.json (names,
// acronyms, synonyms, reference numbers, linked events, consultations and tenders) are only first suggestions: each
// can be removed (and the removed ones put back), and anything the reader types (a subject, a company) becomes a chip
// of its own, kept like the suggestions, as many as wanted. Each chip gives one dated timeline of
// everything that matches: articles (public.news_search for approved accounts, else the recent feed data/news.json),
// official texts, CRE tender results (data/cre_tenders.json), consultations (data/consultations.json) and dated
// events (data/events.json); the coming deadlines; the count per week. « Suivre » keeps the entry in this browser and
// marks what is new since the last visit. Nothing here is given to an AI step; paywalled press shows title and link only.
(function () {
  if (!window.PKBeta || !PKBeta.on) return;
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const EN = () => !!(window.PKI18n && PKI18n.lang === 'en');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const parisDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d instanceof Date ? d : new Date(d));
  const LS = 'pk-news-follow';
  const st = { list: null, ev: null, cons: null, tend: null, cur: null, custom: '', cache: {}, busy: false };
  const prevSeen = (() => { try { return (JSON.parse(localStorage.getItem('pk-news-follow') || 'null') || {}).seen || {}; } catch (_) { return {}; } })();   // the visit before this page

  // ── the reader's choices, in this browser: chips typed (custom), suggestions removed (hidden), entries followed
  //    (ids) and the last visit of each (seen) ──
  const FRESH = () => ({ ids: [], seen: {}, custom: [], hidden: [] });
  const fLoad = () => { try { const p = JSON.parse(localStorage.getItem(LS) || 'null'), o = Object.assign(FRESH(), p || {});
    ['ids', 'custom', 'hidden'].forEach(k => { if (!Array.isArray(o[k])) o[k] = []; }); if (!o.seen || typeof o.seen !== 'object') o.seen = {}; return o; } catch (_) { return FRESH(); } };
  const fSave = p => { try { localStorage.setItem(LS, JSON.stringify(p)); } catch (_) { /* private window: for this page only */ } };

  const getJ = async (u) => { try { const r = await fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now()); return r.ok ? await r.json() : null; } catch (_) { return null; } };
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE) || './data/';
  async function loadAll() {
    if (!st.list) {
      const j = await getJ(base() + 'news_follow.json');   // a static list, committed with the site
      st.list = (j && j.items) || [];
    }
    if (!st.ev) { const j = await getJ(base() + 'events.json'); st.ev = (j && j.items) || []; }
    if (!st.cons) { const j = await getJ(base() + 'consultations.json'); st.cons = (j && j.items) || []; }
    if (!st.tend) { const j = await getJ(base() + 'cre_tenders.json'); st.tend = (j && j.rows) || []; }
  }
  // a typed chip searches like the suggestions: its terms (split on commas) go to the archives, a single word or acronym
  // with any of the others (p_any), a phrase as a whole; each result is then checked word start by word start
  const rxEsc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const WS = '(?<![\\p{L}\\p{N}])';   // a word starts here
  const customEntry = q => {
    const terms = q.split(',').map(t => t.trim().replace(/\s+/g, ' ')).filter(t => t.length > 1);
    const any = terms.filter(t => !t.includes(' ')), phrases = terms.filter(t => t.includes(' '));
    const match = terms.map(t => t.split(' ').map(w => WS + rxEsc(w)).join('[^\\p{L}\\p{N}]+(?:[\\p{L}\\p{N}]+[^\\p{L}\\p{N}]+){0,2}')).join('|');
    return { id: 'custom:' + q, kind: 'custom', name: [q, q], any, phrases, match: match || '(?!)', cons: match || '', refs: [], events: [] };
  };
  const cleanQ = v => v.trim().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').replace(/^,+|,+$/g, '').slice(0, 120);
  const entry = id => (id && id.startsWith('custom:')) ? customEntry(id.slice(7)) : (st.list || []).find(e => e.id === id);
  const nameOf = e => e ? (EN() ? e.name[1] : e.name[0]) : '';

  // ── articles: the archives (approved accounts) or the recent feed; every result checked against the entry ──
  async function articles(e) {
    const re = new RegExp(e.match || '(?!)', 'iu'), refRe = (e.refs || []).length ? new RegExp(e.refs.map(r => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i') : null;
    const feed = (typeof newsData !== 'undefined' && newsData) || [];
    const byLink = new Map(feed.map(i => [i.link, i]));
    // the archive has no trust level yet (news.article): an outlet keeps the level the feed gives it
    const trustOf = new Map(); feed.forEach(i => { if (i.trust && !trustOf.has(i.source)) trustOf.set(i.source, i.trust); });
    const A = window.PKAccount, cl = A && A.user && A.client && A.client();
    let rows = [], from = 'feed';
    if (cl) {
      const calls = [];
      if ((e.any || []).length) calls.push({ p_query: e.any.join(' '), p_any: true });   // acronyms and names: any of them
      (e.phrases || []).concat(e.refs || []).forEach(p => calls.push({ p_query: p, p_any: false }));   // each phrase as a whole
      const res = await Promise.all(calls.map(c => cl.rpc('news_search', Object.assign({ p_order: 'date', p_limit: 200 }, c)).then(r => r.data).catch(() => null)));
      if (res.some(d => d && Array.isArray(d.items))) {
        from = 'archive';
        const seen = new Map();
        res.forEach(d => ((d && d.items) || []).forEach(i => { if (!seen.has(i.link)) seen.set(i.link, i); }));
        rows = [...seen.values()].map(i => { const f = byLink.get(i.link) || {};
          return { link: i.link, title: i.title, source: i.source, day: i.date, kind: /consultations? publiques?/i.test(i.source || '') ? 'cons' : i.kind === 'official' || (f.tags || []).includes('official') ? 'official' : i.kind === 'report' ? 'report' : 'article',
            text: (i.title || '') + ' ' + (i.summary || ''), trust: f.trust || trustOf.get(i.source), n: Math.max(i.n_outlets || 1, 1 + ((f.other_sources || []).length)) }; });
      }
    }
    if (from === 'feed') rows = feed.map(i => ({ link: i.link, title: i.title, source: i.source, day: parisDay(i.date), kind: (i.tags || []).includes('official') ? 'official' : (i.tags || []).includes('report') ? 'report' : 'article',
      text: (i.title || '') + ' ' + (i.snippet || ''), trust: i.trust, n: 1 + ((i.other_sources || []).length) }));
    // the search matches word prefixes ('EDF' finds 'edfs'): the entry's own pattern keeps what is really about it;
    // an official text carrying one of the dossier's reference numbers is kept even without its words
    rows = rows.filter(r => re.test(r.text) || (refRe && r.kind === 'official' && refRe.test(r.text)));
    // one story once: the same title the same week from several addresses (an outlet's two feeds, a syndicated
    // piece) is one row, its other outlets counted (« +N médias »), on top of the grouping the news job already did
    const key = r => r.title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim() + '|' + r.day.slice(0, 7);
    const one = new Map();
    rows.forEach(r => { const k = key(r), g = one.get(k);
      if (!g) { one.set(k, Object.assign({ srcs: new Set([r.source]) }, r)); return; }
      if (!g.srcs.has(r.source)) { g.srcs.add(r.source); g.n += r.n; } else g.n = Math.max(g.n, r.n);
      if (r.kind === 'official') g.kind = 'official'; });
    return { rows: [...one.values()], from };
  }

  // ── everything else that is dated: events, consultations, tender results ──
  function others(e) {
    const out = [], up = [], t = today(), en = EN();
    // a typed subject is tied to the agenda by its own words: key dates and consultations whose titles carry them
    const evIds = e.kind === 'custom' ? (st.ev || []).filter(v => new RegExp(e.match, 'iu').test(v.title.join(' ') + ' ' + (v.text || []).join(' '))).map(v => v.id) : (e.events || []);
    evIds.forEach(id => { const v = (st.ev || []).find(x => x.id === id); if (!v) return;
      const r = { day: v.date, kind: 'event', title: en ? v.title[1] : v.title[0], link: v.source && v.source[1], source: v.source && v.source[0], n: 1 };
      (v.date > t ? up : out).push(r); });
    if (e.cons) { const re = new RegExp(e.cons, 'iu');
      (st.cons || []).filter(c => re.test(c.title + ' ' + c.source)).forEach(c => {
        if (c.opened) out.push({ day: c.opened, kind: 'cons', title: c.title, link: c.link, source: c.source, n: 1 });
        if (c.deadline && c.deadline >= t) up.push({ day: c.deadline, kind: 'cons-end', title: c.title, link: c.link, source: c.source, n: 1 }); }); }
    if (e.tenders) { const ao = new RegExp('^' + e.tenders.ao + '$'), tech = e.tenders.tech ? new RegExp(e.tenders.tech, 'i') : null;
      (st.tend || []).filter(r => ao.test(r.ao || '') && r.result && (!tech || tech.test(r.tech))).forEach(r => out.push({ day: r.result, kind: 'tender', source: 'CRE',
        link: 'https://www.cre.fr/documents/appels-doffres.html',
        title: T(`Résultats ${r.ao} · ${r.tech}${r.period ? ' ' + r.period : ''} : ${fmt(r.kept_mw, 0)} MW retenus sur ${fmt(r.offered_mw, 0)} MW offerts, ${fmt(r.price, 1)} €/MWh en moyenne`,
          `${r.ao} results · ${r.tech}${r.period ? ' ' + r.period : ''}: ${fmt(r.kept_mw, 0)} MW kept out of ${fmt(r.offered_mw, 0)} MW offered, €${fmt(r.price, 1)}/MWh on average`), n: 1 })); }
    return { out, up: up.sort((a, b) => a.day.localeCompare(b.day)) };
  }
  const fmt = (v, d) => v == null ? '–' : Number(v).toLocaleString(EN() ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

  const KIND = { article: ['article', 'article', ''], report: ['rapport', 'report', 'rep'], official: ['texte officiel', 'official text', 'off'], cons: ['consultation', 'consultation', 'cons'],
    'cons-end': ['fin de consultation', 'consultation closes', 'cons'], tender: ['résultat d’AO', 'tender result', 'ten'], event: ['date clé', 'key date', 'ev'] };
  const kindB = k => { const x = KIND[k] || KIND.article; return `<span class="nfo-k ${x[2]}">${esc(T(x[0], x[1]))}</span>`; };
  const trustB = r => (typeof _newsTrust === 'function' && r.trust) ? _newsTrust({ trust: r.trust }) : '';
  const dayL = d => new Date(d + 'T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const monthL = m => (s => s.charAt(0).toUpperCase() + s.slice(1))(new Date(m + '-15T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }));
  const ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/></svg>';
  const CHEV = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const sec = (id, title, meta, body) => `<div class="hist-section hist-section-strong" id="${id}"><div class="hist-section-header open" onclick="toggleStrongSection('${id}')"><div class="hist-section-title">${ICO}${title}<span class="pk-hs-meta">${meta}</span></div>${CHEV}</div><div class="hist-section-body open" id="${id}-body">${body}</div></div>`;

  // ── the block on the home page ──
  // a chip: open it; its × removes it (a suggestion is only hidden, a typed chip is deleted)
  const chip = (id, label, f) => { const on = f.ids.includes(id), nw = on && st.cache[id] ? st.cache[id].newN : 0;
    return `<span class="nfo-chip${st.cur === id ? ' cur' : ''}${on ? ' on' : ''}"><button type="button" class="nfo-chip-b" data-nfo="${esc(id)}">${on ? '★ ' : ''}${esc(label)}${nw ? ` <b class="nfo-new-n">${nw}</b>` : ''}</button><button type="button" class="nfo-chip-x" data-nfo-rm="${esc(id)}" aria-label="${esc(T('Retirer', 'Remove') + ' ' + label)}" title="${esc(T('Retirer', 'Remove'))}">×</button></span>`; };
  function chips(kind, f) {
    return (st.list || []).filter(e => e.kind === kind && !f.hidden.includes(e.id)).map(e => chip(e.id, nameOf(e), f)).join('');
  }
  function shell() {
    const f = fLoad();
    const customs = f.custom.map(q => 'custom:' + q), nHid = f.hidden.filter(id => (st.list || []).some(e => e.id === id)).length;
    const dos = chips('dossier', f), ent = chips('entreprise', f);
    return `<section class="nfo" id="nfo"><div class="nfo-head"><h3>${T('Suivre un dossier ou une entreprise', 'Follow a dossier or a company')}</h3>
      <p class="nh-it-s">${T('Tout ce qui le concerne sur une seule frise : articles (même story regroupée entre médias), textes officiels, délibérations et consultations CRE, résultats d’appels d’offres, dates clés. Chaque dossier connaît ses sigles et synonymes.', 'Everything about it on one timeline: articles (one story grouped across outlets), official texts, CRE decisions and consultations, tender results, key dates. Each dossier knows its acronyms and synonyms.')}</p></div>
      ${customs.length ? `<div class="nfo-pick"><span class="nfo-lab">${T('Vos sujets', 'Your subjects')}</span>${customs.map(id => chip(id, id.slice(7), f)).join('')}</div>` : ''}
      ${dos ? `<div class="nfo-pick"><span class="nfo-lab">${T('Dossiers', 'Dossiers')}</span>${dos}</div>` : ''}
      ${ent ? `<div class="nfo-pick"><span class="nfo-lab">${T('Entreprises', 'Companies')}</span>${ent}</div>` : ''}
      <form class="nh-follow-f nfo-own"><input type="text" id="nfo-in" maxlength="120" placeholder="${T('Ajouter un sujet ou une entreprise : Flamanville, hydrogène, Voltalia…', 'Add a subject or a company: Flamanville, hydrogen, Voltalia…')}" aria-label="${T('Sujet ou entreprise', 'Subject or company')}"><button type="submit">${T('Ajouter', 'Add')}</button></form>
      ${nHid ? `<button type="button" class="nfo-restore" id="nfo-restore">${T(`Rétablir les suggestions retirées (${nHid})`, `Restore the removed suggestions (${nHid})`)}</button>` : ''}
      <div id="nfo-detail"></div></section>`;
  }

  async function detail(id) {
    const host = document.getElementById('nfo-detail'); if (!host) return;
    const e = entry(id); if (!e) { host.innerHTML = ''; return; }
    st.cur = id; const tok = st.tok = (st.tok || 0) + 1;   // a later choice wins over a search still running
    host.innerHTML = `<div class="fuel-note"><span class="spinner"></span> ${T('Recherche…', 'Searching…')}</div>`;
    await loadAll();
    const [{ rows, from }, o] = [await articles(e), others(e)];
    if (tok !== st.tok) return;
    const all = rows.concat(o.out).filter(r => r.day && r.day <= today()).sort((a, b) => b.day.localeCompare(a.day) || (a.kind === 'article') - (b.kind === 'article'));
    const f = fLoad(), on = f.ids.includes(id), since = prevSeen[id] || null;
    const isNew = r => on && since && r.day > since.slice(0, 10);
    const newN = all.filter(isNew).length;
    st.cache[id] = { newN: 0 };
    // ── timeline, by month, newest first ──
    const months = []; all.slice(0, 120).forEach(r => { const m = r.day.slice(0, 7); let g = months.find(x => x.m === m); if (!g) months.push(g = { m, rows: [] }); g.rows.push(r); });
    const tl = months.length ? months.map(g => `<div class="nfo-m"><div class="nfo-mh">${esc(monthL(g.m))} <span>· ${g.rows.length}</span></div>${g.rows.map(r => `<div class="arc-it nfo-it${isNew(r) ? ' new' : ''}"><span class="arc-d">${esc(dayL(r.day))}</span><div>
        ${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>` : `<span class="nfo-t">${esc(r.title)}</span>`}
        <span class="arc-m">${kindB(r.kind)}${isNew(r) ? `<span class="nfo-new">${T('nouveau', 'new')}</span>` : ''}<span class="nh-src">${esc(r.source || '')}${r.n > 1 ? ' · +' + (r.n - 1) + ' ' + T('médias', 'outlets') : ''}</span>${trustB(r)}</span></div></div>`).join('')}</div>`).join('')
      : `<div class="news-src-help">${T('Rien trouvé pour l’instant. Le dossier se remplira au fil de la veille.', 'Nothing found yet. The dossier fills up as the watch runs.')}</div>`;
    // ── coming deadlines ──
    const n2 = d => Math.round((new Date(d + 'T12:00:00Z') - new Date(today() + 'T12:00:00Z')) / 864e5);
    const dl = o.up.length ? o.up.map(r => { const n = n2(r.day); return `<div class="nh-due nfo-due"><b class="${n <= 14 ? 'soon' : ''}">${n === 0 ? T('auj.', 'today') : n <= 60 ? 'J-' + n : esc(dayL(r.day) + ' ' + r.day.slice(0, 4))}</b><span>${kindB(r.kind)} ${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>` : esc(r.title)}</span></div>`; }).join('')
      : `<div class="news-src-help">${e.kind === 'entreprise' ? T('Pas d’échéance publique liée à cette entreprise dans l’agenda.', 'No public deadline linked to this company in the agenda.') : e.kind === 'custom' ? T('Aucune échéance de l’agenda ne cite ce sujet.', 'No deadline in the agenda mentions this subject.') : T('Aucune échéance à venir dans l’agenda pour ce dossier.', 'No coming deadline in the agenda for this dossier.')}</div>`;
    // ── count per week (Monday), 26 weeks ──
    const mon = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
    const weeks = []; { let w = mon(today()); for (let k = 0; k < 26; k++) { weeks.unshift(w); const x = new Date(w + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 7); w = x.toISOString().slice(0, 10); } }
    const cnt = pred => weeks.map(w => all.filter(r => pred(r) && mon(r.day) === w).length);
    const wkA = cnt(r => r.kind === 'article' || r.kind === 'report'), wkO = cnt(r => !(r.kind === 'article' || r.kind === 'report'));
    const last4 = wkA.slice(-4).reduce((a, b) => a + b, 0) + wkO.slice(-4).reduce((a, b) => a + b, 0), prev4 = wkA.slice(-8, -4).reduce((a, b) => a + b, 0) + wkO.slice(-8, -4).reduce((a, b) => a + b, 0);
    const srcLine = from === 'archive' ? T('archives de la veille', 'watch archives') : T('fil récent de la veille', 'recent watch feed');
    host.innerHTML = `<div class="nfo-bar"><div class="nfo-title"><span class="nfo-kind">${e.kind === 'entreprise' ? T('Entreprise', 'Company') : e.kind === 'custom' ? T('Votre sujet', 'Your subject') : T('Dossier', 'Dossier')}</span><b>${esc(nameOf(e))}</b>
        <span class="nh-src">${T(`${all.length} éléments`, `${all.length} items`)}${newN ? ` · <b class="nfo-new-n">${newN}</b> ${T('nouveaux depuis votre dernière visite', 'new since your last visit')}` : ''}</span></div>
        <button type="button" class="nfo-follow${on ? ' on' : ''}" id="nfo-follow" aria-pressed="${on}">${on ? '★ ' + T('Suivi', 'Following') : '☆ ' + T('Suivre', 'Follow')}</button></div>
      ${from === 'feed' ? `<div class="nfo-q">${T('Fil des quatre dernières semaines seulement : connectez-vous avec un compte validé pour chercher dans toutes les archives.', 'Last four weeks of the feed only: sign in with an approved account to search all the archives.')}</div>` : ''}
      ${(e.any || []).length + (e.phrases || []).length ? `<div class="nfo-q">${T('Cherché comme : ', 'Searched as: ')}${(e.any || []).concat(e.phrases || []).concat((e.refs || []).map(r => T('réf. ', 'ref. ') + r)).map(x => `<code>${esc(x)}</code>`).join(' ')}${(e.events || []).length || e.cons || e.tenders ? ' · ' + T('relié à', 'linked to') + ' ' + [(e.events || []).length ? T('l’agenda', 'the agenda') : '', e.cons ? T('les consultations', 'the consultations') : '', e.tenders ? T('les résultats d’AO CRE', 'CRE tender results') : ''].filter(Boolean).join(', ') : ''}</div>` : ''}
      <div class="nfo-grid"><div class="nfo-main">${sec('hs-nfo-tl', T('Frise du dossier', 'Dossier timeline'), T('plus récent d’abord', 'newest first'), tl)}</div>
      <div class="nfo-side">${sec('hs-nfo-due', T('Prochaines échéances', 'Coming deadlines'), '', dl)}
        ${sec('hs-nfo-wk', T('Rythme par semaine', 'Count per week'), T(`4 sem. : ${last4} (avant : ${prev4})`, `4 wks: ${last4} (before: ${prev4})`),
          `<div class="chart-container fuel-card"><div style="position:relative;height:190px"><canvas id="nfo-wk" style="width:100%;height:190px"></canvas></div></div>
           <div class="fuel-note">${T('Source : ', 'Source: ')}${srcLine}, ${T('CRE, agenda PowerKlock · éléments par semaine', 'CRE, PowerKlock agenda · items per week')}</div>
           <details class="pk-howto pkb-meth"><summary>${T('Méthode et sources', 'Method and sources')}</summary><div class="fuel-note">${T(
            'Les articles viennent de la recherche des archives (public.news_search) : une recherche avec tous les sigles et noms du dossier (n’importe lequel), puis une par expression (tous les mots). La recherche prend les débuts de mots ; chaque résultat est ensuite vérifié sur son titre et son résumé public avec le motif du dossier. Un article repris par plusieurs médias compte une fois (« +N médias »). Les textes officiels sont aussi reliés par leurs numéros (décret, délibération). Les dates clés viennent de data/events.json (vérifiées sur leur source), les consultations de data/consultations.json, les résultats d’appels d’offres de data/cre_tenders.json. La presse payante : titre et lien seulement.',
            'Articles come from the archive search (public.news_search): one search with all the dossier’s acronyms and names (any of them), then one per phrase (all its words). The search matches word beginnings; each result is then checked on its title and public summary against the dossier’s pattern. An article picked up by several outlets counts once (« +N outlets »). Official texts are also linked by their numbers (decree, decision). Key dates come from data/events.json (checked against their source), consultations from data/consultations.json, tender results from data/cre_tenders.json. Paywalled press: title and link only.')}</div></details>`)}</div></div>`;
    // the chart: two kinds side by side in each week's bar (counts, so bars; no line to invent values)
    const lab = weeks.map(w => dayL(w));
    const pool = typeof SERIES_POOL !== 'undefined' ? SERIES_POOL : ['#B8C9D9', '#14D3A9'];
    const cfg = { type: 'bar', data: { labels: lab, datasets: [
      { label: T('Articles', 'Articles'), data: wkA, backgroundColor: pool[0], stack: 's', borderWidth: 0 },
      { label: T('Textes et dates', 'Texts and dates'), data: wkO, backgroundColor: pool[4] || pool[1], stack: 's', borderWidth: 0 }] },
      options: Object.assign(typeof _fuelOpts === 'function' ? _fuelOpts() : { responsive: true, maintainAspectRatio: false, animation: false },
        { scales: { x: Object.assign(typeof _fuelXAxis === 'function' ? _fuelXAxis() : {}, { stacked: true }), y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: T('éléments', 'items') } } } }) };
    if (typeof _fuelChart === 'function') _fuelChart('nfo-wk', cfg, 'suivi-' + id); else if (window.Chart) new Chart(document.getElementById('nfo-wk'), cfg);
    document.getElementById('nfo-follow').addEventListener('click', () => {
      const p = fLoad(); const i = p.ids.indexOf(id);
      if (i >= 0) { p.ids.splice(i, 1); delete p.seen[id]; delete prevSeen[id]; } else { p.ids.push(id); p.seen[id] = new Date().toISOString(); }
      fSave(p); refreshChips(); detail(id);
    });
    // this visit is now the last one: the next one marks what came after
    if (on) { const p = fLoad(); p.seen[id] = new Date().toISOString(); fSave(p); }
    document.querySelectorAll('#nfo [data-nfo]').forEach(b => b.parentNode.classList.toggle('cur', b.dataset.nfo === id));
  }
  function refreshChips() {
    const old = document.getElementById('nfo'); if (!old) return;
    const keep = document.getElementById('nfo-detail');
    const tmp = document.createElement('div'); tmp.innerHTML = shell();
    const fresh = tmp.firstElementChild; fresh.querySelector('#nfo-detail').replaceWith(keep);
    old.replaceWith(fresh); wire(fresh);
  }
  function wire(root) {
    root.querySelectorAll('[data-nfo]').forEach(b => b.addEventListener('click', () => detail(b.dataset.nfo)));
    root.querySelectorAll('[data-nfo-rm]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.nfoRm, p = fLoad();
      if (id.startsWith('custom:')) p.custom = p.custom.filter(q => 'custom:' + q !== id);
      else if (!p.hidden.includes(id)) p.hidden.push(id);
      p.ids = p.ids.filter(x => x !== id); delete p.seen[id]; fSave(p);
      if (st.cur === id) { st.cur = null; st.tok = (st.tok || 0) + 1; const d = document.getElementById('nfo-detail'); if (d) d.innerHTML = ''; }
      refreshChips(); }));
    const rs = root.querySelector('#nfo-restore');
    if (rs) rs.addEventListener('click', () => { const p = fLoad(); p.hidden = []; fSave(p); refreshChips(); });
    // a typed subject becomes a chip, kept in this browser like the suggestions, no limit on their number
    root.querySelector('.nfo-own').addEventListener('submit', ev => { ev.preventDefault();
      const q = cleanQ(root.querySelector('#nfo-in').value); if (q.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return;
      const p = fLoad(), have = p.custom.find(x => x.toLowerCase() === q.toLowerCase());
      if (!have) { p.custom.unshift(q); fSave(p); }
      st.cur = 'custom:' + (have || q); refreshChips(); detail(st.cur); });
  }
  // the new-item counts on the followed chips, read once per page
  async function countNew() {
    const f = fLoad(); if (!f.ids.length) return;
    await loadAll();
    for (const id of f.ids) { const e = entry(id); if (!e || !prevSeen[id] || id === st.cur) continue;
      const { rows } = await articles(e), o = others(e);
      st.cache[id] = { newN: rows.concat(o.out).filter(r => r.day > prevSeen[id].slice(0, 10) && r.day <= today()).length }; }
    refreshChips();
  }

  // ── hook into the home page: the keyword block is replaced by this one, always shown, full width ──
  async function mount() {
    const host = document.getElementById('nh'); if (!host) return;
    host.querySelectorAll('.nh-follow').forEach(s => s.remove());
    if (host.querySelector('#nfo')) return;
    await loadAll();
    const secs = host.querySelector('.nh-secs'); if (!secs || host.querySelector('#nfo')) return;
    const tmp = document.createElement('div'); tmp.innerHTML = shell();
    const el = tmp.firstElementChild; secs.after(el); wire(el);
    const f = fLoad(), first = st.cur || f.ids[0];
    if (first) detail(decodeURIComponent(first));
    countNew();
  }
  const orig = window.renderNewsHome;
  if (typeof orig === 'function') {
    window.renderNewsHome = async function () { const r = await orig.apply(this, arguments); try { await mount(); } catch (e) { console.warn('news follow', e); } return r; };
    if (document.querySelector('#nh .nh-secs')) mount();
  }
  window.PKNewsFollow = { open: detail, mount };
})();
