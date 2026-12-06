// ════════════════════════════════════════════════════════════════════
// KPI TONE — one colour rule for every change on the site (owner, 1 Dec. 2026, STYLEGUIDE § 6):
//   red   = it rises,   green = it falls,   grey = steady (less than 0.5 %).
// The same rule for a price, a production, a capture rate, CO₂, a temperature: the colour says the direction of the
// change, never whether it is good news (that depends on who reads: a buyer, a producer). The figure itself stays white.
//   · a key-figure card (.kpi-card) takes the colour of its change on its left border and on the line of the change;
//   · any change written with an arrow (▲ ▼) anywhere on a page takes the same colour, whatever module wrote it.
// A card without a change (a level, a share) stays neutral.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const STEADY = 0.5;   // % : below, a change is steady (grey)
  const num = s => { const m = String(s).replace(/−/g, '-').replace(/(\d)[   ](?=\d{3}\b)/g, '$1').match(/([+-]?\d+(?:[.,]\d+)?)/); return m ? parseFloat(m[1].replace(',', '.')) : null; };
  function leaves(el) { return [...el.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.trim()); }
  // the direction of a change written as text: ▲ / ▼ / = or a signed number followed by %, a unit or « vs »
  const CHANGE = /[▲▼]|^\s*=\s|(^|\s)[+−-]\s?\d[\d\s.,]*\s?(%|pts?\b|€|\$|GW|MW|TWh|h\b|g\b|°C)|[+−-]\s?\d[\d.,]*[^\n]{0,24}\bvs\b/i;
  function direction(text, base) {
    const t = String(text).replace(/−/g, '-');
    const v = num(t.replace(/^[^\d+-]*/, '')), pct = /%/.test(t);
    let d = /▲/.test(t) ? 1 : /▼/.test(t) ? -1 : v == null ? 0 : Math.sign(v);
    if (/^\s*=/.test(t)) d = 0;
    if (d && v != null) {
      const rel = pct ? Math.abs(v) : base ? Math.abs(v / base * 100) : null;
      if (rel != null && rel < STEADY) d = 0;
      if (!pct && !base && Math.abs(v) < 1e-9) d = 0;
    }
    return d > 0 ? 'rise' : d < 0 ? 'fall' : 'steady';
  }
  const CLS = { rise: 'kpi-down', fall: 'kpi-up', steady: 'kpi-flat' };   // --down is red and --up green in the variables
  const TONES = ['pk-tone', 'pk-tone-rise', 'pk-tone-fall', 'pk-tone-steady'];

  function card(c) {
    const meta = [...c.querySelectorAll('.kpi-meta, .kpi-chg, .kpi-sub, .kpi-delta')];
    const leaf = meta.flatMap(m => [m, ...leaves(m)]).find(e => (!e.children.length || e === meta[0]) && CHANGE.test(e.textContent.trim()) && /vs|J-1|D-1|d\/d|veille|semaine|week|an\b|year|▲|▼/i.test(e.textContent));
    Object.values(CLS).forEach(k => c.classList.remove(k)); c.classList.remove('pk-toned', 'kpi-cold', 'kpi-warm');
    c.querySelectorAll('.pk-tone').forEach(e => e.classList.remove(...TONES));
    if (!leaf) { c.classList.add('kpi-flat'); return; }
    const value = num((c.querySelector('.kpi-value') || {}).textContent || '');
    const d = direction(leaf.textContent, value);
    c.classList.add(CLS[d], 'pk-toned');
    leaf.classList.add('pk-tone', 'pk-tone-' + d);
  }
  // an arrow anywhere (tables, tiles, notes): the text that starts with ▲ ▼ takes the colour of its direction
  function arrows(root) {
    root.querySelectorAll('td, span, b, i, small, div, p, s, em').forEach(e => {
      if (e.children.length > 1 || e.closest('.kpi-card, svg, canvas, .chart-container .pk-legend')) return;
      const t = e.textContent.trim(); if (!/^[▲▼]/.test(t) || t.length > 60) return;
      const d = direction(t, null);
      e.classList.remove(...TONES); e.classList.add('pk-tone', 'pk-tone-' + d);
    });
  }

  // 150 ms after the last change, never more than a second late: a page that rewrites text several times a second
  // kept pushing the colouring back, and its cards stayed grey (audit, 5 Dec. 2026)
  let timer = null, since = 0;
  const later = () => { clearTimeout(timer); const now = Date.now(); if (!since) since = now;
    timer = setTimeout(() => { since = 0; run(); }, now - since > 1000 ? 0 : 150); };
  const run = () => { document.querySelectorAll('.kpi-card').forEach(card); const pg = document.querySelector('.page.active') || document.body; arrows(pg); };
  new MutationObserver(muts => {
    const el = m => m.target.nodeType === 3 ? m.target.parentElement : m.target;
    if (muts.every(m => { const e = el(m); return e && e.closest && e.closest('#pk-search, .ticker, .topbar, #pkd-toast'); })) return;
    later();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  window.addEventListener('load', () => setTimeout(run, 500));
  window.PKTone = { direction, run };

  const css = document.createElement('style');
  css.textContent = `
  .kpi-card.pk-toned { border-left-width: 3px !important; border-left-style: solid !important; box-shadow: none !important; }
  .kpi-card.pk-toned.kpi-down { border-left-color: var(--down) !important; } .kpi-card.pk-toned.kpi-up { border-left-color: var(--up) !important; }
  .kpi-card.pk-toned.kpi-flat { border-left-color: var(--kpi-flat) !important; }
  .kpi-card .kpi-value { color: var(--text) !important; } .kpi-card .kpi-value .kpi-unit { color: var(--text3) !important; }
  .kpi-card .kpi-label { color: var(--text3) !important; }
  .bl-k .bl-kl { color: var(--text3) !important; }   /* the review's tiles: the label stays neutral, only the change is coloured */
  .pk-tone-rise, .pk-tone-rise * { color: var(--down) !important; } .pk-tone-fall, .pk-tone-fall * { color: var(--up) !important; }
  .pk-tone-steady, .pk-tone-steady * { color: #8D99AE !important; }
  `;
  document.head.appendChild(css);
})();
