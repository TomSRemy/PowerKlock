"""
The beta (?beta=1) loses nothing the current site offers (zero-loss audit of 6 Dec. 2026), checked in a browser:
  · every old view address (#route?v=<n>, written by the current site and shared) opens the same view in the beta:
    the view of the same English name, or the beta view that holds that view's sections;
  · the beta's own view addresses (?view=<name>) reopen their view;
  · per-account menu limits (js/gate.js) hide the beta menu's pages and refuse their addresses;
  · the quick search (Ctrl+K) of the French beta finds pages by their English and French names;
  · a shared dashboard (#solo=) shows no beta notice;
  · Régions keeps its zoom, Mix de production its France figures, past days and series, the PPA summary its weather price.

    python3 tests/test_beta_parity.py        (serves the repository itself on SMOKE_PORT + 4)
"""
import functools
import http.server
import os
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('SMOKE_PORT', '8799')) + 4
fails = []


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else ' · ' + str(detail)[:400]))
    if not ok:
        fails.append(name)


# the view on screen: its English label (js/views.js) and the sections it shows
ON_SCREEN = """() => {
  const pg = document.querySelector('.page.active'); if (!pg) return null;
  const bar = [...pg.querySelectorAll('.pr-tabs-bar .pk-views')].find(b => b.pkViews);
  if (!bar) return { page: pg.id, label: null, n: 0 };
  const v = bar.pkViews, i = v.cur();
  const shown = v.ids[i].filter(id => { const e = document.getElementById(id); return e && e.style.display !== 'none'; });
  const top = [...bar.querySelectorAll('.tab-btn')].filter(b => b.offsetParent !== null).length;
  return { page: pg.id, key: bar.dataset.pkViewKey, label: v.labels[i], labels: v.labels, shown, n: top, hash: location.hash };
}"""


# views the beta left on purpose (owner): Today keeps its Expert view only (Quick look and Discovery: js/beta.js), and the
# France system page became the Power system overview with its figures under Generation (js/nav-v2.js MOVED)
RETIRED = {'today', 'system/france'}


def open_hash(p, h, wait=1400):
    p.evaluate(f"history.pushState(null, '', '#{h}'); dispatchEvent(new PopStateEvent('popstate'))")
    p.wait_for_timeout(wait)


