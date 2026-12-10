// ════════════════════════════════════════════
// fullscreen.js · pkOpenFullscreen()
// ────────────────────────────────────────────
// Unified fullscreen overlay used across all Prices charts.
//
// Usage:
//   pkOpenFullscreen({
//     title:       'France · Day-Ahead',
//     subtitle:    'Thu, 21 May 2026 · 96 × 15min slots · ENTSO-E',
//     chartSource: { instance: chartInstance }   // or { rebuildInto: canvasEl => Chart }
//     filters:     { html: '<div>…</div>', wire: hostEl => {…} },
//     kpis:        { html: '<div>…</div>' },           // optional · top zone
//     table:       { html: '<table>…</table>' },       // optional · right pane
//     analysis:    { html: '<div>Market Read</div>' }, // optional · under graph
//     onCSV:       () => csvString,                    // optional · CSV export
//     storageKey:  'fs:daily-drill'                    // optional · persist resize state
//   });
//
// Hard requirements:
//   - Native browser fullscreen on the overlay container (ESC closes naturally)
//   - Two resize handles: vertical between graph and table, horizontal between KPI and graph
//   - Drag a panel to the edge to collapse; double-click the handle to restore
//   - Screenshot mode: hides header + KPI + table, shows only title + chart + small logo
//   - Reset zoom / PNG / CSV / Auto-fit table buttons in the global header
//
// ════════════════════════════════════════════
// CONVENTIONS for Prices FS handlers (HSZ, HMZ, CC, Daily drill)
// ────────────────────────────────────────────
// Each handler must:
//   1. Tag overlay after open:
//        document.getElementById('pk-fs-overlay').setAttribute('data-fs-context', '<key>');
//      where <key> is one of: 'historical', 'hmz', 'cc', 'daily-drill'.
//   2. Expose a detection helper: window.pkFsIsOpen('<key>') returns boolean.
//   3. Expose a refresh function:   <handler>RefreshFullscreen() — hot-swap via pkOpenOrUpdate.
//   4. Pass `kpis: { html: <inline strip cloned> }` (or null if no KPIs).
//   5. Use `pkBuildChartSource({ chartId, htmlContainerId })` for views that
//      may render either a Chart.js canvas or HTML/SVG (Heatmap, Bands).
//
// React to `zones-changed`: if the FS is open with a key that depends on the
// user zone selection, call its <handler>RefreshFullscreen().
// ════════════════════════════════════════════
(function() {
  'use strict';

  const OVERLAY_ID = 'pk-fs-overlay';

  // ── Default sizing ──
  const DEFAULTS = {
    kpiHeight: 90,
    tableWidth: 320,
    minKpi: 20,      // below → collapsed
    minTable: 30,    // below → collapsed
    maxKpi: 220,
    maxTableRatio: 0.70  // max 70% of the main row width
  };

  // ── Public entry point ──
  function pkOpenFullscreen(config) {
    // Strip any prior overlay (defensive — e.g. user re-opens before closing)
    closePrev();

    const root = buildOverlay(config);
    document.body.appendChild(root);

    // No native fullscreen — overlay sits on top of the page, keeps browser tabs visible.
    // ESC is still wired below in wireESC().

    // Build the chart inside the FS canvas now that the DOM is in the document
    setupChart(root, config);

    // Wire interactions: resize handles, buttons, ESC, screenshot toggle
    wireResize(root, config);
    wireHeaderButtons(root, config);
    wireESC(root);

    // Filters (user-supplied HTML + wire callback)
    if (config.filters && typeof config.filters.wire === 'function') {
      const host = root.querySelector('.pk-fs-filters');
      if (host) config.filters.wire(host);
    }

    // Restore previous resize state if a storageKey was given
    if (config.storageKey) restoreLayout(root, config.storageKey);

    // Auto-fit table + KPI to natural content on open, so the user sees
    // a tidy layout immediately. We wait ~250ms for the chart canvas to
    // finish laying out so the resize() call inside autofitTable has the
    // right dimensions.
    setTimeout(() => {
      if (document.getElementById(OVERLAY_ID) === root) {
        autofitTable(root);
      }
    }, 250);
  }

  // ── Build DOM ─────────────────────────────────────────────────
  function buildOverlay(cfg) {
    const wrap = document.createElement('div');
    wrap.id = OVERLAY_ID;
    wrap.className = 'pk-fs';
    const _fsT = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
    wrap.innerHTML = `
      <div class="pk-fs-header">
        <div class="pk-fs-titles">
          <div class="pk-fs-title">${esc(cfg.title || '')}</div>
          ${cfg.subtitle ? `<div class="pk-fs-subtitle">${esc(cfg.subtitle)}</div>` : ''}
        </div>
        <div class="pk-fs-actions">
          ${(cfg.table || cfg.kpis) ? `<button class="pk-fs-btn" data-act="autofit" title="${_fsT('Ajuster le tableau et les chiffres à leur taille', 'Auto-fit KPI and table to natural size')}">⇆ ${_fsT('Ajuster', 'Auto-fit')}</button>` : ''}
          <button class="pk-fs-btn" data-act="reset" title="${_fsT('Annuler le zoom', 'Reset zoom')}">↺ ${_fsT('Réinitialiser', 'Reset')}</button>
          <button class="pk-fs-btn" data-act="png" title="${_fsT('Télécharger en PNG', 'Download PNG')}">⤓ PNG</button>
          ${typeof cfg.onCSV === 'function' ? `<button class="pk-fs-btn" data-act="csv" title="${_fsT('Télécharger en CSV', 'Download CSV')}">⤓ CSV</button>` : ''}
          <button class="pk-fs-btn" data-act="screenshot" title="${_fsT('Mode capture (vue épurée à partager)', 'Screenshot mode (clean view for sharing)')}">▢ ${_fsT('Capture', 'Screenshot')}</button>
          <div class="pk-fs-sep"></div>
          <button class="pk-fs-btn pk-fs-btn-close" data-act="close" title="${_fsT('Fermer (Échap)', 'Close (ESC)')}">✕ ESC</button>
        </div>
      </div>

      <div class="pk-fs-body">

        <div class="pk-fs-main">

          <div class="pk-fs-left-col">
            ${cfg.kpis ? `
            <div class="pk-fs-kpi" style="height:${DEFAULTS.kpiHeight}px">
              ${cfg.kpis.html || ''}
            </div>
            <div class="pk-fs-resizer pk-fs-resizer-h" data-resizer="h" title="Drag to resize · double-click to collapse / restore">
              <div class="pk-fs-resizer-grip"></div>
            </div>
            ` : ''}
            <div class="pk-fs-graph-zone">
              ${cfg.filters ? `<div class="pk-fs-filters">${cfg.filters.html || ''}</div>` : ''}
              <div class="pk-fs-chart-wrap">
                <canvas class="pk-fs-chart"></canvas>
              </div>
              ${cfg.analysis ? `<div class="pk-fs-analysis">${cfg.analysis.html || ''}</div>` : ''}
            </div>
          </div>

          ${cfg.table ? `
          <div class="pk-fs-resizer pk-fs-resizer-v" data-resizer="v" title="Drag to resize · double-click to collapse / restore">
            <div class="pk-fs-resizer-grip"></div>
          </div>
          <div class="pk-fs-table-zone" style="width:${DEFAULTS.tableWidth}px">
            ${cfg.table.html || ''}
          </div>
          ` : ''}

        </div>

      </div>

      <div class="pk-fs-screenshot" style="display:none">
        <div class="pk-fs-screenshot-header">
          <div>
            <div class="pk-fs-screenshot-title">${esc(cfg.title || '')}</div>
            ${cfg.subtitle ? `<div class="pk-fs-screenshot-subtitle">${esc(cfg.subtitle)}</div>` : ''}
          </div>
          ${cfg.noLogo ? '' : `<div class="pk-fs-screenshot-logo">
            <img src="assets/logo-header-beta.png" alt="PowerKlock" class="pk-fs-screenshot-logo-img">
          </div>`}
        </div>
        <div class="pk-fs-screenshot-chart-wrap">
          <canvas class="pk-fs-screenshot-chart"></canvas>
        </div>
        <div class="pk-fs-screenshot-source">${cfg.source && !/^powerklock$/i.test(cfg.source) ? 'Source: ' + esc(cfg.source) : ''}</div>
        <div class="pk-fs-screenshot-exit">
          <span class="pk-fs-shot-msg"></span>
          <button class="pk-fs-btn" data-act="screenshot-copy" title="Copy the image again">⧉ Copy</button>
          <button class="pk-fs-btn" data-act="screenshot-save" title="Save the image (PNG)">⤓ Save</button>
          <button class="pk-fs-btn" data-act="screenshot-exit" title="Back to full view">↩ Back</button>
        </div>
      </div>
    `;
    injectStylesOnce();
    return wrap;
  }

  // ── Styles (injected once on first use) ───────────────────────
  function injectStylesOnce() {
    if (document.getElementById('pk-fs-styles')) return;
    const css = `
      .pk-fs {
        position: fixed; inset: 0; background: #060a0f; color: #FFFFFF;
        font-family: 'Inter', 'Outfit', system-ui, sans-serif;
        display: flex; flex-direction: column; z-index: 100000;
        user-select: none;
      }
      .pk-fs * { box-sizing: border-box; }
      /* Re-enable interaction on form controls: the overlay-wide user-select:none
         can otherwise block opening native <select> dropdowns, focusing <input>s,
         or selecting text inside textareas (varies by browser). */
      .pk-fs input,
      .pk-fs select,
      .pk-fs textarea,
      .pk-fs button {
        user-select: auto;
      }

      /* While any fullscreen overlay is in the DOM, hide every easter-egg
         layer (esheep sprites, dots bar, ground, platforms, pipes, lightning,
         tornado, etc.) so they don't bleed through the fullscreen view.
         Covers: pkOpenFullscreen (Daily drill, Cross-zone), Historical drill-down. */
      body:has(#pk-fs-overlay) [class^="es-"],
      body:has(#pk-fs-overlay) [class*=" es-"],
      body:has(#ho-fs-overlay) [class^="es-"],
      body:has(#ho-fs-overlay) [class*=" es-"] {
        display: none !important;
      }

      .pk-fs-header {
        display: flex; justify-content: space-between; align-items: flex-start;
        padding: 14px 20px 12px; border-bottom: 1px solid #1e2d3d; flex-shrink: 0;
      }
      .pk-fs-titles .pk-fs-title {
        font-size: 18px; font-weight: 700; color: #FFFFFF; letter-spacing: 0.04em;
      }
      .pk-fs-titles .pk-fs-subtitle {
        font-size: 11px; color: #B8C9D9;
        font-family: 'JetBrains Mono', monospace; margin-top: 3px;
      }
      .pk-fs-actions { display: flex; align-items: center; gap: 6px; }
      .pk-fs-btn {
        background: #0f1419; border: 1px solid #243447; color: #B8C9D9;
        padding: 5px 9px; border-radius: 4px; font: inherit; font-size: 10px;
        cursor: pointer; transition: background 0.12s ease, border-color 0.12s ease;
      }
      .pk-fs-btn:hover { background: #151c24; border-color: #2d4055; }
      .pk-fs-btn-close { color: #ED6965; }
      .pk-fs-sep { width: 1px; height: 20px; background: #243447; margin: 0 4px; }

      .pk-fs-body {
        flex: 1; padding: 14px 20px 18px;
        min-height: 0; overflow: hidden;
      }

      .pk-fs-main {
        display: flex; flex: 1; gap: 0; min-height: 0; height: 100%;
      }
      .pk-fs-left-col {
        flex: 1; min-width: 0; min-height: 0;
        display: flex; flex-direction: column;
      }
      .pk-fs-kpi {
        flex-shrink: 0; overflow: hidden;
      }
      .pk-fs-graph-zone {
        flex: 1; min-height: 0;
        background: #0f1419; border: 1px solid #1e2d3d; border-radius: 8px;
        padding: 10px; display: flex; flex-direction: column;
      }
      .pk-fs-filters {
        flex-shrink: 0; display: flex; justify-content: space-between;
        align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;
      }
      /* Two halves: View+SubToggle stay LEFT (fixed), all other filters go RIGHT. */
      .pk-fs-filters-left,
      .pk-fs-filters-right {
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      }
      .pk-fs-filters-right { margin-left: auto; }
      .pk-fs-chart-wrap {
        flex: 1; position: relative; min-height: 0;
      }
      .pk-fs-chart {
        width: 100% !important; height: 100% !important; display: block;
      }
      .pk-fs-analysis { flex-shrink: 0; margin-top: 10px; }

      .pk-fs-table-zone {
        flex-shrink: 0; background: #0f1419; border: 1px solid #1e2d3d;
        border-radius: 8px; padding: 10px; overflow: auto; min-height: 0;
      }

      .pk-fs-resizer {
        flex-shrink: 0; background: transparent; display: flex;
        align-items: center; justify-content: center; z-index: 2;
      }
      .pk-fs-resizer-h { height: 8px; cursor: row-resize; margin: 2px 0; }
      .pk-fs-resizer-v { width: 8px; cursor: col-resize; margin: 0 2px; }
      .pk-fs-resizer-grip {
        background: #243447; border-radius: 2px;
        transition: background 0.15s ease;
      }
      .pk-fs-resizer-h .pk-fs-resizer-grip { width: 40px; height: 3px; }
      .pk-fs-resizer-v .pk-fs-resizer-grip { width: 3px; height: 40px; }
      .pk-fs-resizer:hover .pk-fs-resizer-grip,
      .pk-fs-resizer.pk-fs-dragging .pk-fs-resizer-grip { background: #14D3A9; }

      /* phone: the table goes under the chart instead of beside it (side by side, the chart was squeezed to a
         few pixels wide at 390 px, notes 101 and 189), and the header buttons wrap instead of running off screen */
      @media (max-width: 700px) {
        .pk-fs-header { flex-wrap: wrap; gap: 8px; padding: 10px 12px; }
        .pk-fs-actions { flex-wrap: wrap; }
        .pk-fs-body { padding: 8px 10px 10px; }
        .pk-fs-main { flex-direction: column; }
        .pk-fs-left-col { flex: 1 1 60%; min-height: 240px; }
        .pk-fs-resizer-v { display: none; }
        .pk-fs-table-zone { width: auto !important; flex: 0 1 40%; margin-top: 8px; }
      }

      /* Screenshot mode */
      .pk-fs-screenshot {
        position: absolute; inset: 0;
        background: #060a0f; padding: 40px 60px 30px;
        display: flex; flex-direction: column;
      }
      .pk-fs-screenshot-header {
        display: flex; justify-content: space-between; align-items: baseline;
        margin-bottom: 20px;
      }
      .pk-fs-screenshot-title {
        font-size: 24px; font-weight: 700; color: #FFFFFF; letter-spacing: 0.03em;
      }
      .pk-fs-screenshot-subtitle {
        font-size: 13px; color: #B8C9D9;
        font-family: 'JetBrains Mono', monospace; margin-top: 5px;
      }
      .pk-fs-screenshot-logo {
        display: flex; align-items: center; gap: 9px;
      }
      .pk-fs-screenshot-logo-img {
        height: 18px; width: auto; display: block; opacity: .75;
      }
      .pk-fs-screenshot-chart-wrap {
        flex: 1; background: #0a0e13; border: 1px solid #1e2d3d;
        border-radius: 8px; padding: 24px; position: relative; min-height: 0;
      }
      .pk-fs-screenshot-chart {
        width: 100% !important; height: 100% !important;
      }
      .pk-fs-screenshot-source {
        margin-top: 14px; font-size: 11px; color: #7A93AB;
        font-family: 'JetBrains Mono', monospace; text-align: right;
      }
      .pk-fs-screenshot-exit {
        position: absolute; top: 12px; right: 20px; display: flex; gap: 6px; align-items: center;
      }
      .pk-fs-shot-msg { font-size: 11px; color: #14D3A9; margin-right: 6px; }
    `;
    const style = document.createElement('style');
    style.id = 'pk-fs-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ── Chart setup ───────────────────────────────────────────────
  function setupChart(root, cfg) {
    const canvas = root.querySelector('.pk-fs-chart');
    if (!canvas) return;
    let chart = null;
    if (cfg.chartSource && typeof cfg.chartSource.rebuildInto === 'function') {
      chart = cfg.chartSource.rebuildInto(canvas);
    } else if (cfg.chartSource && cfg.chartSource.instance) {
      // Clone config of the source chart, attach to our FS canvas.
      chart = cloneChartTo(canvas, cfg.chartSource.instance);
    }
    root._fsChart = chart;
  }

  function cloneChartTo(canvas, src) {
    try {
      const cfg = {
        type: src.config.type,
        data: JSON.parse(JSON.stringify(src.data, replaceUndef)),
        options: JSON.parse(JSON.stringify(src.options, replaceUndef)),
        plugins: src.config.plugins || []
      };
      // Bump axis fonts for fullscreen readability (default scales)
      bumpFonts(cfg.options);
      // Preserve datasets reference where possible (color etc.)
      if (src.data.datasets && cfg.data.datasets) {
        src.data.datasets.forEach((d, i) => {
          if (cfg.data.datasets[i]) {
            Object.keys(d).forEach(k => {
              if (typeof d[k] === 'function' || typeof d[k] === 'symbol') {
                cfg.data.datasets[i][k] = d[k];
              }
            });
          }
        });
      }
      // eslint-disable-next-line no-undef
      return new Chart(canvas, cfg);
    } catch (e) {
      console.warn('[pk-fs] cloneChartTo failed', e);
      return null;
    }
  }

  function replaceUndef(_k, v) {
    if (v === undefined) return null;
    return v;
  }

  function bumpFonts(opts) {
    try {
      const scales = opts && opts.scales;
      if (!scales) return;
      Object.values(scales).forEach(s => {
        if (!s) return;
        s.ticks = s.ticks || {};
        const f = s.ticks.font || {};
        s.ticks.font = Object.assign({}, f, { size: Math.max((f.size || 11), 13) });
      });
      // the bigger labels need room between them (same as pkCloneCanvasChart, js/libs.js)
      if (scales.x && scales.x.ticks) scales.x.ticks.autoSkipPadding = Math.max(scales.x.ticks.autoSkipPadding || 0, 14);
      if (opts.plugins && opts.plugins.legend && opts.plugins.legend.labels) {
        const f = opts.plugins.legend.labels.font || {};
        opts.plugins.legend.labels.font = Object.assign({}, f, { size: Math.max((f.size || 11), 13) });
      }
    } catch (_e) { /* best-effort */ }
  }

  // ── Resize wiring ─────────────────────────────────────────────
  function wireResize(root, cfg) {
    const main = root.querySelector('.pk-fs-main');
    const kpi = root.querySelector('.pk-fs-kpi');
    const table = root.querySelector('.pk-fs-table-zone');

    let dragging = null, startPos = 0, startSize = 0, activeHandle = null;

    function onDown(handle, e) {
      dragging = handle.dataset.resizer;
      activeHandle = handle;
      handle.classList.add('pk-fs-dragging');
      if (dragging === 'v') {
        startPos = e.clientX;
        startSize = table ? table.offsetWidth : 0;
        document.body.style.cursor = 'col-resize';
      } else if (dragging === 'h') {
        startPos = e.clientY;
        startSize = kpi ? kpi.offsetHeight : 0;
        document.body.style.cursor = 'row-resize';
      }
      e.preventDefault();
    }

    function onMove(e) {
      if (!dragging) return;
      if (dragging === 'v' && table) {
        const delta = startPos - e.clientX;
        const newWidth = startSize + delta;
        const maxWidth = main.offsetWidth * DEFAULTS.maxTableRatio;
        const clamped = Math.max(0, Math.min(newWidth, maxWidth));
        table.style.width = clamped + 'px';
        if (clamped < DEFAULTS.minTable) {
          table.style.display = 'none';
        } else {
          table.style.display = '';
        }
      } else if (dragging === 'h' && kpi) {
        const delta = e.clientY - startPos;
        const newHeight = startSize + delta;
        const clamped = Math.max(0, Math.min(newHeight, DEFAULTS.maxKpi));
        kpi.style.height = clamped + 'px';
        if (clamped < DEFAULTS.minKpi) {
          kpi.style.display = 'none';
        } else {
          kpi.style.display = '';
        }
      }
      // Tell Chart.js to relayout since panel sizes changed
      if (root._fsChart && typeof root._fsChart.resize === 'function') {
        root._fsChart.resize();
      }
    }

    function onUp() {
      if (!dragging) return;
      if (activeHandle) activeHandle.classList.remove('pk-fs-dragging');
      dragging = null; activeHandle = null;
      document.body.style.cursor = '';
      if (cfg.storageKey) persistLayout(root, cfg.storageKey);
    }

    root.querySelectorAll('.pk-fs-resizer').forEach(handle => {
      handle.addEventListener('mousedown', e => onDown(handle, e));
      // Double-click to collapse / restore.
      // We tag the hidden panel with data-user-hidden="true" so subsequent
      // pkUpdateContent / autofitTable calls don't silently reveal it.
      handle.addEventListener('dblclick', () => {
        if (handle.dataset.resizer === 'v' && table) {
          if (table.style.display === 'none' || table.offsetWidth < DEFAULTS.minTable) {
            table.style.display = '';
            table.style.width = DEFAULTS.tableWidth + 'px';
            table.removeAttribute('data-user-hidden');
          } else {
            table.style.display = 'none';
            table.setAttribute('data-user-hidden', 'true');
          }
        } else if (handle.dataset.resizer === 'h' && kpi) {
          if (kpi.style.display === 'none' || kpi.offsetHeight < DEFAULTS.minKpi) {
            kpi.style.display = '';
            kpi.style.height = DEFAULTS.kpiHeight + 'px';
            kpi.removeAttribute('data-user-hidden');
          } else {
            kpi.style.display = 'none';
            kpi.setAttribute('data-user-hidden', 'true');
          }
        }
        if (root._fsChart && typeof root._fsChart.resize === 'function') {
          root._fsChart.resize();
        }
        if (cfg.storageKey) persistLayout(root, cfg.storageKey);
      });
    });
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    root._mousemove = onMove;
    root._mouseup = onUp;
  }

  // ── Header buttons ────────────────────────────────────────────
  function wireHeaderButtons(root, cfg) {
    root.querySelectorAll('[data-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        if (act === 'close') closeOverlay();
        else if (act === 'reset' && root._fsChart && typeof root._fsChart.resetZoom === 'function') root._fsChart.resetZoom();
        else if (act === 'png') downloadPNG(root, cfg);
        else if (act === 'csv' && typeof cfg.onCSV === 'function') downloadCSV(cfg);
        else if (act === 'autofit') autofitTable(root);
        else if (act === 'screenshot') enterScreenshot(root, cfg);
        else if (act === 'screenshot-exit') exitScreenshot(root);
        else if (act === 'screenshot-copy') shotCopy(root);
        else if (act === 'screenshot-save') shotSave(root, cfg);
      });
    });
  }

  function downloadPNG(root, cfg) {
    const chart = root._fsChart;
    if (!chart) return;
    try {
      const url = chart.toBase64Image('image/png', 1.0);
      const a = document.createElement('a');
      a.href = url;
      a.download = (cfg.filenameStem || 'chart') + '.png';
      a.click();
    } catch (e) { console.warn('[pk-fs] PNG export failed', e); }
  }

  function downloadCSV(cfg) {
    try {
      const csv = cfg.onCSV();
      if (!csv) return;
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (cfg.filenameStem || 'chart') + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    } catch (e) { console.warn('[pk-fs] CSV export failed', e); }
  }

  function autofitTable(root) {
    // Auto-fit the table column to its natural content width AND
    // auto-fit the KPI strip height to fit its cards without scroll.
    // CRITICAL: respect data-user-hidden — if the user explicitly collapsed
    // a panel via dblclick, we must NOT reveal it again.
    const main = root.querySelector('.pk-fs-main');

    // ── Table column ──
    const tableZone = root.querySelector('.pk-fs-table-zone');
    const table = tableZone ? tableZone.querySelector('table') : null;
    if (tableZone && table && tableZone.getAttribute('data-user-hidden') !== 'true') {
      const prevWidth = tableZone.style.width;
      tableZone.style.width = 'auto';
      table.style.width = 'max-content';
      const natural = table.offsetWidth + 24; // padding inside zone
      table.style.width = '';
      const maxWidth = main.offsetWidth * DEFAULTS.maxTableRatio;
      tableZone.style.width = Math.min(natural, maxWidth) + 'px';
      tableZone.style.display = '';
    }

    // ── KPI strip ──
    const kpi = root.querySelector('.pk-fs-kpi');
    if (kpi && kpi.getAttribute('data-user-hidden') !== 'true') {
      // Save current style, measure natural height via temporary height:auto
      const prevH = kpi.style.height;
      kpi.style.height = 'auto';
      const natural = kpi.scrollHeight;
      // Clamp to MAX so a very large KPI doesn't eat the graph
      kpi.style.height = Math.min(Math.max(natural, 40), DEFAULTS.maxKpi) + 'px';
      kpi.style.display = '';
    }

    if (root._fsChart && typeof root._fsChart.resize === 'function') root._fsChart.resize();
  }

  // ── Screenshot mode ───────────────────────────────────────────
  function enterScreenshot(root, cfg) {
    root.querySelector('.pk-fs-header').style.display = 'none';
    root.querySelector('.pk-fs-body').style.display = 'none';
    const overlay = root.querySelector('.pk-fs-screenshot');
    overlay.style.display = 'flex';
    // Build a clean chart copy in the screenshot canvas
    const canvas = overlay.querySelector('.pk-fs-screenshot-chart');
    if (canvas && root._fsChart) {
      try { if (root._fsShotChart) { root._fsShotChart.destroy(); } } catch (_) {}
      root._fsShotChart = cloneChartTo(canvas, root._fsChart);
    }
    shotCopy(root);
  }
  // the clean view as an image, the buttons left out: copied to the clipboard as soon as the view opens
  //   (ready to paste in a mail or a chat), saved as PNG on request
  function shotBlob(root) {
    const el = root.querySelector('.pk-fs-screenshot');
    const ready = window.html2canvas ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'js/vendor/html2canvas.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
    return ready.then(() => new Promise(r => setTimeout(r, 450)))
      .then(() => window.html2canvas(el, { backgroundColor: '#060a0f', scale: 2, logging: false, ignoreElements: e => e.classList && e.classList.contains('pk-fs-screenshot-exit') }))
      .then(cv => new Promise(res => cv.toBlob(res, 'image/png')));
  }
  function shotMsg(root, t) { const m = root.querySelector('.pk-fs-shot-msg'); if (m) { m.textContent = t; clearTimeout(m._t); m._t = setTimeout(() => { m.textContent = ''; }, 4000); } }
  function shotCopy(root) {
    try {
      if (!navigator.clipboard || !window.ClipboardItem) throw new Error('no clipboard');
      // the promise form keeps the click's permission while the image is drawn
      navigator.clipboard.write([new ClipboardItem({ 'image/png': shotBlob(root) })]).then(() => shotMsg(root, 'Image copied: paste it in a mail or a chat'), () => shotMsg(root, 'Copy refused by the browser: use Save'));
    } catch (_) { shotMsg(root, 'Copy not available here: use Save'); }
  }
  function shotSave(root, cfg) {
    shotBlob(root).then(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (cfg.filenameStem || 'powerklock-chart') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); shotMsg(root, 'Image saved'); });
  }
  function exitScreenshot(root) {
    root.querySelector('.pk-fs-header').style.display = '';
    root.querySelector('.pk-fs-body').style.display = '';
    root.querySelector('.pk-fs-screenshot').style.display = 'none';
    if (root._fsShotChart) {
      try { root._fsShotChart.destroy(); } catch (_) {}
      root._fsShotChart = null;
    }
    if (root._fsChart && typeof root._fsChart.resize === 'function') root._fsChart.resize();
  }

  // ── ESC key handler (no native fullscreen) ───────────────────
  function wireESC(root) {
    function onKey(e) {
      if (e.key === 'Escape') {
        // If in screenshot mode, exit it first; otherwise close overlay
        const shot = root.querySelector('.pk-fs-screenshot');
        if (shot && shot.style.display !== 'none') {
          exitScreenshot(root);
        } else {
          closeOverlay();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    root._keyHandler = onKey;
  }

  function closeOverlay() {
    const root = document.getElementById(OVERLAY_ID);
    if (!root) return;
    // Cleanup listeners + chart
    if (root._mousemove) document.removeEventListener('mousemove', root._mousemove);
    if (root._mouseup) document.removeEventListener('mouseup', root._mouseup);
    if (root._keyHandler) document.removeEventListener('keydown', root._keyHandler);
    try { if (root._fsChart) root._fsChart.destroy(); } catch (_) {}
    try { if (root._fsShotChart) root._fsShotChart.destroy(); } catch (_) {}
    root.parentNode && root.parentNode.removeChild(root);
  }

  function closePrev() {
    const prev = document.getElementById(OVERLAY_ID);
    if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
  }

  // ── Layout persistence (optional) ────────────────────────────
  function persistLayout(root, key) {
    try {
      const kpi = root.querySelector('.pk-fs-kpi');
      const table = root.querySelector('.pk-fs-table-zone');
      const state = {
        kpiHeight: kpi ? kpi.offsetHeight : null,
        kpiHidden: kpi ? kpi.style.display === 'none' : false,
        tableWidth: table ? table.offsetWidth : null,
        tableHidden: table ? table.style.display === 'none' : false
      };
      localStorage.setItem('pk-fs:' + key, JSON.stringify(state));
    } catch (_) {}
  }
  function restoreLayout(root, key) {
    try {
      const raw = localStorage.getItem('pk-fs:' + key);
      if (!raw) return;
      const s = JSON.parse(raw);
      const kpi = root.querySelector('.pk-fs-kpi');
      const table = root.querySelector('.pk-fs-table-zone');
      if (kpi) {
        if (s.kpiHidden) kpi.style.display = 'none';
        else if (s.kpiHeight) kpi.style.height = s.kpiHeight + 'px';
      }
      if (table) {
        if (s.tableHidden) table.style.display = 'none';
        else if (s.tableWidth) table.style.width = s.tableWidth + 'px';
      }
    } catch (_) {}
  }

  // ── Utils ────────────────────────────────────────────────────
  const esc = PK.esc;   // js/pk-core.js

  // ── Hot-swap content of an open overlay ──────────────────────
  // Use this instead of close+reopen when a user switches zone, view,
  // date, etc. Keeps the overlay container, the resize state, and the
  // ESC handler intact. Only the content (title, KPI, table, filters,
  // analysis, chart) is replaced.
  function pkUpdateContent(config) {
    const root = document.getElementById(OVERLAY_ID);
    if (!root) return false; // nothing open — caller should fall back to open
    try {
      // Title / subtitle
      const titleEl = root.querySelector('.pk-fs-title');
      const subtitleEl = root.querySelector('.pk-fs-subtitle');
      if (titleEl) titleEl.textContent = config.title || '';
      if (subtitleEl) subtitleEl.textContent = config.subtitle || '';

      // KPI strip
      const kpi = root.querySelector('.pk-fs-kpi');
      if (kpi) {
        kpi.innerHTML = (config.kpis && config.kpis.html) ? config.kpis.html : '';
      }

      // Filters
      const filters = root.querySelector('.pk-fs-filters');
      if (filters) {
        filters.innerHTML = (config.filters && config.filters.html) ? config.filters.html : '';
        if (config.filters && typeof config.filters.wire === 'function') {
          try { config.filters.wire(filters); }
          catch (e) { console.warn('[pk-fs] filters.wire failed', e); }
        }
      }

      // Analysis
      const analysis = root.querySelector('.pk-fs-analysis');
      if (analysis) {
        analysis.innerHTML = (config.analysis && config.analysis.html) ? config.analysis.html : '';
      }

      // Table
      const tableZone = root.querySelector('.pk-fs-table-zone');
      if (tableZone) {
        tableZone.innerHTML = (config.table && config.table.html) ? config.table.html : '';
      }

      // Chart — destroy the current one and rebuild via the same chartSource path
      const canvas = root.querySelector('.pk-fs-chart');
      if (canvas) {
        try { if (root._fsChart) root._fsChart.destroy(); } catch (_) {}
        root._fsChart = null;
        if (config.chartSource && typeof config.chartSource.rebuildInto === 'function') {
          root._fsChart = config.chartSource.rebuildInto(canvas);
        } else if (config.chartSource && config.chartSource.instance) {
          root._fsChart = cloneChartTo(canvas, config.chartSource.instance);
        }
      }

      // Filename stem (used by CSV/PNG exports) is stored on the overlay for later use
      root._fsConfig = config;

      // NOTE: we deliberately do NOT call autofitTable here. The user may
      // have resized or collapsed the KPI/table panels — running auto-fit
      // after every toggle would silently reset their layout. The user can
      // trigger autofit manually via the ⇆ Auto-fit button if needed.
      return true;
    } catch (e) {
      console.warn('[pk-fs] pkUpdateContent failed, falling back to close+open', e);
      return false;
    }
  }

  // ── Export ───────────────────────────────────────────────────
  window.pkOpenFullscreen = pkOpenFullscreen;
  window.pkCloseFullscreen = closeOverlay;
  window.pkUpdateContent = pkUpdateContent;
  // Helper for callers: open if closed, else update in place
  window.pkOpenOrUpdate = function(config) {
    const root = document.getElementById(OVERLAY_ID);
    if (root) {
      const ok = pkUpdateContent(config);
      if (ok) return;
    }
    pkOpenFullscreen(config);
  };
})();

// ════════════════════════════════════════════════════════════════════
// pkLegendFocusClick — shared legend click behaviour for multi-series
// line charts (DA Cross-zone, HMZ Lines, and any future cross-series view).
//
// Usage in Chart.js options:
//   legend: { onClick: (e, item, legend) => pkLegendFocusClick(e, item, legend) }
//
// Behaviour:
//   - 1st click on a dataset legend → focus that series (others dim to 25%)
//   - Re-click on the same series   → reset (all back to 100%)
//   - Click another series during focus → switch focus to the new one
//   - The dataset is never hidden — focus is purely an opacity change.
//
// State is stored on the chart instance under chart._pkFocusedIdx so it
// survives renders triggered by other handlers.
// ════════════════════════════════════════════════════════════════════
window.pkLegendFocusClick = function(e, legendItem, legend) {
  const chart = legend.chart;
  if (!chart || !chart.data || !Array.isArray(chart.data.datasets)) return;
  const idx = legendItem.datasetIndex;
  if (idx == null) return;

  const current = chart._pkFocusedIdx;
  const next = (current === idx) ? null : idx;
  chart._pkFocusedIdx = next;

  // Apply opacity rules. We modify borderColor by suffixing alpha when
  // the colour is a 6- or 8-char hex; we fall back to the original colour
  // when resetting (saved on first focus into dataset._pkOriginalBorder).
  chart.data.datasets.forEach((ds, i) => {
    if (ds._pkOriginalBorder === undefined) {
      ds._pkOriginalBorder = ds.borderColor;
      ds._pkOriginalBg     = ds.backgroundColor;
      ds._pkOriginalWidth  = ds.borderWidth;
    }
    if (next == null) {
      ds.borderColor     = ds._pkOriginalBorder;
      ds.backgroundColor = ds._pkOriginalBg;
      ds.borderWidth     = ds._pkOriginalWidth;
    } else if (i === next) {
      ds.borderColor     = ds._pkOriginalBorder;
      ds.backgroundColor = ds._pkOriginalBg;
      ds.borderWidth     = (ds._pkOriginalWidth || 2) + 0.5;
    } else {
      ds.borderColor     = _pkDimColour(ds._pkOriginalBorder, 0.25);
      ds.backgroundColor = _pkDimColour(ds._pkOriginalBg, 0.10);
      ds.borderWidth     = ds._pkOriginalWidth;
    }
  });
  chart.update();
};

// Dim a colour (hex #RRGGBB, rgba, or named) to a given alpha. Falls back
// to the original value when the input is not parseable.
function _pkDimColour(col, alpha) {
  if (col == null) return col;
  if (typeof col !== 'string') return col;
  // #RRGGBB
  const m = col.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    const r = parseInt(m[1].slice(0,2), 16);
    const g = parseInt(m[1].slice(2,4), 16);
    const b = parseInt(m[1].slice(4,6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  // rgba(r,g,b,a) — replace alpha
  const m2 = col.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+\s*)?\)$/i);
  if (m2) {
    return `rgba(${m2[1]},${m2[2]},${m2[3]},${alpha})`;
  }
  return col;
}

