// ── News › Top stories (« À la une ») and the live feed's filter bar ──
// Top stories reads the articles (data/news.json) and today's newsletter (data/newsletter.json: lead story, the reader's
// profile stories, markets, figure of the day, the week ahead). Its sections follow the reader's choices: the newsletter
// profile and interests (public.news_profile, when signed in) and the layout kept in this browser (pk-news-home).
// Clicking a section title or a subject pill opens the live feed filtered on it.

const NH_RUBS = [
  { id: 'renewables', fr: 'Renouvelables et stockage', en: 'Renewables and storage', topics: ['renewables', 'build'], tag: 'renewables' },
  { id: 'support', fr: 'Soutien aux renouvelables', en: 'Renewable support', topics: ['support'], tag: 'support' },   // CR, OA, tenders, negative prices
  { id: 'power', fr: 'Électricité et marchés', en: 'Power and markets', topics: ['power', 'markets'], tag: 'power' },
  { id: 'regulation', fr: 'Régulation', en: 'Regulation', topics: ['regulation'], tag: 'regulation' },
  { id: 'gas', fr: 'Gaz et carbone', en: 'Gas and carbon', topics: ['gas', 'carbon'], tag: 'gas' },
  { id: 'deal', fr: 'Transactions', en: 'Deals', topics: ['deal'], tag: 'deal' },
  { id: 'intl', fr: 'Europe et international', en: 'Europe and international', intl: true },
  { id: 'research', fr: 'Recherche', en: 'Research', research: true, tag: 'research' },   // papers: OpenAlex, arXiv, HAL, e-mail alerts
  { id: 'mine', fr: 'Mes mots-clés', en: 'My keywords', mine: true, tag: 'mine' },
];
const NH_DEFAULT = ['renewables', 'support', 'power', 'regulation', 'intl', 'research', 'mine'];

function _nhPrefs() {
  let p = null; try { p = JSON.parse(localStorage.getItem('pk-news-home') || 'null'); } catch (_) {}
  p = Object.assign({ rubs: null, custom: [], france: true, aside: { mk: true, cons: true, fig: true }, asideOff: false, closed: {} }, p || {});
  if (!p.rubs) {   // first visit: the sections follow the newsletter interests, else the default set
    const ints = (typeof _nlMe !== 'undefined' && _nlMe && _nlMe.interests) || [];
    const fromInts = NH_RUBS.filter(r => r.topics && r.topics.some(t => ints.includes(t))).map(r => r.id);
    p.rubs = fromInts.length ? fromInts.concat(['support', 'intl', 'research', 'mine'].filter(x => !fromInts.includes(x))) : NH_DEFAULT.slice();
  } else if (!p.support) {   // Renewable support (Nov. 2026): after the first section in layouts saved before it existed
    if (!p.rubs.includes('support')) p.rubs.splice(Math.min(1, p.rubs.length), 0, 'support');
    p.support = 1; _nhSave(p);
  }
  if (!p.research) {   // the Research section (Nov. 2026) appears once in layouts saved before it existed
    if (!p.rubs.includes('research')) p.rubs.splice(Math.max(0, p.rubs.indexOf('mine')) || p.rubs.length, 0, 'research');
    p.research = 1; _nhSave(p);
  }
  return p;
}
function _nhSave(p) { try { localStorage.setItem('pk-news-home', JSON.stringify(p)); } catch (_) {} }
const _nhAgo = d => {
  const h = (Date.now() - d) / 36e5;
  if (h < 1) return _newsT('il y a ' + Math.max(1, Math.round(h * 60)) + ' min', Math.max(1, Math.round(h * 60)) + ' min ago');
  if (h < 20) return _newsT('il y a ' + Math.round(h) + ' h', Math.round(h) + ' h ago');
  if (h < 44) return _newsT('hier', 'yesterday');
  return _newsDay(d);
};
const _nhClock = d => (Date.now() - d < 864e5) ? new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : _newsDay(d);
const _nhSnip = (s, title) => { s = (s || '').trim(); if (!s || /^the post |appeared first on/i.test(s) || s.length < 40) return ''; return s.toLowerCase().startsWith((title || '').toLowerCase().slice(0, 30)) ? '' : s; };
const _nhA = (url, inner, cls) => `<a${cls ? ` class="${cls}"` : ''} href="${_newsEsc(/^https?:\/\//.test(url || '') ? url : '#')}" target="_blank" rel="noopener noreferrer">${inner}</a>`;

// the language of a title, from its small words and accents: 'fr', 'en' or '' (too short to tell) (decision D8)
const _NH_FR = /\b(le|la|les|des|du|une|un|pour|sur|dans|avec|et|est|au|aux|par|ce|cette|qui|que|son|ses|pas|plus|face|vers|selon|après|entre|sans)\b|[éèêàùçœ«»]/gi;
const _NH_EN = /\b(the|of|and|to|in|for|with|on|is|are|from|by|as|at|its|after|says|said|over|into|will|new|amid|could|than)\b/gi;
const _NH_FRW = new RegExp(_NH_FR.source, 'i'), _NH_ENW = new RegExp(_NH_EN.source, 'i');   // one-word tests (no /g state)
function _nhLang(t) {
  const s = ' ' + String(t || '').toLowerCase() + ' ', f = (s.match(_NH_FR) || []).length, e = (s.match(_NH_EN) || []).length;
  return f > e ? 'fr' : e > f ? 'en' : '';
}
// the distinctive words of a title, accents removed: names, codes and numbers say the same story in two languages
// (« Hormuz », « EPR2 », « 99 MW »); small words of either language and the sector's common words do not count
const _NH_COMMON = new Set('les des une pour sur avec dans the and for with from that this after says said energy energie electricite electricity power prix price market marche france french europe european new nouvelle nouveau gas gaz year annee'.split(' '));
const _nhWords = t => new Set(String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]+/g)?.filter(w => (w.length > 3 || /\d/.test(w)) && !_NH_COMMON.has(w) && !_NH_FRW.test(' ' + w + ' ') && !_NH_ENW.test(' ' + w + ' ')) || []);
// a French title for the same story as an English lead, never from a noai outlet: first among the outlets grouped with
// it (scripts/fetch_news.py puts the same story's outlets under other_sources), else a French article of the two days
// around it sharing distinctive words with it (two with a figure, else three with a name)
function _nhFrenchTwin(lead, it, items) {
  const ok = o => o && o.title && o.link && !o.noai && _nhLang(o.title) === 'fr';
  const grouped = ((it && it.other_sources) || []).find(ok);
  if (grouped) return grouped;
  const w0 = _nhWords(lead.title), t0 = it && it.date ? Date.parse(it.date) : Date.now();
  let best = null, bestN = 1;
  items.forEach(x => {
    if (!ok(x) || x.link === lead.link || Math.abs(Date.parse(x.date) - t0) > 2 * 864e5) return;
    const shared = [...w0].filter(w => _nhWords(x.title).has(w));
    // a figure (« 250 MW », « 21 Dec. », not a year) and a word, else three words, one of them a name
    const fig = shared.some(w => /^\d{2,}$/.test(w) && !/^(19|20)\d\d$/.test(w)), words = shared.filter(w => !/^\d+$/.test(w)), name = shared.some(w => /[A-Z]/.test((lead.title.match(new RegExp('\\b' + w.slice(0, 4), 'i')) || [''])[0]));
    if (shared.length > bestN && (fig ? words.length >= 1 : words.length >= 3 && name)) { best = x; bestN = shared.length; }
  });
  return best;
}

