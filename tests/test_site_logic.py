"""
Site logic checked in a browser, value by value (tests/smoke.py checks that pages draw; this checks what they say):
French formats, table sorting on French numbers, chart colours, capture price, navigation, PPA pricer output.

    python3 tests/test_site_logic.py        (serves the repository itself on SMOKE_PORT + 1)
"""
import http.server, os, sys, threading, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('SMOKE_PORT', '8799')) + 1
fails = []


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else ' · ' + str(detail)[:300]))
    if not ok:
        fails.append(name)


def main():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{PORT}/index.html'
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={'width': 1440, 'height': 900})
        p.add_init_script("try { localStorage.setItem('pk-lang', 'fr') } catch (e) {}")
        errs = []
        p.on('pageerror', lambda e: errs.append(str(e)[:200]))
        p.goto(url)
        p.wait_for_timeout(8000)

        # ── French formats (js/i18n.js) ──
        t = lambda s: p.evaluate('s => PKI18n.tr(s)', s)
        check('1,234.5 € → 1 234,5 €', t('1,234.5 €') == '1 234,5 €', repr(t('1,234.5 €')))
        check('a translated text is not formatted twice', t(t('1.234 €')) == '1,234 €', repr(t(t('1.234 €'))))
        check('versions, codes and times left alone', t('v0.20.3 · Cal2027 · 07:42') == 'v0.20.3 · Cal2027 · 07:42', t('v0.20.3 · Cal2027 · 07:42'))
        check('template: computed sentence in French', t('Oct 2026 so far: 153.1 €/MWh · high · +76.8 vs 12-month mean')
              == 'oct. 2026 à date : 153,1 €/MWh · haut · +76,8 vs moyenne 12 mois', t('Oct 2026 so far: 153.1 €/MWh · high · +76.8 vs 12-month mean'))
        check('day and month names next to a date', t('Sat, 24 Oct 2026') == 'sam. 24 oct. 2026', t('Sat, 24 Oct 2026'))
        check('English label behind a French one (KPI colour rules)', p.evaluate("pkEN(PKI18n.tr('Market analysis'))") == 'Market analysis')

        # ── table sorting reads French numbers (js/libs.js sortGenericTable) ──
        order = p.evaluate("""(() => {
            const t = document.createElement('table'); t.innerHTML = '<thead><tr><th>v</th></tr></thead><tbody id="pk-t-sort"></tbody>';
            document.body.appendChild(t);
            const tb = t.querySelector('tbody');
            ['1 234,5', '−0,22', '12,5', '300'].forEach(v => { const tr = document.createElement('tr'); tr.innerHTML = '<td>' + v + '</td>'; tb.appendChild(tr); });
            sortGenericTable('pk-t-sort', 0, t.querySelector('th'));
            const r = [...tb.querySelectorAll('td')].map(td => td.textContent); t.remove(); return r; })()""")
        nums = [float(x.replace(' ', '').replace('−', '-').replace(',', '.')) for x in order]
        check('table sort on French numbers', nums in (sorted(nums), sorted(nums, reverse=True)), order)

        # ── chart colours: series 9 to 30 distinct (js/palette.js) ──
        lab = p.evaluate("_hexToLab('#14D3A9')")
        check('colour distance computed (Lab)', all(isinstance(v, (int, float)) for v in lab), lab)
        check('30 series, 30 colours', p.evaluate("new Set([...Array(30)].map((_, i) => getSeriesColor(i))).size") == 30)

        # ── capture price (js/analysis.js) ──
        cp = p.evaluate("_renCapture([10, 0, 30], [50, -10, 20])")
        check('capture price: output-weighted', abs(cp - 27.5) < 1e-9, cp)
        cp = p.evaluate("_renCapture([10, 10], [40, 40, 60, 60])")   # 4 prices for 2 output slots: averaged
        check('capture price: prices averaged on the output time step', abs(cp - 50) < 1e-9, cp)

        # ── navigation (js/nav-v2.js) ──
        p.evaluate("PKNav.go('tools/ppa')"); p.wait_for_timeout(1500)
        p.evaluate("PKNav.go('system/generation/outages')"); p.wait_for_timeout(1500)
        p.go_back(); p.wait_for_timeout(1200)
        check('Back goes to the previous page', p.evaluate("[location.hash, document.querySelector('.page.active').id]") == ['#tools/ppa', 'page-ppapricer'],
              p.evaluate("[location.hash, document.querySelector('.page.active').id]"))
        p.evaluate("history.pushState(null, '', '#nowhere/old'); dispatchEvent(new PopStateEvent('popstate'))"); p.wait_for_timeout(1200)
        check('unknown address: Today and a message', p.evaluate("[location.hash, !!document.querySelector('.pk-nv-notice')]") == ['#today', True])

        # ── pages whose code loads on first opening (js/pk-lazy.js): not loaded with Today, loaded and drawn when opened ──
        html = open(os.path.join(ROOT, 'index.html')).read()
        bundles = p.evaluate("PKLazy.BUNDLES")
        srcs = sorted({s for v in bundles.values() for s in v})
        check('lazy scripts: each exists and is not also loaded by index.html', all(os.path.exists(os.path.join(ROOT, s)) and f'src="{s}"' not in html for s in srcs), srcs)
        check('lazy scripts: each page id is a page', all(k in ('spiral', 'infographics') or f'id="page-{k}"' in html for k in bundles), list(bundles))
        check('lazy scripts: not loaded with the site', not p.evaluate("!!(window.PKReplay || window.PKMap || window.L || window.PKSpiral)"))
        p.evaluate("PKNav.go('system/replay')"); p.wait_for_timeout(2500)
        check('lazy page: its code loads and the page opens', p.evaluate("[!!window.PKReplay, document.querySelector('.page.active').id, location.hash]") == [True, 'page-replay', '#system/replay'],
              p.evaluate("[!!window.PKReplay, document.querySelector('.page.active').id, location.hash]"))
        p.evaluate("window.showPage('map')"); p.wait_for_timeout(3500)
        check('lazy page through showPage (search, links): Leaflet and the map drawn', p.evaluate("[!!window.L, !!window.PKMap, document.querySelector('.page.active').id, !!document.querySelector('#page-map .leaflet-container')]") == [True, True, 'page-map', True],
              p.evaluate("[!!window.L, !!window.PKMap, document.querySelector('.page.active').id, !!document.querySelector('#page-map .leaflet-container')]"))
        sp = p.evaluate("(async () => { const h = document.createElement('div'); document.body.appendChild(h); await PKW.get('fr-spiral').html(h); const n = h.querySelectorAll('canvas').length; h.remove(); return n; })()")
        check('dashboard widget drawn with a page\'s code (fr-spiral loads js/spiral.js)', sp > 0, sp)

        # ── menu: a group's name folds and unfolds its pages without leaving the page ──
        p.evaluate("PKNav.go('markets/spot/negative')"); p.wait_for_timeout(1200)
        isopen = lambda: p.evaluate("document.querySelector('.pk-nav-wrap[data-entry=\"markets/spot\"]').classList.contains('open')")
        p.click('.pk-nav-group[data-route="markets/spot"]'); p.wait_for_timeout(400); a1 = isopen()
        p.click('.pk-nav-group[data-route="markets/spot"]'); p.wait_for_timeout(400); a2 = isopen()
        check('menu: a group name folds then unfolds, the page stays', (a1, a2, p.evaluate("location.hash")) == (False, True, '#markets/spot/negative'), (a1, a2))

        # ── PPA pricer: the four methods give a price, all in a plausible range ──
        p.evaluate("PKNav.go('tools/ppa')"); p.wait_for_timeout(9000)
        vals = p.evaluate("[...document.querySelectorAll('#pp-resbar .pp-rb b')].map(b => parseFloat(b.textContent.replace(/[\\s\\u202f]/g, '').replace(',', '.')))")
        check('PPA pricer: at least 3 methods priced', len([v for v in vals if v == v]) >= 3, vals)
        check('PPA pricer: prices between 0 and 300 €/MWh', all(0 < v < 300 for v in vals if v == v), vals)

        # ── Today: a tile opens its chart full size over the page; Esc closes it and the page stays ──
        p.evaluate("PKNav.go('today')"); p.wait_for_timeout(4000)
        t = p.locator('.mrn2-tile[data-tile]').first
        if t.count():
            t.click(); p.wait_for_timeout(800)
            opened = p.evaluate("document.getElementById('pk-tw').hidden === false && !!Chart.getChart(document.getElementById('pk-tw-chart'))")
            p.keyboard.press('Escape'); p.wait_for_timeout(600)
            check('Today: a tile opens its chart, Esc closes it, the page stays', opened and p.evaluate("[document.getElementById('pk-tw').hidden, location.hash]") == [True, '#today'], opened)

        # ── market pages: the day-ahead FR tile opens its history full size, at least 300 px high ──
        p.evaluate("PKNav.go('markets/spot')"); p.wait_for_timeout(3500)
        if p.locator('#kpicard-fr').count() and p.locator('#kpicard-fr').is_visible():
            p.locator('#kpicard-fr').click(); p.wait_for_timeout(1500)
            st = p.evaluate("(() => { const ch = Chart.getChart(document.getElementById('pk-tw-chart')); return ch ? [ch.data.datasets[0].data.filter(v => v != null).length, document.querySelector('.pk-tw-cw').getBoundingClientRect().height] : null; })()")
            p.keyboard.press('Escape'); p.wait_for_timeout(500)
            check('market tile: the FR day-ahead tile opens a year of history, chart 300 px or more', bool(st) and st[0] > 200 and st[1] >= 300 and p.evaluate("location.hash") == '#markets/spot', st)

        # ── notes: N opens the panel, a note aimed at a chart is saved (this browser, not signed in) with its context and a pin ──
        p.evaluate("PKNav.go('renewables/capture')"); p.wait_for_timeout(800)
        p.evaluate("document.body.focus()"); p.keyboard.press('n'); p.wait_for_timeout(300)
        check('notes: key N opens the panel', p.locator('#pk-notes').is_visible())
        p.click('#pk-notes [data-a=aim]')
        # the first chart drawn on the page (one may hide itself while its data is not out yet); wait for it rather than a
        # fixed delay, the hosted runner draws more slowly
        p.wait_for_function("[...document.querySelectorAll('.page.active canvas[id]')].some(c => c.getBoundingClientRect().height > 50 && window.Chart && Chart.getChart(c))", timeout=10000)
        cid = p.evaluate("[...document.querySelectorAll('.page.active canvas[id]')].find(c => c.getBoundingClientRect().height > 50 && window.Chart && Chart.getChart(c)).id")
        p.evaluate(f"document.getElementById('{cid}').scrollIntoView({{block: 'center'}})"); p.wait_for_timeout(300)
        bb = p.locator('#' + cid).bounding_box(); p.mouse.click(bb['x'] + 40, bb['y'] + 40); p.wait_for_timeout(300)
        p.fill('#pk-note-txt', 'test note'); p.keyboard.press('Control+Enter'); p.wait_for_timeout(500)
        n = p.evaluate("PKNotes.list().slice(-1)[0] || {}")
        check('notes: saved with page, address, element and settings', n.get('route') == 'renewables/capture' and n.get('target_id') == cid and n.get('page') and 'ren-country' in (n.get('settings') or {}), n)
        check('notes: a pin on the element', p.locator('.pk-note-pin').count() >= 1)
        p.keyboard.press('Escape')

        # ── shared dashboard address left alone ──
        q = b.new_page(); q.goto(url + '#solo=jAAAA'); q.wait_for_timeout(5000)
        check('#solo= address not rewritten', q.evaluate("location.hash").startswith('#solo='), q.evaluate("location.hash"))

        # ── public page (js/gate.js, on locally with ?pkgate=1): a visitor goes to the landing page; shared dashboards stay open ──
        g = b.new_page(viewport={'width': 1440, 'height': 900})
        g.on('pageerror', lambda e: errs.append(f"landing: {e}"))
        g.goto(url + '?pkgate=1#markets/spot'); g.wait_for_timeout(6000)
        st = g.evaluate("""[location.pathname, document.documentElement.classList.contains('pk-nodata'), String(window.PK && window.PK.tom && window.PK.tom.avg || ''),
            !!(window.Chart && Chart.getChart(document.getElementById('c-map'))), !!document.getElementById('signin')]""")
        check('public page: a visitor is sent to landing.html, figures loaded, Europe map drawn, sign-in form', st[0].endswith('/landing.html') and not st[1] and st[2].strip() != '' and st[3] and st[4], st)
        g2 = b.new_page(); g2.goto(url + '?pkgate=1#solo=jAAAA'); g2.wait_for_timeout(4000)
        check('public page: a shared dashboard (#solo=) opens without it', not g2.evaluate("document.documentElement.classList.contains('pk-public')"))
        check('no JavaScript error', not errs, errs)
        b.close()
    srv.shutdown()
    print('FAILED' if fails else 'PASSED', f'({len(fails)} failed)')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