// ════════════════════════════════════════════════════════════════════
// pkPill — standard rounded-pill toggle button (14px radius, teal accent)
//
// Used for view-mode toggles inside sub-sections (HMZ Spread mode,
// HMZ Heatmap granularity, and any future similar control). Visually
// aligned with the dashboard's dominant pill pattern (Window pills,
// YoY submenu, CC Bands period, etc).
//
// Usage:
//   pkPill({
//     label: 'vs Ref',
//     active: true,
//     onClick: "setHmzSpreadMode('vsRef')",   // string for inline onclick=
//     dataAttr: 'data-hmz-sm="vsRef"',         // optional extra attrs
//   })
//
// Returns the raw HTML string of a <button>.
// ════════════════════════════════════════════════════════════════════
window.pkPill = function(opts) {
  const label    = opts.label ?? '';
  const active   = !!opts.active;
  const onClick  = opts.onClick ?? '';
  const dataAttr = opts.dataAttr ?? '';
  const title    = opts.title ? ` title="${opts.title}"` : '';

  const css = [
    'padding:4px 11px',
    'font-size:10px',
    'border-radius:14px',
    "font-family:'JetBrains Mono', monospace",
    'font-weight:600',
    'letter-spacing:.02em',
    'cursor:pointer',
    'transition:all .15s',
    active
      ? 'background:rgba(20,211,169,0.18);color:#14D3A9;border:1px solid rgba(20,211,169,0.45)'
      : 'background:transparent;color:var(--tx3);border:1px solid var(--bd)',
  ].join(';');

  return `<button ${dataAttr} onclick="${onClick}"${title} style="${css}">${label}</button>`;
};