// the reader's edition of today's newsletter: the stories of their subjects (js/news.js › _nlMine)
function _nhProfile(E) { return E && E.profiles && Object.keys(E.profiles).length ? _nlMine(E) : null; }

async function renderNewsHome() {
  const host = document.getElementById('nh'); if (!host || typeof newsData === 'undefined' || !newsData) return;
  if (_nlData === undefined) { try { const r = await fetch(DATA_BASE + 'newsletter.json?t=' + Date.now()); _nlData = r.ok ? await r.json() : null; } catch (_) { _nlData = null; } }
  if (_nlMe === undefined && typeof _nlLoadMe === 'function') await _nlLoadMe();
  const E = _nlData || {}, pref = _nhPrefs(), en = window.PKI18n && PKI18n.lang === 'en', L = a => Array.isArray(a) ? (en ? a[1] : a[0]) : (a || '');
  const items = newsData || [], byLink = l => items.find(i => i.link === l), seen = new Set(), kw = _newsKw();
  const prof = _nhProfile(E);
  // ── the lead: the admin's pick, else the reader's first story, else the most important article ──
  const pin = [...(_newsPins || [])].map(byLink).find(Boolean);
  const st = ((prof && prof.stories) || []).filter(s => s && s.title);
  // a text always follows the lead's title: the story's summary, else the essentials' line on it, else the outlet's
  // extract, else who covers it; without a pick, the first story that has a text leads
  const dig = ((E.digest && (E.digest.items || E.digest)) || []);
  const textOf = s => { if (!s) return ''; const it = byLink(s.link), d = Array.isArray(dig) ? dig.find(x => x && x.link === s.link) : null;
    return (en && s.what_en) || s.what || (d && ((en && d.text_en) || d.text)) || _nhSnip(it && it.snippet, s.title) || ''; };
  // a story one can read leads: it has a text, and its article is free or has a free equivalent
  const readable = s => { const it = byLink(s.link); return !_NEWS_PAID.test(((s.sources || [])[0] || '') + ' ' + (it ? it.source : '')) || (s.free || (it && it.free) || []).length; };
  let lead = pin ? { title: pin.title, link: pin.link, what: (_newsPinNotes || {})[pin.link] || '', tags: pin.topics || pin.tags, sources: [pin.source] } : (st.find(s => textOf(s) && !s.ctx && readable(s)) || st.find(s => textOf(s) && readable(s)) || st.find(s => textOf(s)) || st[0]);
  if (!lead && items[0]) lead = { title: items[0].title, link: items[0].link, tags: items[0].topics || items[0].tags, sources: [items[0].source] };
  // (owner, decision D8, 10 Dec. 2026) the French site leads in French: a title in English gives way to a French outlet
  // covering the same story (one grouped with it, else a French title of the last two days naming the same things),
  // never a noai outlet; failing that the original title stays, marked « EN » (« FR » on the English site)
  let leadLang = '';
  if (lead) {
    const tl = _nhLang(lead.title);
    if (!en && tl === 'en' && !(pin && pin.link === lead.link)) {   // an editor's pick stays as chosen, marked
      const fr = _nhFrenchTwin(lead, byLink(lead.link), items);
      if (fr) lead = Object.assign({}, lead, { title: fr.title, link: fr.link, sources: [fr.source] });
      else leadLang = 'en';
    } else if (!en && tl === 'en') leadLang = 'en';
    else if (en && tl === 'fr') leadLang = 'fr';
  }
  const leadItem = lead && byLink(lead.link);
  if (lead) seen.add(lead.link);
  let leadWhat = lead ? textOf(lead) : '';
  if (lead && !leadWhat) {
    const outlets = [...new Set([(lead.sources || [])[0] || (leadItem && leadItem.source)].concat(((leadItem && leadItem.other_sources) || []).map(o => o.source)).filter(Boolean))];
    leadWhat = outlets.length > 1 ? _newsT(`Un sujet suivi par ${outlets.length} médias : ${outlets.slice(0, 4).join(', ')}.`, `A story covered by ${outlets.length} outlets: ${outlets.slice(0, 4).join(', ')}.`)
      : _newsT(`Publié par ${outlets[0] || 'la source'}${leadItem ? ' le ' + _newsDay(leadItem.date) : ''}`.replace(/\.?$/, '.') + ' Lire l’article pour le détail.', `Published by ${outlets[0] || 'the source'}${leadItem ? ' on ' + _newsDay(leadItem.date) : ''}`.replace(/\.?$/, '.') + ' Read the article for the details.');
  }
  const th = tags => { const t = _NL_TH.find(x => (tags || []).includes(x[0])); return t ? _newsT(t[1], t[2]) : ''; };
  const leadH = lead ? `<section class="nh-lead"><span class="nh-k nh-k-lead">${pin && pin.link === lead.link ? _newsT('À la une · choisi par la rédaction', 'Top story · editor’s pick') : _newsT('À la une', 'Top story')}${th(lead.tags) ? ' · ' + _newsEsc(th(lead.tags)) : ''}</span>
    <h2>${_nhA(lead.link, _newsEsc(lead.title))}${leadLang ? ` <span class="nh-lang" translate="no" title="${_newsT(leadLang === 'en' ? 'Titre en anglais, tel que publié' : 'Titre en français, tel que publié', leadLang === 'en' ? 'Title in English, as published' : 'Title in French, as published')}">${leadLang.toUpperCase()}</span>` : ''}</h2>${lead.what || lead.for_you
      ? `<p class="nh-ret"><b>${_newsT('À retenir.', 'Takeaway.')}</b> ${_newsEsc(_newsKeep(lead, en))}</p>`
      : leadWhat ? `<p class="nh-chapo">${_newsEsc(leadWhat)}</p>` : ''}
    <span class="nh-src">${_newsEsc((lead.sources || []).slice(0, 2).join(' · '))}${leadItem ? ' · ' + _nhAgo(leadItem.date) : ''} · ${_nhA(lead.link, _newsT('Lire l’article', 'Read the article'), 'nh-read')}${_newsPinBtn({ link: lead.link })}${_newsPinNoteBtn({ link: lead.link })}</span>
    ${_newsFree(leadItem || lead)}</section>` : '';
  // ── the essentials: the reader's other stories of the day ──
  let ess = st.filter(s => !seen.has(s.link)).slice(0, 5);
  // always five: the edition's stories first, then the most important articles of the last 48 h (papers aside)
  if (ess.length < 5) ess = ess.concat(items.filter(i => !seen.has(i.link) && !ess.some(s => s.link === i.link) && Date.now() - i.date < 48 * 36e5 && !(i.tags || []).includes('research'))
    .sort((a, b) => ((b.impact || 0) - 0.35 * (Date.now() - b.date) / 864e5) - ((a.impact || 0) - 0.35 * (Date.now() - a.date) / 864e5))
    .slice(0, 5 - ess.length).map(i => ({ title: i.title, link: i.link, sources: [i.source] })));
  ess.forEach(s => seen.add(s.link));
  const essH = ess.length ? `<section class="nh-ess"><div class="nh-k">${_newsT('L’essentiel du jour', 'Today’s essentials')}${prof && (prof.interests || []).length ? ` <span class="nh-prof">· ${_newsT('selon vos sujets', 'from your subjects')}</span>` : ''}</div>
    <ol>${ess.map(s => `<li><span>${_nhA(s.link, _newsEsc(s.title))} <span class="nh-src">· ${_newsEsc((s.sources || [])[0] || '')}</span></span></li>`).join('')}</ol></section>` : '';
  // ── the sections, in the reader's order; one article appears once, in its first section ──
  const now = Date.now(), fresh = i => now - i.date < ((i.tags || []).includes('research') ? 45 : 7) * 864e5;   // papers: the last 45 days
  const score = i => (i.impact || 0) - 0.35 * (now - i.date) / 864e5 + (pref.france && _newsIsFr(i) ? 1.2 : 0);
  const pick = (pred, n) => { const out = items.filter(i => !seen.has(i.link) && fresh(i) && pred(i)).sort((a, b) => score(b) - score(a)).slice(0, n); out.forEach(i => seen.add(i.link)); return out; };
  const rubDef = id => NH_RUBS.find(r => r.id === id) || (pref.custom || []).find(c => c.id === id);
  const rubs = (pref.rubs || []).map(rubDef).filter(Boolean).filter(r => !r.mine || kw.length);
  // a short summary under each title: the newsletter's when the article is in an edition, else the essentials' line,
  // else the outlet's own extract (not when it only repeats the title)
  const allSt = Object.values(E.profiles || {}).flatMap(p => p.stories || []);
  const sumOf = i => { const s = allSt.find(x => x.link === i.link && x.what && !x.ctx); return s ? textOf(s) : textOf({ link: i.link, title: i.title }); };
  // two sections side by side take the same number of rows (the taller one's), so the next pair starts level and the
  // green section titles line up across the two columns; in one column the spare rows are empty and take no height
  const _nhAlign = h => { const re = /(class="nh-sec[^"]*" style="grid-row: span )(\d+)"/g, sp = [...h.matchAll(re)].map(m => +m[2]); let k = 0;
    return h.replace(re, (m, pre) => { const p = k - k % 2; k++; return pre + Math.max(sp[p], sp[p + 1] || 0) + '"'; }); };
  const secH = rubs.map(r => {
    const isR = i => (i.tags || []).includes('research');
    const base = r.mine ? i => _newsMine(i, kw) : r.intl ? i => !_newsIsFr(i) : r.f ? i => _nhMatch(i, r.f) : r.research ? isR : i => _newsSubj(i).some(t => r.topics.includes(t));
    const hasSup = rubs.some(x => x.id === 'support');
    const pred = r.research ? base : r.id === 'renewables' && hasSup ? i => !isR(i) && base(i) && !_newsSubj(i).includes('support')   // support texts go to their own section
      : i => !isR(i) && base(i);   // papers only in their own section
    const its = pick(pred, 4); if (!its.length && !r.mine) return '';
    // (owner, 1 Dec. 2026) « My keywords » carries its keywords: each one can be removed, others added, where the articles are read
    const kwH = r.mine ? `<div class="nh-kw">${kw.map(k => `<span class="nh-kw-c">${_newsEsc(k)}<button type="button" data-kw-rm="${_newsEsc(k)}" aria-label="${_newsT('Retirer', 'Remove')} ${_newsEsc(k)}">×</button></span>`).join('')}<form class="nh-kw-add"><input type="text" placeholder="${_newsT('+ ajouter un mot-clé', '+ add a keyword')}" aria-label="${_newsT('Ajouter un mot-clé', 'Add a keyword')}"></form></div>` : '';
    const noneH = r.mine && !its.length ? `<p class="nh-it-s">${_newsT('Aucun article récent ne cite ces mots-clés.', 'No recent article mentions these keywords.')}</p>` : '';
    return `<section class="nh-sec" style="grid-row: span ${its.length + 1 + (r.mine && !its.length ? 1 : 0)}"><h3><button type="button" class="nh-sec-t" data-rub="${_newsEsc(r.id)}" title="${_newsT('Voir tout le fil de cette rubrique', 'See the whole feed of this section')}">${_newsEsc(r.label || _newsT(r.fr, r.en))} <span aria-hidden="true">→</span></button>${kwH}</h3>${noneH}
      ${its.map(i => { const sum = sumOf(i); return `<div class="nh-it${sum ? '' : ' nosum'}">${_nhA(i.link, `<span class="nh-it-t" title="${_newsEsc(i.title)}">${_newsEsc(i.title)}</span>`)}${sum ? `<p class="nh-it-s">${_newsEsc(sum)}</p>` : ''}<span class="nh-it-m"><span class="nh-src" title="${_newsEsc(i.source)}"><span class="nh-src-d">${_nhAgo(i.date)} · </span><span class="nh-src-n">${_newsEsc(i.source)}</span></span>${_newsPills(i)}${_newsPinBtn(i)}</span>${_newsFree(i, 'news-free-row')}</div>`; }).join('')}</section>`;
  }).join('');
  // (owner, note 229) beside the last section when it stands alone: follow a subject, with one or several keywords (the
  // site's own keyword list, kept on the account when signed in, else in this browser)
  const nSec = (secH.match(/class="nh-sec"/g) || []).length;
  const SUGG = en ? ['PPA', 'batteries', 'nuclear', 'negative prices', 'hydrogen', 'capacity mechanism', 'offshore wind', 'CfD'] : ['PPA', 'batteries', 'nucléaire', 'prix négatifs', 'hydrogène', 'mécanisme de capacité', 'éolien en mer', 'CfD'];
  const followH = nSec % 2 ? `<section class="nh-sec nh-follow" style="grid-row: span 5"><h3>${_newsT('Suivre un sujet', 'Follow a subject')}</h3>
      <p class="nh-it-s">${_newsT('Un ou plusieurs mots-clés, séparés par des virgules : les articles qui les citent forment la rubrique « Mes sujets » et sont signalés dans le fil.', 'One or more keywords, separated by commas: the articles that mention them make up the « My subjects » section and are flagged in the feed.')}</p>
      <form class="nh-follow-f"><input type="text" id="nh-follow-in" value="${_newsEsc(kw.join(', '))}" placeholder="${_newsT('ex. PPA, batteries, Flamanville', 'e.g. PPA, batteries, Flamanville')}" aria-label="${_newsT('Mots-clés', 'Keywords')}"><button type="submit">${_newsT('Suivre', 'Follow')}</button></form>
      <div class="nh-follow-s">${SUGG.filter(x => !kw.includes(x.toLowerCase())).map(x => `<button type="button" data-kw="${_newsEsc(x)}">+ ${_newsEsc(x)}</button>`).join('')}</div></section>` : '';
  // ── the latest, a teaser of the live feed ──
  const latest = items.filter(i => !seen.has(i.link) && !(i.tags || []).includes('research') && (!pref.france || _newsIsFr(i))).sort((a, b) => b.date - a.date).slice(0, 10);
  const contH = `<section class="nh-cont"><div class="nh-k">${_newsT('En continu', 'Live feed')}</div><div class="nh-rows">${latest.map(i => `<div class="nh-row"><span class="nh-h">${_nhClock(i.date)}</span><span>${_nhA(i.link, _newsEsc(i.title))} <span class="nh-src">· ${_newsEsc(i.source)}</span></span></div>`).join('')}</div>
    <button type="button" class="nh-more" data-rub="all">${_newsT('Tout le fil, avec recherche et filtres', 'The whole feed, with search and filters')} →</button></section>`;
  // ── the side column: markets, what not to miss, figure of the day; each block folds, the column hides. From 1440 px it
  //    stays in view while scrolling; below, the same blocks sit in a band under the brief (.nh-band, css/site.css) ──
  const blk = (id, title, body) => body ? `<section class="nh-blk${pref.closed[id] ? ' closed' : ''}" data-blk="${id}"><button type="button" class="nh-blk-h" aria-expanded="${!pref.closed[id]}"><span class="nh-k">${title}</span><span class="nh-chev" aria-hidden="true">▾</span></button><div class="nh-blk-b">${body}</div></section>` : '';
  const num = (v, d = 2) => v == null ? '–' : v.toLocaleString(en ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mkB = (E.markets || []).length ? `<table class="nh-mk">${E.markets.map(r => {
    const c = r.chg || 0, up = c > 0, dn = c < 0, red = r.hours ? dn : up, green = r.hours ? up : dn;
    const ch = r.hours ? (r.chg == null ? '' : !c ? '=' : (up ? '+' : '−') + num(Math.abs(c), 0) + ' h') : r.show === 'abs' ? (r.chg == null ? '' : (up ? '+' : dn ? '−' : '= ') + num(Math.abs(c), 1)) : r.pct == null ? '' : (up ? '+' : dn ? '−' : '') + num(Math.abs(r.pct), r.pct && Math.abs(r.pct) >= 100 ? 0 : 1) + ' %';
    return `<tr><td><a href="#${_newsEsc(r.page || 'today')}">${_newsEsc(L(r.label).replace(/ aujourd.hui$| today$/i, ''))}</a></td><td class="nh-v" title="${_newsEsc(r.unit || '')}">${num(r.value, r.hours ? 0 : 2)}${r.hours ? ' h' : ''}</td><td class="nh-c ${red ? 'up' : green ? 'dn' : ''}">${ch}</td></tr>`; }).join('')}</table><div class="nh-note">${_newsT('Variation : vs la veille pour le spot, vs la séance précédente pour les forwards et le gaz, vs la cotation précédente pour les garanties d’origine', 'Change: vs the day before for the spot, vs the previous session for forwards and gas, vs the previous quote for guarantees of origin')}. ${_newsT('Sources', 'Sources')} : ${_newsEsc([...new Set(E.markets.map(r => r.src).filter(Boolean))].join(', '))}</div>` : '';
  const today = _newsToday();
  const wk = (E.week_ahead || []).filter(w => w.date >= today).slice(0, 5);
  const consB = wk.length ? wk.map(w => { const n = _newsLeft(w.date), t = Array.isArray(w.title) ? L(w.title) : (en && w.title_en) || w.title;
    const lab = n === 0 ? _newsT('auj.', 'today') : n <= 14 ? 'J-' + n : _newsDay(w.date + 'T12:00:00Z');
    return `<div class="nh-due"><b class="${n <= 3 ? 'soon' : ''}">${lab}</b>${w.link ? _nhA(w.link, _newsEsc(t)) : `<span>${_newsEsc(t)}</span>`}</div>`; }).join('') +
    `<button type="button" class="nh-more" data-view="official">${_newsT('Toutes les consultations', 'All consultations')} →</button>` : '';
  const figB = E.figure ? `<div class="nh-fig"><b class="${E.figure.dir === 'dn' ? 'dn' : 'up'}">${_newsEsc(E.figure.value)}</b><p>${_newsEsc(en ? E.figure.text_en : E.figure.text)}</p></div>` : '';
  // (owner, note 230) the figure of the day first, at the top of the column
  const aside = [pref.aside.fig && blk('fig', _newsT('Le chiffre du jour', 'Figure of the day'), figB), pref.aside.mk && blk('mk', _newsT('Marchés ce matin', 'Markets this morning'), mkB), pref.aside.cons && blk('cons', _newsT('À ne pas rater', 'Not to miss'), consB)].filter(Boolean).join('');
  host.innerHTML = `<div class="nh-tools"><span class="nh-date">${(d => d.charAt(0).toUpperCase() + d.slice(1))(new Date().toLocaleDateString(en ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }))}</span>
      <button type="button" class="nh-btn" id="nh-perso">⚙ ${_newsT('Personnaliser', 'Customise')}</button>
      ${aside ? `<button type="button" class="nh-btn" id="nh-aside-t">${pref.asideOff ? _newsT('Afficher la colonne', 'Show the column') + ' ⇤' : _newsT('Masquer la colonne', 'Hide the column') + ' ⇥'}</button>` : ''}</div>
    <div class="nh-grid${pref.asideOff || !aside ? ' noaside' : ''}"><div class="nh-main">${(en && E.brief_en) || E.brief ? `<section class="nh-brief"><div class="nh-k">${_newsT('Le point du matin', 'The morning brief')}</div>${String((en && E.brief_en) || E.brief).split(/\n\s*\n/).map((x, k, a) => `<p>${_newsEsc(x)}${k === a.length - 1 ? ' ' : '</p>'}`).join('')}<a class="nh-brief-a" href="#today">${_newsT('Ce qui a bougé et pourquoi, marché par marché', 'What moved and why, market by market')} →</a></p>${(E.brief_links || []).length ? `<p class="nh-brief-src">${_newsT('À lire', 'Read')} : ${E.brief_links.map(x => _nhA(x.link, `${_newsEsc(x.source)}`)).join(' · ')}</p>` : ''}</section>` : ''}${aside && !pref.asideOff ? `<div class="nh-band">${aside}</div>` : ''}<div class="nh-top">${leadH}${essH}</div><div class="nh-secs">${_nhAlign(secH + followH)}</div>${contH}</div>${aside && !pref.asideOff ? `<aside class="nh-aside">${aside}</aside>` : ''}</div>`;
  _nhWire(host);
}
window.renderNewsHome = renderNewsHome;

