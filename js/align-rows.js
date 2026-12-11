// ════════════════════════════════════════════════════════════════════
// Charts side by side start at the same height. Two cards in one row often
// have subtitles of different lengths (1, 2 or 3 lines): the chart under
// the shorter one would start higher. Each card's chart is pushed down to
// the lowest start of its row. Recomputed when the page changes or resizes.
// Not inside dashboards (their grid sets the card heights). Cards of the same kind are lined up too: the key charts
// of an overview (zone buttons above one chart only) and the two-column blocks of the Yearly review.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const vis = e => e.offsetParent !== null && e.getBoundingClientRect().width > 0;
  function wrapOf(card) {   // the block holding the card's first chart, a child of the card
    const cv = [...card.querySelectorAll('canvas')].find(vis); if (!cv) return null;
    let w = cv; while (w.parentElement && w.parentElement !== card) w = w.parentElement;
    return w.parentElement === card ? w : null;
  }
  // KPI cards of one row: a label on two lines ("HEURES NÉGATIVES / FR") pushed its figure 11 px below its neighbours'.
  // The labels of a row take the height of the tallest, so the figures read on one line (Analysis sections, phones included).
  function alignKpi() {
    const page = document.querySelector('.page.active'); if (!page) return;
    const rows = [];
    page.querySelectorAll('.hist-section-strong .kpi-card .kpi-label').forEach(l => { if (l.style.minHeight) l.style.minHeight = ''; });
    page.querySelectorAll('.hist-section-strong .kpi-card').forEach(c => { if (!vis(c)) return; const l = c.querySelector('.kpi-label'); if (!l) return;
      const top = c.getBoundingClientRect().top;
      let row = rows.find(g => g.p === c.parentElement && Math.abs(g.top - top) < 4); if (!row) rows.push(row = { p: c.parentElement, top, ls: [] }); row.ls.push(l); });
    rows.forEach(g => { if (g.ls.length < 2) return; const hs = g.ls.map(l => l.getBoundingClientRect().height), mx = Math.max(...hs);
      if (mx - Math.min(...hs) > 1) g.ls.forEach(l => { l.style.minHeight = mx + 'px'; }); });
  }
  function align() { alignKpi(); for (let k = 0; k < 3; k++) if (!pass(k === 0)) break; }   // a few passes: lining up one row can move the next
  function pass(reset) {
    const page = document.querySelector('.page.active') || document; if (!page) return;
    const cards = [...page.querySelectorAll('.chart-container, .pr-home-chart-card, .bl-cols > .bl-blk')].filter(c => vis(c) && !c.parentElement.closest('.chart-container') && !c.closest('.grid-stack, .pk-fs, .mrn-3d'));
    if (reset) cards.forEach(c => { const w = c._pkAlignW; if (w) w.style.marginTop = w.dataset.pkMt || ''; });
    let moved = false;
    const rows = [];
    cards.forEach(c => { const w = wrapOf(c); if (!w) return; if (w.dataset.pkMt == null) w.dataset.pkMt = w.style.marginTop || ''; c._pkAlignW = w;
      const r = c.getBoundingClientRect(), off = w.getBoundingClientRect().top - r.top;
      let row = rows.find(g => Math.abs(g.top - r.top) < 4 && g.cards[0][0].parentElement.closest('.hist-section-body, .page') === c.parentElement.closest('.hist-section-body, .page'));
      if (!row) rows.push(row = { top: r.top, cards: [] }); row.cards.push([c, w, off, r.width]); });
    rows.forEach(g => { if (g.cards.length < 2) return; if (g.cards.reduce((a, x) => a + x[3], 0) > innerWidth) return;   // cards stacked on a phone: nothing to line up
      const mx = Math.max(...g.cards.map(x => x[2]));
      g.cards.forEach(([, w, off]) => { if (mx - off > 1 && mx - off < 220) { w.style.marginTop = (parseFloat(getComputedStyle(w).marginTop) || 0) + (mx - off) + 'px'; moved = true; } }); });
    return moved;
  }
  // 250 ms after the last change, but never more than a second late: some pages change text several times a second
  // (thousands of mutations in 3 s on Generation), which kept pushing the alignment back until it never ran
  let t = null, since = 0;
  const later = () => { clearTimeout(t); const now = Date.now(); if (!since) since = now;
    t = setTimeout(() => { since = 0; align(); }, now - since > 1000 ? 0 : 250); };
  window.addEventListener('resize', later);
  window.addEventListener('load', () => {
    later();
    const main = document.querySelector('main.main') || document.body;
    new MutationObserver(ms => { if (ms.some(m => !(m.target.closest && m.target.closest('.chart-container canvas, .pk-tooltip, .chartjs-tooltip')))) later(); })
      .observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    // a layout change without a DOM change (web fonts arriving, a chart resizing itself) rewraps a subtitle: the rows
    // were lined up before it and stayed 14 px apart (audit, 5 Dec. 2026). A page that changes height is lined up again.
    if (window.ResizeObserver) { const ro = new ResizeObserver(later); document.querySelectorAll('main .page').forEach(p => ro.observe(p)); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  });
  window.PKAlign = align;
})();