// ════════════════════════════════════════════════════════════════════
// pkZoneChip — zone-coloured selection chip
//
// For picking one zone among N (baseline reference). Visually identifies
// the zone by its own colour. Visual standard across the dashboard.
//
// Usage:
//   pkZoneChip({
//     code: 'FR',
//     active: true,
//     color: '#14D3A9',                    // the zone's own colour
//     onClick: "setHmzBaseline('FR')",
//   })
// ════════════════════════════════════════════════════════════════════
window.pkZoneChip = function(opts) {
  const code    = opts.code ?? '';
  const active  = !!opts.active;
  const color   = opts.color || '#4A6280';
  const onClick = opts.onClick ?? '';
  const title   = opts.title ? ` title="${opts.title}"` : '';

  const css = active
    ? `padding:3px 9px;min-height:24px;box-sizing:border-box;border-radius:4px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;font-weight:600;letter-spacing:.03em;transition:all .15s;background:${color}22;color:${color};border:1px solid ${color}`
    : `padding:3px 9px;min-height:24px;box-sizing:border-box;border-radius:4px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;font-weight:600;letter-spacing:.03em;transition:all .15s;background:transparent;color:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.12)`;

  return `<button onclick="${onClick}"${title} style="${css}">${code}</button>`;
};

// ════════════════════════════════════════════════════════════════════
// pkFilterChip — neutral filter chip (rectangle 4px, teal accent)
//
// For filter dimensions that aren't zones (Period, Granularity used as filter,
// etc) but share the same compact rectangle shape as pkZoneChip so they sit
// next to zone chips harmoniously in the tabbar right-side filter area.
//
// Visually: same rectangle as pkZoneChip but the active state uses the brand
// teal (no zone colour), so it reads as a "view filter" not a "zone identity".
//
// Usage:
//   pkFilterChip({
//     label: '7D',
//     active: true,
//     onClick: "setCCBandsPeriod('7D')",
//   })
// ════════════════════════════════════════════════════════════════════
window.pkFilterChip = function(opts) {
  const label   = opts.label ?? '';
  const active  = !!opts.active;
  const onClick = opts.onClick ?? '';
  const title   = opts.title ? ` title="${opts.title}"` : '';

  const css = active
    ? `padding:3px 9px;min-height:24px;box-sizing:border-box;border-radius:4px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;font-weight:600;letter-spacing:.03em;transition:all .15s;background:rgba(20,211,169,0.13);color:#14D3A9;border:1px solid #14D3A9`
    : `padding:3px 9px;min-height:24px;box-sizing:border-box;border-radius:4px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;font-weight:600;letter-spacing:.03em;transition:all .15s;background:transparent;color:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.12)`;

  return `<button onclick="${onClick}"${title} style="${css}">${label}</button>`;
};