function _nhWire(host) {
  // the keywords of « My keywords »: remove one, add others
  const save = list => (typeof _newsSaveKw === 'function' ? _newsSaveKw(list.join(', ')) : Promise.resolve()).then(() => renderNewsHome());
  host.querySelectorAll('[data-kw-rm]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); save(_newsKw().filter(k => k !== b.dataset.kwRm.toLowerCase())); }));
  host.querySelectorAll('.nh-kw-add').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); const v = f.querySelector('input').value.split(',').map(x => x.trim()).filter(Boolean); if (v.length) save(_newsKw().concat(v)); }));
  const ff = host.querySelector('.nh-follow-f');
  if (ff) {
    const inp = host.querySelector('#nh-follow-in');
    ff.addEventListener('submit', e => { e.preventDefault(); if (typeof _newsSaveKw === 'function') _newsSaveKw(inp.value).then(() => renderNewsHome()); });
    host.querySelectorAll('[data-kw]').forEach(b => b.addEventListener('click', () => { inp.value = [inp.value, b.dataset.kw].filter(x => x && x.trim()).join(', '); b.remove(); inp.focus(); }));
  }
  host.querySelectorAll('.nh-blk-h').forEach(b => b.addEventListener('click', () => {
    const sec = b.closest('.nh-blk'), id = sec.dataset.blk, p = _nhPrefs(); p.closed[id] = !p.closed[id]; _nhSave(p);
    sec.classList.toggle('closed', !!p.closed[id]); b.setAttribute('aria-expanded', String(!p.closed[id])); }));
  const at = host.querySelector('#nh-aside-t'); if (at) at.addEventListener('click', () => { const p = _nhPrefs(); p.asideOff = !p.asideOff; _nhSave(p); renderNewsHome(); });
  const pe = host.querySelector('#nh-perso'); if (pe) pe.addEventListener('click', _nhCustomise);
  host.querySelectorAll('[data-rub]').forEach(b => b.addEventListener('click', () => _nhOpenFeed(b.dataset.rub)));
  host.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { newsSetView(b.dataset.view); window.scrollTo({ top: 0 }); }));
}