// Accessibility: every chart is described for screen readers by its card's title and subtitle (role img +
// aria-label), and every page has one h1 (visually hidden when the page shows its name another way).
(function () {
  'use strict';
  if (!window.Chart || !Chart.register) return;
  // cards of the Yearly review (.bl-blk), Market analysis (.ma-panel-row) and Today's day cards (.mu-day) too: 22 charts had no description
  const clean = x => (x || '').replace(/\s+/g, ' ').trim();
  const label = cv => {
    const card = cv.closest('.chart-container, .pkd-item, .fuel-card, .bl-blk, .ma-panel-row, .mu-day, .pr-home-chart-card, .boa-card');
    if (card) { const t = card.querySelector('.table-title, .pkd-title, .mu-day-t, .bl-t, .ma-lbl, #pr-home-chart-title, .boa-sec, .fuel-card-head > :first-child'), sub = card.querySelector('.fuel-card-sub, .pkd-sub, .ma-lbl-sub');
      const l = [t && t.textContent, sub && sub.textContent].filter(Boolean).map(clean).join(' · '); if (l) return l.slice(0, 300); }
    // a chart with its heading just above it (map panel, pricer blocks), then the title of its section
    const box = cv.parentElement; let prev = box && box.previousElementSibling, n = 0;
    while (prev && n++ < 3) { if (/pm-d-sec|boa-sec|table-title|fuel-card-head/.test(prev.className || '') && clean(prev.textContent)) return clean(prev.textContent).slice(0, 300); prev = prev.previousElementSibling; }
    const sec = cv.closest('.hist-section'), st = sec && sec.querySelector('.hist-section-title');
    return st ? clean(st.textContent).slice(0, 300) : '';
  };
  const describe = cv => { if (!cv || cv.dataset.pkA11y === '1') return; const l = label(cv);
    if (l) { cv.setAttribute('role', 'img'); if (!cv.getAttribute('aria-label')) cv.setAttribute('aria-label', l); cv.dataset.pkA11y = '1'; } };
  try { Chart.register({ id: 'pkA11y', afterRender(ch) { describe(ch.canvas); } }); } catch (_) {}
  // canvases drawn by hand (the Spiral, forecast cards of Today) are not Chart.js charts: described by a pass on the page
  let ts = []; const run = () => document.querySelectorAll('.page.active canvas:not([data-pk-a11y])').forEach(describe);
  const pass = () => { ts.forEach(clearTimeout); ts = [900, 3000, 8000].map(d => setTimeout(run, d)); };   // pages that draw late (Yearly review) are caught by the later passes
  window.addEventListener('load', pass); window.addEventListener('hashchange', pass); document.addEventListener('click', pass, true);
})();
function pkEnsureH1() {
  const pg = document.querySelector('.page.active'); if (!pg || pg.querySelector('h1')) return;
  const name = (pg.querySelector('.pr-breadcrumb-current') || {}).textContent || document.title.replace(/^PowerKlock · /, '');
  const h = document.createElement('h1'); h.className = 'pk-sr'; h.textContent = name.trim(); pg.prepend(h);
}
window.addEventListener('load', () => { setTimeout(pkEnsureH1, 500); window.addEventListener('hashchange', () => setTimeout(pkEnsureH1, 500)); });
