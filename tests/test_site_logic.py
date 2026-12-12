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
# what the main page did just before a failure (11 Dec. 2026: once in CI, « Execution context was destroyed » during the
# fr-spiral check, never seen locally): each navigation the page asked for, with Chromium's reason, and its console
# errors; printed only when the run stops on an exception, so the next occurrence names its cause. That one was not a
# navigation but the browser's inspector dropping the promise it awaited (12 Dec. 2026, see page_await); the log stays
# for any other stop
navlog = []


def explain(p):
    """after « Execution context was destroyed »: let the events come in, then ask the new document how it was opened
    (reload, back_forward or navigate), from where, and what the page and the browser said just before"""
    try:
        p.wait_for_timeout(1500)
        navlog.append('now at · ' + p.url)
        navlog.append('new document · ' + str(p.evaluate("(() => { const n = performance.getEntriesByType('navigation')[0] || {}; return [n.type, n.name, document.referrer, document.readyState, history.length]; })()")))
    except Exception as e:
        navlog.append('could not ask the page: ' + str(e)[:200])


def page_await(p, expr, timeout_ms=30000):
    """the value of an async page expression, waited for from here: the page keeps the promise and its outcome, read
    with short synchronous evaluates. Not p.evaluate(async …): the browser's inspector (Chromium 130 with Playwright
    1.48) holds the promise it awaits for an evaluate only weakly, and a garbage collection that runs after the promise
    has settled but before the inspector's own callback answers « Promise was collected », which Playwright rewrites as
    « Execution context was destroyed, most likely because of a navigation » although nothing navigated. It hit the
    fr-spiral check on CI (10-12 Dec. 2026, 1 run in 2 to 4): the widget's first drawing reads every hourly price since
    2019 (tens of MB allocated) and the heap left by the earlier pages makes a collection likely right then. Reproduced
    locally with a smaller V8 heap (--js-flags=--max-old-space-size=256, 8 browsers in parallel): the page's own trace
    showed the promise resolved, then the inspector reported it collected. Upstream V8 now holds it strongly."""
    p.evaluate("""e => { const s = window.__pkAwait = { done: false }, fail = err => { s.err = String((err && err.stack) || err); s.done = true; };
        let r; try { r = (0, eval)(e); } catch (err) { fail(err); return; }
        Promise.resolve(r).then(v => { s.v = v; s.done = true; }, fail); }""", expr)
    for _ in range(max(1, timeout_ms // 100)):
        s = p.evaluate("(() => { const s = window.__pkAwait; return s && s.done ? { v: s.v === undefined ? null : s.v, err: s.err || null } : null; })()")
        if s is not None:
            if s['err']:
                raise RuntimeError('page expression failed: ' + s['err'][:300])
            return s['v']
        p.wait_for_timeout(100)
    raise TimeoutError(f'page expression still running after {timeout_ms} ms: {expr[:120]}')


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
        cdp = p.context.new_cdp_session(p); cdp.send('Page.enable')
        cdp.on('Page.frameRequestedNavigation', lambda e: navlog.append(f"requested · {e.get('reason')} · {e.get('disposition')} · {e.get('url')}"))
        p.on('framenavigated', lambda f: navlog.append('navigated · ' + f.url) if f == p.main_frame else None)
        p.on('console', lambda m: navlog.append(f'console {m.type} · {m.text[:200]}') if m.type in ('error', 'warning') else None)
        p.on('crash', lambda *_: navlog.append('page crashed (renderer)'))
        cdp.on('Inspector.targetCrashed', lambda e: navlog.append('target crashed'))
        cdp.on('Page.frameScheduledNavigation', lambda e: navlog.append(f"scheduled · {e.get('reason')} · {e.get('url')}"))
        cdp.on('Page.frameStartedLoading', lambda e: navlog.append('started loading · ' + str(e.get('frameId'))[:8]))
        errs = []
        p.on('pageerror', lambda e: errs.append(str(e)[:200]))
        # diagnosis of a rare CI failure (« Execution context was destroyed » at the spiral widget, since 10 Dec. 2026):
        # log every full navigation and a crash of the page, so the next failure says what happened
        p.on('framenavigated', lambda f: print('  nav ', f.url[:160]) if f == p.main_frame else None)
        p.on('crash', lambda _: print('  PAGE CRASHED'))
        p.on('console', lambda m: print('  console', m.type, m.text[:160]) if m.type in ('error',) and 'spiral' in m.text.lower() else None)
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
        try:
            sp = page_await(p, "(async () => { const h = document.createElement('div'); document.body.appendChild(h); await PKW.get('fr-spiral').html(h); const n = h.querySelectorAll('canvas').length; h.remove(); return n; })()")
        except Exception:
            explain(p)
            raise
        check('dashboard widget drawn with a page\'s code (fr-spiral loads js/spiral.js)', sp > 0, sp)

        # ── menu (the site's layout): the open page's section is shown with the page marked; its own section's button
        # keeps the page; another section's button opens that section on its first page (owner, 30 Nov. 2026) ──
        p.evaluate("PKNav.go('markets/spot/negative')"); p.wait_for_timeout(1200)
        shown = lambda: p.evaluate("(() => { const s = document.querySelector('.pkb-pane .pkb-sec:not([hidden])'); return s ? s.dataset.sec : null; })()")
        marked = lambda: p.evaluate("(() => { const a = document.querySelector('.pkb-pane .pkb-sec:not([hidden]) a.pkb-item.on'); return a ? a.dataset.route : null; })()")
        m0 = (shown(), marked())
        sec0 = m0[0] or 'elec'
        p.click(f'.pkb-rail-b[data-sec="{sec0}"]'); p.wait_for_timeout(500)
        m1 = (shown(), marked(), p.evaluate("location.hash"))
        other = p.evaluate(f"[...document.querySelectorAll('.pkb-rail-b')].map(b => b.dataset.sec).find(s => s !== '{sec0}' && s !== 'home')")
        p.click(f'.pkb-rail-b[data-sec="{other}"]'); p.wait_for_timeout(1500)
        m2 = (shown(), marked(), p.evaluate("location.hash"))
        check('menu: the page\'s section shown with the page marked, its button keeps the page, another opens its first page',
              m0[1] == 'markets/spot/negative' and m1 == (sec0, 'markets/spot/negative', '#markets/spot/negative')
              and m2[0] == other and m2[1] is not None and m2[2] == '#' + m2[1], (m0, m1, m2))
        # the previous layout (offered until 24 Dec. 2026, ?classic=1): a group's name folds and unfolds its pages without leaving the page
        c = b.new_page(viewport={'width': 1440, 'height': 900})
        c.goto(url + '?classic=1#markets/spot/negative'); c.wait_for_timeout(3000)
        isopen = lambda: c.evaluate("document.querySelector('.pk-nav-wrap[data-entry=\"markets/spot\"]').classList.contains('open')")
        c.click('.pk-nav-group[data-route="markets/spot"]'); c.wait_for_timeout(400); a1 = isopen()
        c.click('.pk-nav-group[data-route="markets/spot"]'); c.wait_for_timeout(400); a2 = isopen()
        check('menu (previous layout): a group name folds then unfolds, the page stays', (a1, a2, c.evaluate("location.hash")) == (False, True, '#markets/spot/negative'), (a1, a2))
        check('previous layout: one link back to the new one, no « bêta » button', c.evaluate("[!!document.querySelector('.pk-nv-layout'), document.documentElement.classList.contains('pk-beta'), !!document.getElementById('pk-beta-btn')]") == [True, False, False])
        c.close()

        # ── the layout and the start page (owner, 10 Dec. 2026): the new layout for everyone, an empty address opens the
        # reader's start page (Home by default); a stored choice of the previous version is kept until 24 Dec. 2026 only ──
        def opening(init='', addr=''):
            q = b.new_page(viewport={'width': 1440, 'height': 900})
            q.add_init_script("try { localStorage.setItem('pk-lang', 'fr'); " + init + " } catch (e) {}")
            q.goto(url + addr); q.wait_for_timeout(3500)
            r = q.evaluate("[document.documentElement.classList.contains('pk-beta'), location.hash, !!document.getElementById('pk-beta-btn'), !!document.querySelector('.pk-beta-note'), (document.querySelector('.pkb-classic') || {}).textContent || null]")
            q.close()
            return r
        check('empty address: the new layout on Home, no « bêta » button or notice, « Ancienne version » at the foot of the menu', opening() == [True, '#home', False, False, 'Ancienne version'], opening())
        check('start page chosen: Today', opening("localStorage.setItem('pk-start', 'today');")[:2] == [True, '#today'])
        check('start page chosen: My dashboards', opening("localStorage.setItem('pk-start', 'dashboards');")[:2] == [True, '#dashboards'])
        check('old ?beta=1 link: the site as usual', opening('', '?beta=1')[:2] == [True, '#home'])
        check('previous version chosen (stored 0): kept before 24 Dec. 2026', opening("localStorage.setItem('pk-beta', '0'); Date.now = () => Date.parse('2026-12-24T23:00:00+01:00');")[:2] == [False, '#today'])
        check('previous version chosen (stored 0): ignored from 25 Dec. 2026, no link', opening("localStorage.setItem('pk-beta', '0'); Date.now = () => Date.parse('2026-12-25T00:30:00+01:00');") == [True, '#home', False, False, None])

        # ── favourite zones (owner, decision D11, 10 Dec. 2026): 1 to 3 zones kept in this browser (pk-fav-zones); their
        # prices first on Home and Today, zone filters open on the first one, new alerts offered on them; none = as before ──
        def favs(init='', route='home', wait=6000, js='null'):
            q = b.new_page(viewport={'width': 1440, 'height': 900})
            q.add_init_script("try { localStorage.setItem('pk-lang', 'fr'); " + init + " } catch (e) {}")
            q.goto(url + '#' + route); q.wait_for_timeout(wait)
            r = q.evaluate("""(() => ({
                list: window.PKFav ? PKFav.list() : null, top: (document.getElementById('pk-zone') || {}).value,
                home: [...document.querySelectorAll('#pkh .pkh-chips .pkh-st .kl')].map(e => e.textContent.trim()).filter(t => /^★?Spot /.test(t)),
                ask: !!document.querySelector('#pkh .pkh-fav-ask'),
                today: [...document.querySelectorAll('#mrn-q-fav .mrn-fav-n')].map(e => e.textContent.trim()),
                days: [...document.querySelectorAll('#mrn-quick .mrn-3d .mu-day-t')].map(e => e.textContent.split('·')[0].trim()).slice(0, 1),
                spt: (document.getElementById('spt-zone') || {}).value || null }))()""")
            r['js'] = q.evaluate(js)
            q.close()
            return r
        alertZones = "(() => { PKAlerts.open(); const m = document.getElementById('pk-alert-modal'); if (!m) return null; const z = [...m.querySelectorAll('#pk-al-zones input')]; const r = { first: z.slice(0, 3).map(i => i.value), on: z.filter(i => i.checked).map(i => i.value), cal: m.querySelector('#pk-al-cc').value }; m.remove(); return r; })()"
        F3 = "localStorage.setItem('pk-fav-zones', JSON.stringify(['DE_LU', 'FR', 'BE']));"
        n0 = favs(js=alertZones)
        check('favourites: none set, the site as before (zone Europe, one France spot tile, no star, the prompt shown, alerts on France)',
              n0['list'] == [] and n0['top'] == 'all' and n0['home'] == ['Spot France'] and n0['ask'] and n0['js'] and n0['js']['on'] == ['FR'] and n0['js']['cal'] == 'FR', n0)
        check('favourites: the prompt dismissed stays away', not favs("localStorage.setItem('pk-fav-prompt', 'off');")['ask'])
        check('favourites: the prompt is shown on one visit only, never again (owner, 11 Dec. 2026)', not favs("localStorage.setItem('pk-fav-prompt-n', '1');")['ask'])
        check('favourites: within that first visit the prompt stays (Home rebuilt)', favs("sessionStorage.setItem('pk-fav-seen', '1'); localStorage.setItem('pk-fav-prompt-n', '1');")['ask'])
        f3 = favs(F3, js=alertZones)
        check('favourites: Home shows their spot first, in the reader\'s order, marked ★', f3['home'][:3] == ['★Spot Allemagne', '★Spot France', '★Spot Belgique'] and not f3['ask'], f3)
        check('favourites: the zone at the top opens on the first one (nothing chosen there)', f3['top'] == 'DE', f3['top'])
        check('favourites: the alert form offers them first and ticked, the Cal on the first country', f3['js'] and f3['js']['first'] == ['DE_LU', 'FR', 'BE'] and f3['js']['on'] == ['DE_LU', 'FR', 'BE'] and f3['js']['cal'] == 'DE', f3['js'])
        check('favourites: a zone chosen at the top is kept', favs(F3 + "localStorage.setItem('pk-scope', 'all');")['top'] == 'all')
        t3 = favs(F3, 'today', 9000)
        check('favourites: Today shows their prices first, and the three days on the first one', t3['today'] == ['★Allemagne', '★France', '★Belgique'] and t3['days'] == ['Allemagne'], t3)
        t0 = favs('', 'today', 9000)
        check('favourites: none set, Today as before (no strip, the three days on France)', t0['today'] == [] and t0['days'] == ['France'], t0)
        pz = "(() => { toggleStrongSection('hs-spot-trend'); return document.getElementById('spt-zone').value; })()"
        check('favourites: a page\'s zone filter opens on the first favourite (zone Europe at the top)', favs("localStorage.setItem('pk-fav-zones', '[\"CZ\",\"FR\"]');", 'markets/spot', 7000, pz)['js'] == 'CZ')
        check('favourites: none set, the page\'s zone filter as before (France)', favs('', 'markets/spot', 7000, pz)['js'] == 'FR')
        check('favourites: order puts them first, the rest as they were', p.evaluate("(() => { localStorage.setItem('pk-fav-zones', '[\"BE\",\"NL\"]'); const r = PKFav.order(['FR', 'DE_LU', 'NL', 'BE', 'ES']); localStorage.removeItem('pk-fav-zones'); return [r, PKFav.order(['FR', 'DE_LU', 'NL'])]; })()")
              == [['BE', 'NL', 'FR', 'DE_LU', 'ES'], ['FR', 'DE_LU', 'NL']])

        # ── PPA pricer: the four methods give a price, all in a plausible range ──
        p.evaluate("PKNav.go('tools/ppa')"); p.wait_for_timeout(9000)
        vals = p.evaluate("[...document.querySelectorAll('#pp-resbar .pp-rb b')].map(b => parseFloat(b.textContent.replace(/[\\s\\u202f]/g, '').replace(',', '.')))")
        check('PPA pricer: at least 3 methods priced', len([v for v in vals if v == v]) >= 3, vals)
        check('PPA pricer: prices between 0 and 300 €/MWh', all(0 < v < 300 for v in vals if v == v), vals)

        # ── Today: a tile opens its chart full size over the page; Esc closes it and the page stays ──
        p.evaluate("PKNav.go('today')"); p.wait_for_timeout(4000)
        t = p.locator('.mrn2-tile[data-tile]:visible').first   # the tiles shown (the site's layout also keeps a hidden « Coup d’œil » set)
        check('Today: tiles shown', t.count() > 0)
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

        # ── every chart says when its data is from, next to its source; a late one turns to a warning (js/pk-chart-system.js, pkFresh) ──
        da = p.evaluate("(() => { const e = document.querySelector('#pkb-da-chart .pk-fresh'); return e ? e.textContent : null; })()")
        check('Day-ahead: the main chart says when its latest price is from', bool(da) and da.lstrip('⚠ ').startswith('données '), da)
        fr = p.evaluate("""(() => {
            const host = document.querySelector('.page.active') || document.body, out = {};
            const iso = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
            const card = (id, labels, data, opt) => {
              const c = document.createElement('div'); c.className = 'chart-container fuel-card';
              c.innerHTML = '<div class="fuel-card-head"><div><div class="table-title">t</div></div><span class="source-badge">ENTSO-E</span></div><div style="height:120px"><canvas id="' + id + '"></canvas></div>';
              host.appendChild(c);
              const ch = new Chart(document.getElementById(id), { type: 'line', data: { labels, datasets: [{ label: 'x', data }] }, options: { animation: false, plugins: { pkFresh: opt === undefined ? {} : opt } } });
              const e = c.querySelector('.source-badge .pk-fresh'), r = e ? [e.textContent, e.classList.contains('pk-fresh-late')] : null;
              ch.destroy(); c.remove(); return r;
            };
            const days = n => [...Array(10)].map((_, i) => iso(Date.now() - (n + 9 - i) * 864e5));
            out.fresh = card('pkt-fresh-a', days(0), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
            out.stale = card('pkt-fresh-b', days(6), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
            PK_FRESH.files['history/reserves_fr.json'] = { updated: new Date(Date.now() - 3 * 864e5).toISOString() };
            out.file = card('pkt-fresh-c', ['FR', 'DE', 'BE'], [1, 2, 3], { file: 'history/reserves_fr.json' });
            out.off = card('pkt-fresh-d', days(0), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], false);
            return out; })()""")
        check('freshness: a chart card shows « données au » its latest day, in the normal tone', bool(fr['fresh']) and fr['fresh'][0].startswith('données au ') and not fr['fresh'][1], fr['fresh'])
        check('freshness: a daily series 6 days old shows the warning', bool(fr['stale']) and fr['stale'][0].startswith('⚠ données au ') and fr['stale'][1], fr['stale'])
        check('freshness: a stale data file (its updated past the watchdog limit) shows the warning', bool(fr['file']) and fr['file'][0].startswith('⚠ mis à jour le ') and fr['file'][1], fr['file'])
        check('freshness: a chart can opt out (tools, simulations)', fr['off'] is None, fr['off'])
        da_rule = p.evaluate("""(() => { const P = PK_FRESH.parse, L = PK_FRESH.lateness, today = P('2026-12-11 23:45');
            return [L(today, 'da', P('2026-12-11 13:00')), L(today, 'da', P('2026-12-11 15:00')), L(P('2026-12-12 23:45'), 'da', P('2026-12-11 15:00')),
                    L(P('2026-12-08'), 'day', P('2026-12-11 12:00')), L(P('2026-12-09'), 'day', P('2026-12-11 12:00')), L(P('Fri 11 Dec · 23:45'), 'sub', P('2026-12-11 15:00'))]; })()""")
        check('freshness rules: J+1 day-ahead due by 14:30, a daily series late past 2 days, hours read from « 11 Dec · 23:45 »',
              da_rule == [None, 'da1', None, 'day', None, None], da_rule)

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
    try:
        sys.exit(main())
    except Exception:
        print('── the page just before it stopped (last 40 events) ──')
        print('\n'.join(navlog[-40:]))
        raise