// does an article match a section saved from the feed's filters?
function _nhMatch(i, f) {
  if (f.tag && f.tag !== 'all' && !(f.tag === 'mine' ? _newsMine(i, _newsKw()) : _NEWS_TOPICS.includes(f.tag) ? _newsSubj(i).includes(f.tag) : (i.tags || []).includes(f.tag))) return false;
  if (f.q && !(i.title + ' ' + i.snippet + ' ' + i.source).toLowerCase().includes(f.q)) return false;
  if (f.src && i.source !== f.src) return false;
  if (f.cty && !_newsCtyMatch(i, f.cty, !!f.strict, f.eu !== false)) return false;   // older sections (no strict): the loose rule
  if (f.fr && !f.cty && !_newsIsFr(i)) return false;
  return true;
}

// the live feed, filtered on a section of the home page (or on a saved filter)
function _nhOpenFeed(id) {
  const p = _nhPrefs(), r = NH_RUBS.find(x => x.id === id) || (p.custom || []).find(c => c.id === id);
  _nfResetAll(true);
  if (r && r.f) {
    const f = r.f, set = (k, v) => { const el = document.getElementById(k); if (el) el.value = v || ''; };
    set('news-search', f.q); set('news-src', f.src); set('news-per', f.per);
    _newsSetCty(f.cty || (f.fr ? 'FR' : ''));   // the country at the top of the feed: the section's own
    if (f.cty && f.strict != null) { _newsLS('pk-news-strict', f.strict ? '1' : '0'); _newsLS('pk-news-eu', f.eu === false ? '0' : '1'); }
    _nfFilter(f.tag || 'all');
  } else if (r && r.intl) {
    _newsSetCty('');   // every country
    _nfFilter('intl');      // Europe and international: the articles that are not about France
  } else _nfFilter(r && r.tag ? r.tag : 'all');
  newsSetView('feed');
  window.scrollTo({ top: 0 });
}
function _nfFilter(tag) {
  document.querySelectorAll('.news-sec-chip').forEach(x => x.remove());
  const b = document.querySelector(`.news-filters .filter-btn[data-tag="${tag}"]`);
  if (b || tag === 'all') { const a = b || document.querySelector('.news-filters .filter-btn[data-tag="all"]'); if (a) filterNews(a.dataset.tag, a); return; }
  // a section without its own button in the feed (Renewable support, Research, Europe and international): the feed still
  // shows that section only, not everything (user test, 25 Nov. 2026)
  newsFilter = tag; _newsSectionTags = null;
  document.querySelectorAll('.news-filters .filter-btn').forEach(x => x.classList.remove('active'));
  // the section shown as an active chip at the head of the filters, so the reader sees what the feed holds
  const host = document.querySelector('.news-filters'), r = NH_RUBS.find(x => x.tag === tag || (tag === 'intl' && x.intl));
  if (host && r) {
    host.querySelectorAll('.news-sec-chip').forEach(x => x.remove());
    const c = document.createElement('button'); c.type = 'button'; c.className = 'filter-btn active news-sec-chip';
    c.textContent = _newsT(r.fr, r.en) + ' ✕'; c.title = _newsT('Revenir à tout le fil', 'Back to the whole feed');
    c.addEventListener('click', () => { c.remove(); _nfFilter('all'); });
    host.insertBefore(c, host.firstChild);
  }
  renderNews(newsData);
}