// ════════════════════════════════════════════════════════════════════
// pkPositionSubToggle — center a sub-toggle row pixel-perfect under the
// currently-active tab of a tabs-group.
//
// Usage:
//   pkPositionSubToggle({
//     tabsContainer: document.getElementById('hmz-tabs'),
//     subToggle: document.getElementById('hmz-sub-toggle'),
//     activeSelector: 'button.active',  // optional, defaults to '.active'
//   });
//
// The subToggle must be position:absolute inside a position:relative parent
// (typically the tabs-row container). The parent's top must leave room for
// the subToggle below the tabs (margin-bottom on tabs row, or fixed height).
// ════════════════════════════════════════════════════════════════════
window.pkPositionSubToggle = function(opts) {
  const tabsContainer = opts.tabsContainer;
  const subToggle     = opts.subToggle;
  if (!tabsContainer || !subToggle) return;
  const sel = opts.activeSelector || '.active';
  const activeTab = tabsContainer.querySelector(sel) || tabsContainer.querySelector('button');
  if (!activeTab) return;
  // Compute centre of the active tab, relative to the subToggle's positioning parent.
  const tabRect = activeTab.getBoundingClientRect();
  const offsetParent = subToggle.offsetParent || tabsContainer.parentElement;
  const parentRect = offsetParent.getBoundingClientRect();
  const centerX = tabRect.left + tabRect.width / 2 - parentRect.left;
  subToggle.style.left = centerX + 'px';
  subToggle.style.transform = 'translateX(-50%)';
};