def main():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{PORT}/index.html'
    errs = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()

        def page(beta, lang='fr'):
            p = b.new_page(viewport={'width': 1440, 'height': 900})
            p.add_init_script(f"try {{ localStorage.setItem('pk-lang', '{lang}'); localStorage.setItem('pk-beta', '{1 if beta else 0}') }} catch (e) {{}}")
            p.on('pageerror', lambda e: errs.append(('beta ' if beta else 'current ') + str(e)[:200]))
            p.goto(url + ('?beta=1' if beta else '?beta=0'))
            p.wait_for_timeout(8000)
            return p

        # ── 1 · old view addresses: what the current site opens for #route?v=n ──
        cur = page(False)
        routes = cur.evaluate("PKNav.entries().map(e => e.route)")
        old = {}
        for r in routes:
            open_hash(cur, r)
            s = cur.evaluate(ON_SCREEN)
            if not s or not s['label'] or s['n'] < 2:
                continue
            for n in range(1, s['n']):
                open_hash(cur, f'{r}?v={n}', 1200)
                t = cur.evaluate(ON_SCREEN)
                if t and t['hash'] == f'#{r}?v={n}':   # the current site wrote this address itself
                    old[f'{r}?v={n}'] = t
        cur.close()
        check('old view addresses found on the current site', len(old) >= 30, len(old))

        beta = page(True)
        bad = []
        for h, want in old.items():
            if h.split('?')[0] in RETIRED:
                continue
            open_hash(beta, h, 1600)
            got = beta.evaluate(ON_SCREEN)
            if not got or not got['label']:
                # a view that became a page of its own (note 49): the page shows the view's sections
                vis = beta.evaluate("ids => ids.filter(id => { const e = document.getElementById(id); return e && e.offsetParent !== null; })", want['shown'])
                if not vis:
                    bad.append((h, want['label'], got and got['page']))
                continue
            if want['label'] in got['labels']:
                if got['label'] != want['label']:
                    bad.append((h, want['label'], got['label']))
            elif not set(want['shown']) & set(got['shown']):
                bad.append((h, want['label'], got['label'], want['shown'], got['shown']))
        check(f'old ?v= addresses open the same view in the beta ({len(old)} addresses)', not bad, bad)
        # views of the current site that became other pages of the beta (js/nav-v2.js VMOVED): the Renewables views shared
        # under #renewables/capture and #renewables/m0 (0 Daily, 1 History, 2 M0 & tenders, 3 Cannibalisation, 4 Forward
        # capture, 5 Europe) and the BESS index (view 6), audit E2 of 6 Dec. 2026: [old address, new page, view on screen]
        moved = [('renewables/capture?v=0', 'renewables/production', 'Daily'), ('renewables/capture?v=2', 'renewables/m0', 'M0 & tenders'),
                 ('renewables/m0?v=0', 'renewables/production', 'Daily'), ('renewables/m0?v=1', 'renewables/capture', 'Capture rates'),
                 ('renewables/m0?v=3', 'renewables/capture', 'Capture rates'), ('renewables/m0?v=4', 'renewables/capture', 'Forward capture'),
                 ('renewables/m0?v=5', 'renewables/capture', 'Compare countries'), ('markets/bess?v=6', 'tools/bess-index', 'Index'),
                 ('tools/bess?v=6', 'tools/bess-index', 'Index')]
        bad = []
        for h, route, label in moved:
            open_hash(beta, 'markets/spot', 1200)
            open_hash(beta, h, 2200)
            got = beta.evaluate(ON_SCREEN)
            if not got or got['label'] != label or not got['hash'].split('?')[0] == '#' + route:
                bad.append((h, route, label, got and got['hash'], got and got['label']))
        check(f'old addresses of views that became pages open those pages ({len(moved)} addresses)', not bad, bad)

        # the beta's own addresses: a view chosen in the bar is written by name and reopens it
        open_hash(beta, 'tools/ppa', 2500)
        beta.evaluate("[...document.querySelectorAll('.page.active .pk-subviews .tab-btn')].find(b => pkEN(b.textContent) === 'Weather simulation').click()")
        beta.wait_for_timeout(600)
        h = beta.evaluate("location.hash")
        open_hash(beta, 'markets/spot', 1500)
        open_hash(beta, h.lstrip('#'), 1800)
        got = beta.evaluate(ON_SCREEN)
        check('beta: a view is written by name and its address reopens it', h == '#tools/ppa?view=weather-simulation' and got['label'] == 'Weather simulation', (h, got and got['label']))

        # ── 6 · quick search of the French beta: English names, French names, synonyms ──
        def first_page(q):
            beta.evaluate("PKSearch.open()"); beta.wait_for_timeout(200)
            beta.fill('#pk-search input', q); beta.wait_for_timeout(250)
            r = beta.evaluate("[...document.querySelectorAll('#pk-search .pk-s-row')].filter(r => r.querySelector('.pk-s-k.page')).map(r => r.querySelector('.pk-s-l').textContent)")
            beta.keyboard.press('Escape')
            return r
        for q, want in [('forward', 'Prix à terme'), ('replay', 'Rejouer une journée'), ('news', 'Actualités'), ('météo', 'Prévisions'),
                        ('meteo', 'Prévisions'), ('capture', 'Capture et cannibalisation'), ('weather', 'Prévisions')]:
            r = first_page(q)
            check(f'beta search « {q} » finds the page « {want} »', any(want in x for x in r[:4]), r[:6])
        # pages people name in their own words (audit E8, 6 Dec. 2026): the first page found
        for q, want in [('spot', 'Day-ahead'), ('jeux', 'Jeux'), ('agenda', 'Évolutions et événements'), ('archives', 'Archives'), ('GO', 'Garanties d’origine'),
                        ('TTF', 'Prix spot'), ('système france', 'Vue d’ensemble'), ('newsletter', 'Newsletter'), ('enchères', 'Garanties d’origine')]:
            r = first_page(q)
            check(f'beta search « {q} » gives the page « {want} » first', bool(r) and want in r[0], r[:4])
        # French results show French chart titles (the catalogue's titles are in assets/i18n_fr.json)
        beta.evaluate("PKSearch.open()"); beta.wait_for_timeout(200)
        beta.fill('#pk-search input', 'GO'); beta.wait_for_timeout(250)
        en_titles = beta.evaluate("[...document.querySelectorAll('#pk-search .pk-s-row')].map(r => r.querySelector('.pk-s-l').textContent).filter(t => /\\b(by|price|auctions|spread|change)\\b/.test(t))")
        beta.keyboard.press('Escape')
        check('beta search in French: chart titles in French', not en_titles, en_titles)
        en = page(True, 'en')
        en.evaluate("PKSearch.open()"); en.wait_for_timeout(200)
        en.fill('#pk-search input', 'spot'); en.wait_for_timeout(250)
        r = en.evaluate("[...document.querySelectorAll('#pk-search .pk-s-row')].filter(r => r.querySelector('.pk-s-k.page')).map(r => r.querySelector('.pk-s-l').textContent)")
        en.close()
        check('beta search in English: « spot » gives power Day-ahead first', bool(r) and r[0] == 'Day-ahead', r[:4])
        # ── 8 · Formation (owner, 8 Dec. 2026): its two pages open in both languages, the film loads nothing before its
        # page opens, then points at its one copy in assets/formation/ ──
        check('Formation: no film in the page before it opens', beta.evaluate("!document.querySelector('#page-learn video')"))
        for lng, bb in (('fr', beta), ('en', None)):
            q = bb or page(True, 'en')
            for r, pid, crumb in (('learn/videos', 'page-learn', ('Formation›Vidéos', 'Learn›Videos')), ('learn/guides', 'page-learnguides', ('Formation›Fiches', 'Learn›Guides'))):
                open_hash(q, r, 1500)
                st = q.evaluate(f"[(document.querySelector('main .page.active') || {{}}).id, (document.querySelector('#{pid} .pkb-crumb') || {{}}).textContent, document.querySelectorAll('#{pid} .pkl-card').length]")
                check(f'Formation ({lng}): #{r} opens its page, path and « coming soon » cards', st[0] == pid and st[1] == crumb[lng == 'en'] and st[2] >= 1, st)
            if lng == 'fr':
                # the file itself, not its playback: the test browser may lack the H.264 decoder (Chromium on CI)
                got = q.evaluate("""async () => { const v = document.querySelector('#page-learn video'); if (!v) return null;
                  const src = v.querySelector('source').getAttribute('src'), r = await fetch(src, { headers: { Range: 'bytes=0-15' } });
                  const b = new Uint8Array(await r.arrayBuffer());
                  return [src, v.getAttribute('preload'), r.ok, String.fromCharCode(...b.slice(4, 8)), /^\\d+ min \\d\\d$/.test(document.querySelector('#page-learn .pkl-dur').textContent)]; }""")
                check('Formation: the film is put in on opening, preload="metadata", from its one copy in assets/formation/',
                      bool(got) and got[0].startswith('assets/formation/') and got[1] == 'metadata' and got[2] and got[3] == 'ftyp' and got[4], got)
            else:
                check('Formation (en): the French-only film says so', 'English version is not made yet' in q.evaluate("document.getElementById('page-learn').innerText"))
                q.close()

        # ── 4 · Régions › load factors by month keep their 3M–All zoom (the bar's month selector drives other blocks) ──
        open_hash(beta, 'system/france/regions?view=production-consumption', 2500)
        beta.evaluate("document.getElementById('reg-lf-hist').scrollIntoView()")
        beta.wait_for_function("document.querySelectorAll('#reg-lf-hist').length && document.getElementById('reg-lf-hist').closest('.fuel-card, .chart-container').querySelectorAll('.pk-auto-period button').length > 2", timeout=15000)
        check('Régions: the load factors by month keep their zoom buttons', True)

        # ── 3 · Système › Mix de production, zone France: the former France system page's six figures with their change
        # from the day before, any past day from the bar, the series of « this year against previous years » ──
        beta.evaluate("PKScope.set && PKScope.set('FR')")
        open_hash(beta, 'system/generation', 2500)
        beta.evaluate("document.getElementById('hs-gm-frdetail').scrollIntoView()")
        beta.wait_for_function("document.querySelectorAll('#gm-fr-kpis .kpi-card').length === 6", timeout=20000)
        chg = beta.evaluate("[...document.querySelectorAll('#gm-fr-kpis .kpi-card')].every(c => /J-1|D-1/.test(c.textContent))")
        check('Mix de production: six France figures, each with its change from the day before', chg)
        beta.click('#pkb-gm-prev'); beta.wait_for_timeout(3000)
        d = beta.evaluate("[window._gmHistDate, document.getElementById('gm-fr-prod-sub').previousElementSibling.textContent]")
        check('Mix de production: ‹ opens the day before, France in detail follows', bool(d[0]) and 'aujourd' not in d[1], d)
        beta.select_option('#gm-fr-env-series', 'wind'); beta.wait_for_timeout(2000)
        check('Mix de production: the series of « this year against previous years » can be chosen', 'éolienne' in beta.evaluate("document.getElementById('gm-fr-env-sub').textContent"))
        open_hash(beta, 'system/demand', 3000)
        beta.click('#pkb-load-prev'); beta.wait_for_timeout(2500)
        check('Consommation: ‹ in the bar opens the day before', beta.evaluate("window._loadDayOffset") < 0, beta.evaluate("window._loadDayOffset"))
        # the bar's day drives the daily section only: the history keeps its 3M–All zoom (audit E7, 6 Dec. 2026)
        open_hash(beta, 'system/demand?view=history', 3000)
        beta.evaluate("document.getElementById('load-normal').scrollIntoView()")
        try:
            beta.wait_for_function("(() => { const c = document.getElementById('load-normal'); const k = c && c.closest('.fuel-card, .chart-container'); return k && k.querySelectorAll('.pk-auto-period button').length >= 5; })()", timeout=15000)
            pills = True
        except Exception:
            pills = False
        check('Consommation: the history keeps its 3M–All zoom', pills,
              beta.evaluate("[...((document.getElementById('load-normal') || document.body).closest('.fuel-card, .chart-container') || document.body).querySelectorAll('.pk-auto-period button')].map(b => b.textContent)"))

        # ── 5 · PPA pricer: the weather simulation is priced on arrival, without opening its tab ──
        open_hash(beta, 'tools/ppa', 1000)
        beta.wait_for_function("(() => { const b = [...document.querySelectorAll('#pp-resbar .pp-rb')].find(x => /Simulation météo/.test(x.textContent)); return b && b.querySelector('b'); })()", timeout=60000)
        check('PPA pricer: the summary gives the weather simulation price on arrival', True)
        beta.close()

        # ── 2 · per-account menu limits (js/gate.js, migration 026) applied to the beta menu and its own pages ──
        g = page(True)
        st = g.evaluate("""(() => { PKGate.limit(['markets', 'dashboards']);
          const vis = r => { const a = document.querySelector('.pkb-pane a.pkb-item[data-route="' + r + '"]'); return !!a && !a.hidden; };
          const rail = id => { const x = document.querySelector('.pkb-rail-b[data-sec="' + id + '"]'); return !!x && !x.hidden; };
          return { spot: vis('markets/spot'), capa: vis('markets/capacity'), fuelsOv: vis('fuels/overview'), ppa: vis('tools/ppa'), sysOv: vis('system/overview'),
                   regions: vis('system/france/regions'), railSys: rail('system'), railElec: rail('elec'), home: vis('home') }; })()""")
        check('limits: the beta menu keeps the allowed sections\' pages and hides the others',
              st['spot'] and st['capa'] and st['fuelsOv'] and st['home'] and st['railElec'] and not st['ppa'] and not st['sysOv'] and not st['regions'] and not st['railSys'], st)
        ok = g.evaluate("['markets/capacity', 'fuels/overview', 'system/overview', 'renewables/ppa-ref', 'tools/ppa', 'sitemap'].map(r => PKGate.routeOk(r))")
        check('limits: beta-only routes follow their section (capacity, fuels allowed; system, PPA benchmark, pricer refused)', ok == [True, True, False, False, False, True], ok)
        open_hash(g, 'system/overview', 1500)
        # (owner, 10 Dec. 2026, D6) it leads to the reader's start page, Home by default
        check('limits: a refused beta address leads back to the start page (Home)', g.evaluate("location.hash") == '#home', g.evaluate("location.hash"))
        g.evaluate("PKGate.limit(null)")
        check('limits: lifted, every page is back', g.evaluate("[...document.querySelectorAll('.pkb-pane a.pkb-item')].every(a => !a.hidden)"))
        g.close()

        # ── 7 · a shared dashboard opened with the beta on: no beta notice ──
        s = b.new_page(viewport={'width': 1440, 'height': 900})
        s.add_init_script("try { localStorage.setItem('pk-lang', 'fr'); localStorage.setItem('pk-beta', '1') } catch (e) {}")
        s.goto(url + '#solo=jAAAA'); s.wait_for_timeout(5000)
        check('shared dashboard (#solo=): no beta notice', s.evaluate("![...document.querySelectorAll('.pk-beta-note')].some(n => n.offsetParent !== null)"))
        s.close()

        check('no JavaScript error', not errs, errs[:5])
        b.close()
    srv.shutdown()
    print('FAILED' if fails else 'PASSED', f'({len(fails)} failed)')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