// ── the « Customise » panel: the newsletter profile, the sections and their order, France first, the side column ──
function _nhCustomise() {
  const p = _nhPrefs();
  const signed = !!(window.PKAccount && PKAccount.user);
  let ints = _nlInterests().interests.slice();
  const all = NH_RUBS.map(r => r.id).concat((p.custom || []).map(c => c.id)), order = p.rubs.concat(all.filter(x => !p.rubs.includes(x)));
  const name = id => { const r = NH_RUBS.find(x => x.id === id) || (p.custom || []).find(c => c.id === id); return r ? (r.label || _newsT(r.fr, r.en)) : id; };
  // the newsletter by e-mail (public.news_profile, signed in only): which editions, and to which address
  let mailD = !!(_nlMe && _nlMe.daily), mailW = !!(_nlMe && _nlMe.weekly), mailTo = (_nlMe && _nlMe.email_to) || '';
  const acct = (window.PKAccount && PKAccount.user && PKAccount.user.email) || '';
  // the keywords box (its input is wired by js/news.js) comes into the panel and goes back to its holder when it closes
  const mine = document.querySelector('.news-mine');
  const back = () => { const home = document.getElementById('news-kw-home'); if (mine && home) home.appendChild(mine); };
  const ov = document.createElement('div'); ov.className = 'nh-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', _newsT('Personnaliser ma Veille', 'Customise my News'));
  const draw = () => {
    ov.innerHTML = `<div class="nh-panel"><div class="nh-ph"><b>${_newsT('Personnaliser ma Veille', 'Customise my News')}</b><button type="button" class="nh-x" aria-label="${_newsT('Fermer', 'Close')}">✕</button></div>
      <p class="nh-note">${signed ? _newsT('Vos sujets et la priorité France sont ceux de votre newsletter : les changer ici les change aussi pour le mail.', 'Your subjects and France first are those of your newsletter: changing them here changes the e-mail too.') : _newsT('Connectez-vous pour retrouver ces choix partout et dans votre newsletter. Sans compte, ils restent dans ce navigateur.', 'Sign in to keep these choices everywhere and in your newsletter. Without an account, they stay in this browser.')}</p>
      <div class="nh-k">${_newsT('Mes sujets', 'My subjects')}</div>
      ${PK_INTERESTS.map(([gf, ge, list]) => `<div class="nh-g">${_newsT(gf, ge)}</div><div class="nh-chips">${list.map(([k, fr, en]) => `<button type="button" class="nh-chip${ints.includes(k) ? ' on' : ''}" data-int="${k}">${ints.includes(k) ? '✓ ' : ''}${_newsT(fr, en)}</button>`).join('')}</div>`).join('')}
      <div class="nh-k">${_newsT('Mes mots-clés', 'My keywords')}</div><div id="nh-kw-slot"></div>
      ${signed ? `<div class="nh-k">${_newsT('Recevoir par e-mail', 'Receive by e-mail')}</div>
      <label class="nh-cb"><input type="checkbox" id="nh-md"${mailD ? ' checked' : ''}> 7 O’Klock ${_newsT('(du lundi au vendredi, 7 h)', '(Monday to Friday, 7:00)')}</label>
      <label class="nh-cb"><input type="checkbox" id="nh-mw"${mailW ? ' checked' : ''}> PowerBrunch ${_newsT('(le lundi, 10 h)', '(Monday, 10:00)')}</label>
      <label class="nh-to"><span>${_newsT('Adresse de réception', 'Delivery address')}</span><input type="email" id="nh-to" class="fuel-select" maxlength="200" value="${_newsEsc(mailTo)}" placeholder="${_newsEsc(acct)}"><small>${_newsT('Vide : l’adresse de votre compte', 'Empty: your account’s address')}</small></label>` : ''}
      <div class="nh-k">${_newsT('Rubriques de ma page À la une', 'Sections of my Top stories page')}</div>
      <div class="nh-rl">${order.map((id, k) => { const on = p.rubs.includes(id), cus = (p.custom || []).some(c => c.id === id);
        return `<div class="nh-r${on ? ' on' : ''}"><label><input type="checkbox" data-rshow="${_newsEsc(id)}"${on ? ' checked' : ''}> ${_newsEsc(name(id))}</label><span>
          <button type="button" class="nh-mv" data-mv="${k}" data-d="-1" aria-label="${_newsT('Monter', 'Move up')}"${k ? '' : ' disabled'}>▲</button><button type="button" class="nh-mv" data-mv="${k}" data-d="1" aria-label="${_newsT('Descendre', 'Move down')}"${k < order.length - 1 ? '' : ' disabled'}>▼</button>${cus ? `<button type="button" class="nh-mv" data-del="${_newsEsc(id)}" aria-label="${_newsT('Supprimer', 'Delete')}">✕</button>` : ''}</span></div>`; }).join('')}</div>
      <p class="nh-note">${_newsT('Pour ajouter une rubrique : dans En continu, choisissez vos filtres puis « ☆ Ajouter à ma page d’accueil ». « Mes mots-clés » apparaît quand vous en avez saisi (En continu › Outils).', 'To add a section: in the Live feed, choose your filters, then « ☆ Add to my home page ». « My keywords » shows once you have typed some (Live feed › Tools).')}</p>
      <div class="nh-k">${_newsT('Priorité', 'Priority')}</div>
      <label class="nh-cb"><input type="checkbox" id="nh-fr"${p.france ? ' checked' : ''}> ${_newsT('La France d’abord', 'France first')}</label>
      <div class="nh-k">${_newsT('Colonne de droite', 'Side column')}</div>
      ${[['mk', _newsT('Marchés ce matin', 'Markets this morning')], ['cons', _newsT('À ne pas rater', 'Not to miss')], ['fig', _newsT('Le chiffre du jour', 'Figure of the day')]].map(([k, l]) => `<label class="nh-cb"><input type="checkbox" data-aside="${k}"${p.aside[k] ? ' checked' : ''}> ${l}</label>`).join('')}
      <div class="nh-pf"><span class="news-add-msg" id="nh-msg"></span><button type="button" class="pk-btn-ghost" id="nh-cancel">${_newsT('Annuler', 'Cancel')}</button><button type="button" class="nh-save" id="nh-ok">${_newsT('Enregistrer', 'Save')}</button></div></div>`;
    const slot = ov.querySelector('#nh-kw-slot'); if (slot && mine) slot.appendChild(mine);
    ov.querySelectorAll('[data-int]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.int; ints = ints.includes(k) ? ints.filter(x => x !== k) : ints.concat(k); draw(); }));
    ov.querySelectorAll('[data-rshow]').forEach(c => c.addEventListener('change', () => { const id = c.dataset.rshow; p.rubs = c.checked ? order.filter(x => x === id || p.rubs.includes(x)) : p.rubs.filter(x => x !== id); draw(); }));
    ov.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', () => { const k = +b.dataset.mv, j = k + +b.dataset.d; [order[k], order[j]] = [order[j], order[k]]; p.rubs = order.filter(x => p.rubs.includes(x)); draw(); }));
    ov.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.del; p.custom = p.custom.filter(c => c.id !== id); p.rubs = p.rubs.filter(x => x !== id); order.splice(order.indexOf(id), 1); draw(); }));
    const fr = ov.querySelector('#nh-fr'); fr.addEventListener('change', () => { p.france = fr.checked; });
    const md = ov.querySelector('#nh-md'), mw = ov.querySelector('#nh-mw'), mt = ov.querySelector('#nh-to');
    if (md) md.addEventListener('change', () => { mailD = md.checked; });
    if (mw) mw.addEventListener('change', () => { mailW = mw.checked; });
    if (mt) mt.addEventListener('input', () => { mailTo = mt.value.trim(); });
    ov.querySelectorAll('[data-aside]').forEach(c => c.addEventListener('change', () => { p.aside[c.dataset.aside] = c.checked; }));
    // the keywords are kept as they are typed (js/news.js): the page shows them whichever way the panel closes
    const close = () => { back(); ov.remove(); document.removeEventListener('keydown', esc); renderNewsHome(); };
    ov.querySelector('.nh-x').addEventListener('click', close); ov.querySelector('#nh-cancel').addEventListener('click', close);
    ov.querySelector('#nh-ok').addEventListener('click', async () => {
      const msg = ov.querySelector('#nh-msg');
      if (mailTo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mailTo)) { msg.textContent = _newsT('Adresse e-mail invalide.', 'Invalid e-mail address.'); msg.className = 'news-add-msg ko'; return; }
      _nhSave(p);
      try { localStorage.setItem('pk-nl-interests', JSON.stringify({ interests: ints, france: p.france })); } catch (_) {}
      if (signed && typeof _nlSave === 'function') {
        await _nlSave({ interests: ints, france: p.france, daily: mailD, weekly: mailW, email_to: mailTo || null }, msg);
        if (/ko/.test(msg.className)) return;   // not saved: the panel stays open with the reason
      }
      close();
    });
  };
  const esc = e => { if (e.key === 'Escape') { back(); ov.remove(); document.removeEventListener('keydown', esc); renderNewsHome(); } };
  document.addEventListener('keydown', esc);
  ov.addEventListener('click', e => { if (e.target === ov) { back(); ov.remove(); document.removeEventListener('keydown', esc); } });
  draw(); document.body.appendChild(ov);
  const first = ov.querySelector('.nh-x'); if (first) first.focus();
}

