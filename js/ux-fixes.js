// ════════════════════════════════════════════════════════════════════
// UX AND ACCESSIBILITY FIXES shared by every page (UX audit 2, lot B).
//   · view tabs announced as tabs (role="tab", aria-selected), whatever
//     module draws them (WCAG 4.1.2);
//   · tables that scroll sideways reachable with the keyboard (WCAG 2.1.1);
//   · fields without a visible label given a name (WCAG 4.1.2);
//   · one colour rule for a price change: up = red (dearer for the buyer),
//     down = green, the ticker included;
//   · phone: one-line top bar, no scrolling ticker; vote buttons 28 px;
//   · contrast of a few inline colours (nuclear purple, links in the brief).
// Runs when the site opens, when a page is shown and when a view tab is clicked.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  function tabs(root) {
    root.querySelectorAll('[role="tablist"]').forEach(list => {
      list.querySelectorAll(':scope > .tab-btn, :scope > button').forEach(b => {
        if (b.getAttribute('role') !== 'tab') b.setAttribute('role', 'tab');
        const on = b.classList.contains('active') ? 'true' : 'false';
        if (b.getAttribute('aria-selected') !== on) b.setAttribute('aria-selected', on);
      });
    });
  }

  const titleNear = el => {
    const box = el.closest('.chart-container, .table-wrap, .hist-section, .fuel-card, .pkd-item');
    const t = box && box.querySelector('.table-title, .chart-title, .hist-section-title, .pkd-title');
    return t ? t.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) : 'Table';
  };
  function scrollers(root) {
    root.querySelectorAll('.page.active [style*="overflow-x:auto"], .page.active [style*="overflow-x: auto"], .page.active .table-wrap').forEach(el => {
      if (el.hasAttribute('tabindex') || el.scrollWidth <= el.clientWidth + 1) return;
      if (el.querySelector('a, button, input, select, textarea, [tabindex]')) return;   // already reachable
      el.setAttribute('tabindex', '0'); el.setAttribute('role', 'region');
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', titleNear(el));
    });
  }

  const NAMES = { 'gm-date-picker-input': 'Date', 'pp-fan-unit': 'Unit' };
  function names(root) {
    Object.entries(NAMES).forEach(([id, n]) => { const e = document.getElementById(id); if (e && !e.getAttribute('aria-label')) e.setAttribute('aria-label', n); });
    // the page on screen only: going through every field of the site at each page cost ~40 ms (profiler)
    const scope = document.querySelector('.page.active') || document.getElementById('page-mydash') || root;
    scope.querySelectorAll('select:not([aria-label]):not([aria-labelledby]), input:not([type=hidden]):not([aria-label]):not([aria-labelledby])').forEach(e => {
      if (e.labels && e.labels.length) return;
      const n = e.getAttribute('title') || e.getAttribute('placeholder') || (e.dataset && e.dataset.label);
      if (n) e.setAttribute('aria-label', n);
    });
  }

  // run at fixed moments (not on every change of the page: measuring scroll widths on each change slowed phones down)
  const run = () => { try { tabs(document); names(document); scrollers(document); } catch (_) {} };
  const soon = () => [300, 1500, 4000].forEach(t => setTimeout(run, t));
  document.addEventListener('DOMContentLoaded', run);
  window.addEventListener('load', () => {
    soon();
    PK.onPage('*', soon);
    ['switchDashboard'].forEach(name => {
      const inner = window[name];
      if (typeof inner === 'function') window[name] = function () { const r = inner.apply(this, arguments); soon(); return r; };
    });
  });
  // a view tab clicked: its tab list says which one is selected
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.tab-btn, [role="tablist"] > button')) setTimeout(() => { tabs(document); scrollers(document); }, 50); });

  // ── long notes under charts (CLAUDE.md: one line, the rest folded): a note longer than two phone lines keeps its
  //    first sentence(s) in sight, up to 60 characters, and the rest goes into a folded « Method and sources » block
  //    (the site's details.pk-howto). Done after js/i18n.js has translated the note, so the French is matched whole;
  //    a note drawn again by its module is folded again.
  const NOTE = '.fuel-note, .pkf-note, .nh-note, .status-note, .sp-note, .boa-note, .cmp-note';
  // the PPA pricer, the carbon page and the section overviews keep their own notes; messages and notes holding
  // controls or blocks are left whole
  const NOFOLD = '#page-ppapricer, #page-carbonintensity, [id^="page-pkb-"], #page-pkhome, .pp-clamp, .kpi-card, details, [data-pk-nofold], #neg-board-none';
  const LEAD = /^[\s\S]{2,60}?[.!?](?=\s+[A-ZÀ-ÖØ-Þ«“"(])/;
  function fold(n) {
    if (!n.isConnected || n.querySelector(':scope > details.pk-meth') || n.closest(NOFOLD) || n.querySelector('button, input, select, textarea, canvas, table, ul, ol, div, p, .spinner')) return;
    const fr = !!(window.PKI18n && PKI18n.lang !== 'en');
    if (fr) { if (!PKI18n.ready) return; PKI18n.walk(n); }
    const txt = n.textContent;
    if (txt.replace(/\s+/g, ' ').trim().length <= 90) return;
    // the lead: as many first sentences as fit in 60 characters, cut in a text node of the note itself
    let cut = 0, m;
    while ((m = LEAD.exec(txt.slice(cut))) && cut + m[0].length <= 60) cut += m[0].length;
    let at = null;
    if (cut) { let o = 0; for (const c of n.childNodes) { const l = c.textContent.length; if (o + l > cut) { if (c.nodeType === 3) at = c.splitText(cut - o); break; } o += l; if (o === cut) { at = c.nextSibling; break; } } }
    if (cut && !at) return;   // the lead ends inside a link or a bold word: the note stays whole
    const d = document.createElement('details'); d.className = 'pk-howto pk-meth';
    const s = document.createElement('summary'); s.textContent = fr ? 'Méthode et sources' : 'Method and sources'; d.appendChild(s);
    const b = document.createElement('div'); b.className = 'pk-meth-b'; d.appendChild(b);
    for (let c = cut ? at : n.firstChild; c;) { const nx = c.nextSibling; b.appendChild(c); c = nx; }
    if (b.firstChild && b.firstChild.nodeType === 3) b.firstChild.nodeValue = b.firstChild.nodeValue.replace(/^\s+/, '');
    n.appendChild(d);
  }
  const todo = new Set(); let tm = 0;
  const flushNotes = () => { tm = 0; const l = [...todo]; todo.clear(); l.forEach(n => { try { fold(n); } catch (_) {} }); };
  const queue = n => { todo.add(n); if (!tm) tm = setTimeout(flushNotes, 120); };   // after js/i18n.js (next frame) has translated it
  function watchNotes() {
    document.querySelectorAll(NOTE).forEach(queue);
    new MutationObserver(ms => { for (const mu of ms) {
      const t = mu.target.nodeType === 1 ? mu.target : mu.target.parentElement, host = t && t.closest && t.closest(NOTE);
      if (host) queue(host);
      mu.addedNodes.forEach(a => { if (a.nodeType !== 1) return; if (a.matches(NOTE)) queue(a); else if (a.firstElementChild) a.querySelectorAll(NOTE).forEach(queue); });
    } }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchNotes); else watchNotes();
  // French: the notes already on the page are folded once the dictionary has come
  window.addEventListener('load', () => setTimeout(() => document.querySelectorAll(NOTE).forEach(queue), 1500));

  const css = document.createElement('style');
  css.textContent = `
  /* a folded note: its lead and « Method and sources » on one line; open, the site's how-to box */
  details.pk-meth:not([open]) { display: inline; border: 0; padding: 0; margin: 0 0 0 4px; background: none; }
  details.pk-meth:not([open]) > summary { display: inline; font-weight: 500; color: var(--accent); }
  details.pk-meth[open] { margin-top: 6px; }
  details.pk-meth > summary::-webkit-details-marker { display: none; }
  .pk-meth-b { white-space: normal; }
  /* one rule for a price change: up = red (dearer for the buyer), down = green; the arrow and the sign stay */
  .ticker .ticker-val.up, .ticker .ticker-chg.up { color: var(--down); }
  .ticker .ticker-val.down, .ticker .ticker-chg.down { color: var(--up); }
  /* contrast (WCAG 1.4.3): inline nuclear purple and plain links in text blocks */
  html:not([data-theme="light"]) [style*="#7B4B9C"]:not(canvas):not(svg *) { color: #8D99AE !important; }
  .mrn-moves a:not([class]), .fuel-note a:not([class]) { color: var(--accent); }
  .news-vote .nv { opacity: .8; min-width: 28px; min-height: 28px; justify-content: center; }
  /* phone: one-line top bar, the scrolling ticker and the clock hidden */
  @media (max-width: 768px) {
    :root { --ticker-h: 0px !important; }
    .ticker { display: none !important; }
    .topbar .clock, .topbar-right .clock { display: none !important; }
    .topbar-right { flex-wrap: nowrap; }
  }`;
  document.head.appendChild(css);
})();
