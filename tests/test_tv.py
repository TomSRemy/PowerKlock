#!/usr/bin/env python3
"""
Office TV screen (tv/index.html): every page must draw, with today's data and with late or missing data.

On 2 Dec. 2026 the RTE job stopped saving the day's production and the « Comment tient le réseau » page went
blank: one chart threw on empty data and the rest of the page never drew. Each part of the screen now draws on its
own (safe() in tv/index.html); this test keeps it that way.

Scenarios, each page opened in headless Chromium (Open-Meteo blocked, as when the office network refuses it):
  real      data/tv.json as it is: no error at all, caught or not;
  degraded  today's production, the 7-day mix, the weather forecast, the PP days… empty: no uncaught error,
            and every page still shows its title and its cards;
  missing   the same blocks removed from the file: same rule.

    pip install playwright && python -m playwright install chromium
    python tests/test_tv.py        # exit code 1 on any failure
"""
import copy
import functools
import http.server
import json
import os
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('TV_TEST_PORT', '8795'))
PAGES = ['prix', 'systeme', 'pourquoi', 'terme', 'renouvelables', 'europe']


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def serve_json(body):
    return lambda route: route.fulfill(status=200, content_type='application/json', body=body)


def degraded(d):
    d = copy.deepcopy(d)
    d['today_pc'] = {k: [None] * 24 for k in (d.get('today_pc') or {'n': 0, 'w': 0, 's': 0, 'l': 0, 'lf': 0, 'wf': 0, 'sf': 0})}
    d['mix7'] = {'d': [], 'h': {}}
    d['wx'] = {'days': [], 'temp': {}, 'wind': {}}
    d['pp'] = None
    for k in ('nuc28', 'sol28', 'nucd8', 'loadn', 'ctx', 'mixd'):
        d[k] = []
    return d


def missing(d):
    d = copy.deepcopy(d)
    for k in ('today_pc', 'mix7', 'wx', 'pp', 'nuc28', 'sol28', 'nucd8', 'loadn', 'ctx', 'mixd', 'health', 'wf'):
        d.pop(k, None)
    return d


def run(b, name, data, strict):
    fails = []
    body = json.dumps(data, ensure_ascii=False)
    for h in PAGES:
        pg = b.new_page(viewport={'width': 1920, 'height': 1080})
        uncaught = []
        pg.on('pageerror', lambda e, u=uncaught: u.append(str(e)))
        pg.route('**/api.open-meteo.com/**', lambda r: r.abort())
        pg.route('**/data/tv.json*', serve_json(body))
        pg.goto(f'http://127.0.0.1:{PORT}/tv/#{h}')
        pg.wait_for_timeout(2500 if h != 'europe' else 4000)
        caught = pg.evaluate('window.__tvErr || []')
        state = pg.evaluate("""() => { const p = [...document.querySelectorAll('section.pg, .pg')].find(e => e.offsetParent !== null || getComputedStyle(e).display !== 'none' && e.classList.contains('on'));
            const t = (document.getElementById('pgname') || {}).textContent || '';
            const cards = p ? [...p.querySelectorAll('.card')].filter(c => c.offsetHeight > 50) : [];
            // a chart left blank: an svg with nothing drawn and no « Données en attente » in its card
            const empty = cards.filter(c => [...c.querySelectorAll('svg[id]')].some(v => !v.childElementCount && v.getBoundingClientRect().height > 40 && getComputedStyle(v).display !== 'none') && !c.querySelector('.wait') && !/attente/.test(c.innerText));
            return { title: (document.querySelector('.hd h1, .hd .ttl, h1') || {}).textContent || t, cards: cards.length, empty: empty.length }; }""")
        if uncaught:
            fails.append(f'{name} › {h}: uncaught error: {uncaught[0][:160]}')
        if caught and not strict:
            print(f'  {name} › {h}: shown as « Données en attente »: ' + ' | '.join(c[:90] for c in caught))
        if strict and caught:
            fails.append(f'{name} › {h}: a part failed on real data: {caught[0][:160]}')
        if not state['title'].strip():
            fails.append(f'{name} › {h}: no page title')
        if state['cards'] == 0 and h != 'europe':
            fails.append(f'{name} › {h}: no card drawn')
        if state['empty']:
            fails.append(f'{name} › {h}: {state["empty"]} empty card(s)')
        pg.close()
    return fails


def main():
    srv = serve()
    real = json.load(open(os.path.join(ROOT, 'data', 'tv.json'), encoding='utf-8'))
    fails = []
    with sync_playwright() as p:
        exe = os.environ.get('CHROME') or None
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        for name, data, strict in (('real', real, True), ('degraded', degraded(real), False), ('missing', missing(real), False)):
            f = run(b, name, data, strict)
            print(f'{name}: {"ok" if not f else str(len(f)) + " failure(s)"}')
            fails += f
        b.close()
    srv.shutdown()
    for f in fails:
        print('✗', f)
    print('TV screen: every page draws with real, degraded and missing data' if not fails else f'TV screen: {len(fails)} failure(s)')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