// ── the live feed's bar: the filters panel, the active filters as removable labels, « add to my home page » ──
const _nfVal = id => ((document.getElementById(id) || {}).value || '');
const _nfChk = id => !!(document.getElementById(id) || {}).checked;
function _nfTokens(n) {
  const host = document.getElementById('nf-tokens'); if (!host) return;
  const toks = [], tagBtn = document.querySelector(`.news-filters .filter-btn[data-tag="${newsFilter}"]`);
  if (newsFilter && newsFilter !== 'all') toks.push(['tag', tagBtn ? tagBtn.textContent.trim() : newsFilter]);
  if (_nfVal('news-search').trim()) toks.push(['q', '« ' + _nfVal('news-search').trim() + ' »']);
  const sel = id => { const el = document.getElementById(id); return el && el.value ? el.options[el.selectedIndex].text.replace(/ \(\d+\)$/, '') : ''; };
  if (_nfVal('news-per')) toks.push(['per', sel('news-per')]);
  // the country is shown at the top of the feed (#nf-cty), not as a label here
  if (_nfVal('news-src')) toks.push(['src', sel('news-src')]);
  if (_nfChk('news-offonly')) toks.push(['off', _newsT('Textes officiels', 'Official texts')]);
  if (_nfChk('news-freeonly')) toks.push(['free', _newsT('Accès libre', 'Free to read')]);
  host.innerHTML = toks.map(([k, l]) => `<button type="button" class="nf-tok" data-tok="${k}" title="${_newsT('Retirer ce filtre', 'Remove this filter')}">${_newsEsc(l)} ✕</button>`).join('');
  const cnt = ['per', 'src', 'off', 'free'].filter(k => toks.some(t => t[0] === k)).length, b = document.getElementById('nf-n');
  if (b) { b.hidden = !cnt; b.textContent = cnt; }
}
function _nfResetAll(quiet) {
  ['news-search', 'news-per', 'news-src'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['news-offonly', 'news-freeonly'].forEach(id => { const el = document.getElementById(id); if (el) el.checked = false; });
  if (!quiet) _nfFilter('all');
}
document.addEventListener('click', e => {
  const tok = e.target.closest && e.target.closest('[data-tok]');
  if (tok) {
    const k = tok.dataset.tok, clr = id => { const el = document.getElementById(id); if (el) { if (el.type === 'checkbox') el.checked = false; else el.value = ''; } };
    if (k === 'tag') _nfFilter('all'); else if (k === 'q') clr('news-search'); else if (k === 'per') clr('news-per'); else if (k === 'src') clr('news-src');
    else if (k === 'off') clr('news-offonly'); else if (k === 'free') clr('news-freeonly');
    renderNews(newsData); return;
  }
  const fb = e.target.closest && e.target.closest('#nf-fbtn');
  const pop = document.getElementById('nf-pop');
  if (fb && pop) { pop.hidden = !pop.hidden; fb.setAttribute('aria-expanded', String(!pop.hidden)); return; }
  if (e.target.closest && e.target.closest('#nf-done') && pop) { pop.hidden = true; document.getElementById('nf-fbtn').setAttribute('aria-expanded', 'false'); return; }
  if (e.target.closest && e.target.closest('#nf-reset')) { _nfResetAll(); return; }
  if (pop && !pop.hidden && !(e.target.closest && e.target.closest('#nf-pop'))) { pop.hidden = true; const f = document.getElementById('nf-fbtn'); if (f) f.setAttribute('aria-expanded', 'false'); }
  if (e.target.closest && e.target.closest('#nf-save')) {
    const tagBtn = document.querySelector(`.news-filters .filter-btn[data-tag="${newsFilter}"]`);
    const f = { tag: newsFilter, q: _nfVal('news-search').trim().toLowerCase(), src: _nfVal('news-src'), cty: _newsCty(), strict: _newsStrict(), eu: _newsEU(), per: _nfVal('news-per') };
    const label = [newsFilter !== 'all' && tagBtn ? tagBtn.textContent.trim() : '', f.q ? '« ' + f.q + ' »' : '', f.src].filter(Boolean).join(' · ') || _newsT('Mon fil', 'My feed');
    const p = _nhPrefs(), id = 'c' + Date.now(); p.custom = (p.custom || []).concat({ id, label, f }); p.rubs = [id].concat(p.rubs); _nhSave(p);
    const b = e.target.closest('#nf-save'), old = b.textContent; b.textContent = '✓ ' + _newsT('Ajouté à votre page À la une', 'Added to your Top stories page');
    setTimeout(() => { b.textContent = old; }, 2600);
  }
}, false);
// « +n » beside the pills (inside a link) unfolds the other subjects, each then clickable
const _nfMore = e => {
  const b = e.target.closest && e.target.closest('.nf-pmore'); if (!b || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault(); e.stopPropagation();
  const box = b.closest('.nf-pills'); box.classList.add('open'); b.setAttribute('aria-expanded', 'true');
  const first = box.querySelector('.nf-extra'); if (first) first.focus();
};
document.addEventListener('click', _nfMore, true);
document.addEventListener('keydown', _nfMore, true);
// a subject pill (inside a link) filters the feed on its subject
const _nfPill = e => {
  const b = e.target.closest && e.target.closest('[data-ftag]'); if (!b || (e.type === 'keydown' && e.key !== 'Enter')) return;
  e.preventDefault(); e.stopPropagation();
  _nhOpenFeed(NH_RUBS.find(r => r.tag === b.dataset.ftag) ? NH_RUBS.find(r => r.tag === b.dataset.ftag).id : null);
  _nfFilter(b.dataset.ftag);
};
document.addEventListener('click', _nfPill, true);
document.addEventListener('keydown', _nfPill, true);