// ════════════════════════════════════════════════════════════════════
// pkFsIsOpen(key) — detect whether the fullscreen overlay is currently open
// for a given handler. Uses data-fs-context attribute set by the handler.
//
// Known keys: 'historical' (HSZ), 'hmz' (HMZ), 'cc' (DA Cross-zone),
//             'daily-drill' (Daily Board row drill).
//
// Returns true if the overlay is present AND its data-fs-context matches.
// If key is omitted, returns true if any FS overlay is open.
// ════════════════════════════════════════════════════════════════════
window.pkFsIsOpen = function(key) {
  const overlay = document.getElementById('pk-fs-overlay');
  if (!overlay) return false;
  if (!key) return true;
  return overlay.getAttribute('data-fs-context') === key;
};

// ════════════════════════════════════════════════════════════════════
// pkBuildChartSource({ chartId, htmlContainerId, isHtmlView, scaleAxisFonts })
//
// Builds a standard chartSource handler that supports both Chart.js canvas
// views AND HTML/SVG views (Heatmap, Bands) in the same overlay.
//
// Parameters:
//   chartId          — id of the source Chart.js canvas (Charts registry key)
//   htmlContainerId  — id of the source DOM container for HTML/SVG views
//   isHtmlView       — function(): boolean — true when the current view
//                      should display the HTML mirror instead of Chart.js
//   scaleAxisFonts   — boolean (default true): upscale axis/legend fonts to
//                      13px for fullscreen readability
//   chartsRegistry   — function returning the charts registry (e.g. () => HIST.charts)
//
// Returns: { rebuildInto: (canvas) => Chart | null }
// ════════════════════════════════════════════════════════════════════
window.pkBuildChartSource = function(opts) {
  const chartId         = opts.chartId;
  const htmlContainerId = opts.htmlContainerId;
  const isHtmlView      = opts.isHtmlView || (() => false);
  const scaleAxisFonts  = opts.scaleAxisFonts !== false;
  const chartsRegistry  = opts.chartsRegistry || (() => null);
  const mirrorClass     = 'pk-fs-html-mirror';

  return {
    rebuildInto: (canvas) => {
      const isHtml = isHtmlView();
      console.log('[pkBuildChartSource] rebuildInto called', { chartId, isHtml, canvas: !!canvas });
      // ── HTML view: copy DOM from the inline container to a mirror ──
      if (isHtml) {
        const src = htmlContainerId ? document.getElementById(htmlContainerId) : null;
        console.log('[pkBuildChartSource] HTML view, src found:', !!src, 'src content len:', src ? src.innerHTML.length : 0);
        if (src && canvas && canvas.parentNode) {
          canvas.style.display = 'none';
          let mirror = canvas.parentNode.querySelector('.' + mirrorClass);
          if (!mirror) {
            mirror = document.createElement('div');
            mirror.className = mirrorClass;
            mirror.style.cssText = 'width:100%;height:100%;overflow:auto;background:var(--bg2);padding:8px';
            canvas.parentNode.appendChild(mirror);
          }
          mirror.innerHTML = src.innerHTML;
        }
        return null;
      }

      // ── Chart.js view: clone the source chart config ──
      if (canvas && canvas.parentNode) {
        const mirror = canvas.parentNode.querySelector('.' + mirrorClass);
        if (mirror) mirror.remove();
        canvas.style.display = '';
      }
      const registry = chartsRegistry();
      const srcChart = registry && chartId ? registry[chartId] : null;
      console.log('[pkBuildChartSource] Chart view, registry keys:', registry ? Object.keys(registry) : 'null', 'srcChart found:', !!srcChart);
      if (!srcChart || typeof Chart === 'undefined') return null;
      const cfg = {
        type: srcChart.config.type,
        data: JSON.parse(JSON.stringify(srcChart.config.data)),
        options: JSON.parse(JSON.stringify(srcChart.config.options || {})),
      };
      cfg.options.maintainAspectRatio = false;
      cfg.options.responsive = true;
      if (scaleAxisFonts) {
        cfg.options.scales = cfg.options.scales || {};
        Object.keys(cfg.options.scales).forEach(k => {
          const sc = cfg.options.scales[k];
          sc.ticks = sc.ticks || {};
          sc.ticks.font = Object.assign({}, sc.ticks.font || {}, { size: 13 });
          if (k === 'x') sc.ticks.autoSkipPadding = Math.max(sc.ticks.autoSkipPadding || 0, 14);
          if (sc.title) sc.title.font = Object.assign({}, sc.title.font || {}, { size: 13 });
        });
        cfg.options.plugins = cfg.options.plugins || {};
        cfg.options.plugins.legend = cfg.options.plugins.legend || {};
        cfg.options.plugins.legend.labels = Object.assign({}, cfg.options.plugins.legend.labels || {}, { font: { size: 13 } });
        cfg.options.plugins.tooltip = cfg.options.plugins.tooltip || {};
        cfg.options.plugins.tooltip.titleFont = Object.assign({}, cfg.options.plugins.tooltip.titleFont || {}, { size: 13 });
        cfg.options.plugins.tooltip.bodyFont = Object.assign({}, cfg.options.plugins.tooltip.bodyFont || {}, { size: 13 });
      }
      cfg.options.plugins = cfg.options.plugins || {};
      cfg.options.plugins.zoom = {
        zoom: {
          drag: { enabled: true, backgroundColor: 'rgba(20,211,169,0.15)', borderColor: 'rgba(20,211,169,0.6)', borderWidth: 1 },
          wheel: { enabled: false }, pinch: { enabled: true }, mode: 'xy'
        },
        pan: { enabled: false }
      };
      try {
        const chart = new Chart(canvas, cfg);
        canvas.addEventListener('dblclick', () => {
          if (chart && typeof chart.resetZoom === 'function') chart.resetZoom();
        });
        return chart;
      } catch (e) {
        console.warn('[pkBuildChartSource] chart build failed for ' + chartId, e);
        return null;
      }
    }
  };
};


