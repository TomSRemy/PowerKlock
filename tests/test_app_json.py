#!/usr/bin/env python3
"""
The phone app's light data file (data/app.json, scripts/build_app_json.py) holds every field the app reads.

The app's Today and Grid screens read data/app.json first and fall back to the site's own data files. This test builds
the file from the data of the checkout and draws both screens in headless Chromium three ways, at the same frozen time:

  files    data/app.json missing: the app reads the site's files, as before the light file existed;
  light    data/app.json served and every site file it replaces refused (404): whatever the builder left out would
           be missing from the screen;
  stale    a data/app.json older than two hours, with emptied content: the app must ignore it.

The three must give exactly the same screens (same HTML), in French and in English. Also checked: the file stays
under 200 KB, every file the app asks through lite() is one the builder writes, and the app asked for app.json.
France's day-ahead files (data/history/daily/) are never refused: the site's own script realigns them from the day
before, and Grid reads the day's generation from them directly; their price fields are covered by the name check.

    pip install playwright && python -m playwright install chromium
    python tests/test_app_json.py        # exit code 1 on any failure
"""
import json
import mimetypes
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = 'http://localhost:9/'          # nothing listens there: the browser is given the checkout's files (the gate is off on localhost)
MAX_BYTES = 200 * 1024
MIN_SECTIONS = {'today': 3, 'grid': 5}


def draw(p, now, mode, light, lang):
    """The HTML of Today and Grid, and the data paths the page asked for."""
    asked = []
    held = {k for k in light['files'] if not k.startswith('history/daily/')}

    def serve(r):
        path = r.request.url[len(HOST):].split('?')[0].split('#')[0] or 'index.html'
        if path.startswith('data/'):
            asked.append(path[5:])
        if path == 'data/app.json':
            if mode == 'files':
                return r.fulfill(status=404, body='')
            body = light if mode == 'light' else {'built': (now - timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M:%SZ'), 'v': 1, 'files': {k: ('' if isinstance(v, str) else {}) for k, v in light['files'].items()}}
            return r.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        if mode == 'light' and path.startswith('data/') and path[5:] in held:
            return r.fulfill(status=404, body='')
        f = os.path.join(ROOT, path)
        if os.path.isfile(f):
            return r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
        return r.fulfill(status=404, body='')

    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.clock.install(time=now)
    pg.clock.pause_at(now)
    pg.route(HOST + '**', serve)
    pg.route(lambda u: not u.startswith(HOST), lambda r: r.abort())
    pg.add_init_script("try{localStorage.setItem('pk-lang','%s');localStorage.setItem('pk-beta','1');localStorage.setItem('pk-approved','1')}catch(e){}" % lang)
    pg.goto(HOST + 'index.html?app=1#app/today')
    out = {}
    for tab in ('today', 'grid'):
        for _ in range(40):                      # the page's own timers run on the frozen clock: let them fire
            pg.clock.run_for(500)
            pg.wait_for_timeout(100)
            if pg.evaluate("() => !!(window.PKApp && window.PKAccount)"):
                break
        # a signed-in member: the account service is not reachable from the test
        pg.evaluate("t => { try { Object.defineProperty(PKAccount, 'user', { get: () => ({ email: 'member@example.com' }), configurable: true }); } catch (e) {} location.hash = '#app/' + (t === 'today' ? 'grid' : 'today'); }", tab)
        pg.clock.run_for(300)
        pg.wait_for_timeout(300)
        pg.evaluate("t => { location.hash = '#app/' + t; }", tab)
        html = ''
        for _ in range(30):                      # drawn when two readings in a row are the same and hold sections
            pg.clock.run_for(400)
            pg.wait_for_timeout(350)
            h = pg.evaluate("() => { const m = document.querySelector('#pa-main'); return m && m.querySelector('.pa-sec') ? m.innerHTML : ''; }")
            if h and h == html:
                break
            html = h
        out[tab] = html
    b.close()
    return out, asked


def main():
    fails = []
    # APP_TEST_NOW=2026-12-10T19:00:00Z replays another moment (an evening with tomorrow's prices and forecasts)
    now = datetime.fromisoformat(os.environ['APP_TEST_NOW'].replace('Z', '+00:00')) if os.environ.get('APP_TEST_NOW') else datetime.now(timezone.utc).replace(microsecond=0)
    with tempfile.TemporaryDirectory() as tmp:
        dst = os.path.join(tmp, 'app.json')
        r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'build_app_json.py'), ROOT, dst, '--now', now.strftime('%Y-%m-%dT%H:%M:%SZ')], capture_output=True, text=True)
        if r.returncode or not os.path.isfile(dst):
            print('✗ the builder failed:', (r.stderr or r.stdout).strip()[-400:])
            sys.exit(1)
        size = os.path.getsize(dst)
        light = json.load(open(dst, encoding='utf-8'))
    if size > MAX_BYTES:
        fails.append(f'data/app.json weighs {size // 1024} KB, over {MAX_BYTES // 1024} KB')

    # every file the app asks through lite() is one the builder writes (dates and months as patterns)
    src = open(os.path.join(ROOT, 'js', 'app.js'), encoding='utf-8').read()
    names = set(re.findall(r"lite\('([^']+)'(?:\s*\+\s*[^,)]+?\s*\+\s*'([^']*)')?\)", src))
    keys = set(light['files'])
    for head, tail in sorted(names):
        pat = re.escape(head) + (r'[\d-]+' + re.escape(tail) if tail else '') + '$'
        if not any(re.match(pat, k) for k in keys):
            fails.append(f"the app reads lite('{head}…{tail}') but the builder writes no such file")
    if len(names) < 20:
        fails.append(f'only {len(names)} lite() files found in js/app.js: the test no longer reads the app’s code')

    with sync_playwright() as p:
        for lang in ('fr', 'en'):
            ref, _ = draw(p, now, 'files', light, lang)
            for tab, n in MIN_SECTIONS.items():
                if ref[tab].count('class="pa-sec') < n:
                    fails.append(f'{lang} {tab}: only {ref[tab].count("pa-sec")} sections drawn from the site’s files (at least {n} expected)')
            for mode in ('light', 'stale'):
                got, asked = draw(p, now, mode, light, lang)
                if 'app.json' not in asked:
                    fails.append(f'{lang} {mode}: the app did not ask for data/app.json')
                for tab in MIN_SECTIONS:
                    if got[tab] != ref[tab]:
                        a, b = ref[tab], got[tab]
                        i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
                        fails.append(f'{lang} {tab}, {mode}: not the same screen as from the site’s files; first difference:\n    files: …{a[max(0, i - 120):i + 160]}…\n    {mode}: …{b[max(0, i - 120):i + 160]}…')
    for f in fails:
        print('✗', f)
    print(f'✓ phone app: data/app.json ({size // 1024} KB, {len(light["files"])} files) draws the same Today and Grid as the site’s files, in French and English' if not fails else f'phone app light file: {len(fails)} failure(s)')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
