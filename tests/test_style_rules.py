#!/usr/bin/env python3
"""The site's style charter (STYLEGUIDE.md), checked in the code: the rules that can be read without a browser.
The rules measured on the drawn pages (an arrow coloured against its direction, a coloured key figure, text under
10 px) are checked by tests/smoke.py on every page and view.

  python3 tests/test_style_rules.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors = []


def read(p):
    return (ROOT / p).read_text(encoding='utf-8')


# 1. Colour of a change (STYLEGUIDE § 6 bis): red = rise, green = fall, grey = steady under 0.5 %, the figure white
# every stylesheet closes each block it opens: one missing brace (a merge, 4 Dec. 2026) silently confined
# every later rule of css/beta.css to phones with reduced motion
import glob as _glob
for _css in sorted(_glob.glob('css/*.css')):
    _s = re.sub(r'/\*.*?\*/', '', read(_css), flags=re.S)
    if _s.count('{') != _s.count('}'):
        errors.append(f'{_css}: {_s.count("{")} opening braces for {_s.count("}")} closing ones')
tone = read('js/kpi-tone.js')
if not re.search(r"rise:\s*'kpi-down',\s*fall:\s*'kpi-up',\s*steady:\s*'kpi-flat'", tone):
    errors.append('kpi-tone.js: a rise must take kpi-down (red), a fall kpi-up (green), steady kpi-flat (grey)')
if not re.search(r'const STEADY = 0\.5;', tone):
    errors.append('kpi-tone.js: the steady threshold is 0.5 %')
if '.kpi-card .kpi-value { color: var(--text) !important; }' not in tone:
    errors.append('kpi-tone.js: the key figure itself stays white (var(--text))')
# D2 (owner, 10 Dec. 2026): physical quantities take a good / bad tone, the card saying which way is good
if "c.dataset.good === 'up'" not in tone or '.kpi-card[data-good="up"] .pk-tone-rise' not in tone:
    errors.append('kpi-tone.js: a card with data-good="up" turns a rise green and a fall red (decision D2)')
_ix = read('index.html')
for _k, _g in (('fr-ren', 'up'), ('fr-co2', 'down'), ('eu-ren', 'up'), ('eu-co2', 'down')):
    if not re.search(r'data-good="%s">\s*<div class="kpi-label">[^<]*</div>\s*<div class="kpi-value" id="gm-kpi-%s"' % (_g, _k), _ix):
        errors.append(f'index.html: the Mix card gm-kpi-{_k} must say data-good="{_g}" (decision D2)')
if re.search(r'#gm-main-kpi-strip \.kpi-(?:card|meta)[^{]*\{[^}]*(?:kpi-flat|text2)', read('css/beta.css')):
    errors.append('css/beta.css: the Mix strip is no longer forced neutral (decision D2)')
css = read('css/site.css')
root = re.search(r':root\s*\{(.*?)\}', css, re.S).group(1)
var = lambda n: (re.search(r'--' + n + r'\s*:\s*([^;]+);', root) or [None, ''])[1].strip().lower()
if var('down') != '#ed6965' or var('up') != '#14d3a9':
    errors.append(f'site.css: --down must stay red #ED6965 and --up green #14D3A9 (now {var("down")} / {var("up")})')
if '<script src="js/kpi-tone.js"></script>' not in read('index.html'):
    errors.append('index.html: js/kpi-tone.js must be loaded on every page')
# no page colours by a "favourable direction" any more
if re.search(r'\(d > 0\) === upBad', read('js/bilan.js')):
    errors.append('js/bilan.js: the review colours a change by its favourable direction (rule C: red rises, green falls)')
for f in ['STYLEGUIDE.md', 'index.html']:
    if re.search(r'sens favorable du chiffre|favourable direction', read(f), re.I):
        errors.append(f'{f}: still describes the old « favourable direction » colouring')
for lang, h in (('en', 'Colours of a change'), ('fr', 'Couleurs d’une variation')):
    if h not in read('index.html'):
        errors.append(f'Methodology ({lang}): the colour rule « {h} » is missing')

# 2. Nothing under 10 px (STYLEGUIDE § 5) in the new version's styles
for n, line in enumerate(read('css/beta.css').splitlines(), 1):
    for m in re.finditer(r'(?<![-\w])font-size:\s*(\d+(?:\.\d+)?)px', line):
        if float(m.group(1)) < 10:
            errors.append(f'css/beta.css:{n}: font-size {m.group(1)} px is under the 10 px floor')
# ... and in the site.css rules the new version shows on arrival: the carbon tool (.cf-*), whose matrices (.cf-hm, .cf-ex)
# open on its first view in the new version (audit E3, 6 Dec. 2026)
_site = read('css/site.css')
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', _site):
    sel, body = m.group(1), m.group(2)
    if not re.search(r'\.cf-', sel.split('*/')[-1]):
        continue
    n = _site.count('\n', 0, m.start(2)) + 1
    for f in re.finditer(r'(?<![-\w])font(?:-size)?:\s*(?:[a-z-]+\s+)*?(\d+(?:\.\d+)?)px', body):
        if float(f.group(1)) < 10:
            errors.append(f'css/site.css:{n}: font-size {f.group(1)} px under the 10 px floor in « {sel.strip()[:60]} »')

# 3. Every view label of the new version exists in French (STYLEGUIDE § 8)
fr = json.loads(read('assets/i18n_fr.json'))
for f in ['js/beta.js', 'js/beta-shell.js', 'js/beta-entry.js', 'js/beta-home.js', 'js/beta-carbon.js']:
    for block in re.findall(r'PKBeta\.views[^;]*?\{(.*?)\}\);', read(f), re.S):
        for label in re.findall(r"\[\s*'([^']+)'\s*,\s*(?:\[|ids)", block):
            if label not in fr and label not in ('All',):
                errors.append(f'{f}: view label « {label} » has no French in assets/i18n_fr.json')

# 4. Every chart card names its source (CLAUDE.md, Data): a badge in its head or a note under it. A card without one fails.
KNOWN_NO_SOURCE = set()
html = read('index.html')
starts = [m.start() for m in re.finditer(r'<div class="chart-container', html)]
for k, a in enumerate(starts):
    blk = html[a:min(starts[k + 1] if k + 1 < len(starts) else len(html), a + 4000)]
    if '<canvas' not in blk or re.search(r'source-badge|fuel-note|[Ss]ource|pk-src', blk):
        continue
    cid = (re.search(r'<canvas[^>]*id="([^"]+)"', blk) or [None, '?'])[1]
    if cid not in KNOWN_NO_SOURCE:
        errors.append(f'index.html: chart {cid} has no source named under it')

# 5. The charter itself covers the new version's rules
guide = read('STYLEGUIDE.md')
for need in ['## 6 bis', 'Rouge = hausse, vert = baisse, gris = stable', '## 9. Pages de la nouvelle version']:
    if need not in guide:
        errors.append(f'STYLEGUIDE.md: « {need} » is missing')

# 7. Every stylesheet closes its braces: one missing « } » after a @media block swallowed every rule below it
# (a KPI unit drawn at 4.8 px on Day-ahead, audit 5 Dec. 2026)
for css in sorted((ROOT / 'css').glob('*.css')):
    body = re.sub(r'/\*.*?\*/', '', read(css.relative_to(ROOT)), flags=re.S)
    body = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', '""', body)
    depth = 0
    for ch in body:
        depth += ch == '{'
        depth -= ch == '}'
        if depth < 0:
            break
    if depth != 0:
        errors.append(f'{css.name}: unbalanced braces ({depth:+d}), a block is not closed')

# 8. A KPI card never writes its colour by hand: js/kpi-tone.js colours it from its comparison (rise red, fall
# green, grey only when steady). A literal class="kpi-card … kpi-flat/up/down" froze 43 rows in grey (audit, 5 Dec. 2026)
for js in sorted(list((ROOT / 'js').glob('*.js')) + list((ROOT / 'js').glob('*/*.js'))):
    if js.name == 'kpi-tone.js':
        continue
    for n, line in enumerate(read(js.relative_to(ROOT)).splitlines(), 1):
        if line.lstrip().startswith('//'):
            continue
        if re.search(r'class="kpi-card\b[^"]*\bkpi-(?:flat|up|down)\b', line):
            errors.append(f'{js.relative_to(ROOT)}:{n}: a KPI card with its tone written by hand (let js/kpi-tone.js colour it)')

# 6. The newsletter's dark band and price tiles keep their colours in the mail clients that recolour a mail in dark
# mode (the owner, 4 Dec. 2026) and their layout in a client that drops the <style> (Gmail for other addresses)
sys.path.insert(0, str(ROOT / 'scripts'))
import morning_mail as mm  # noqa: E402
from datetime import date  # noqa: E402
E = json.loads(read('data/newsletter.json')) if (ROOT / 'data/newsletter.json').exists() else {}
if E.get('profiles') and E.get('markets'):
    mail = mm.light_only(mm.render_letter(date.fromisoformat(E['date']), E, next(iter(E['profiles'])))[2])
    styles = re.findall(r'<style>(.*?)</style>', mail, re.S)
    if not any(s.startswith('@media (prefers-color-scheme:dark)') and '.pkb0a0e13{background-color:#0a0e13!important}' in s for s in styles):
        errors.append('morning_mail: no prefers-color-scheme rule gives the band back its #0a0e13')
    og = [s for s in styles if '[data-ogsb]' in s]
    if not og or '@media' in og[0] or '.pkb121a23' not in og[0] or '[data-ogsc] .pkcffffff' not in og[0]:
        errors.append('morning_mail: the Outlook.com rules ([data-ogsc]/[data-ogsb]) for the band and tiles are missing or not in a <style> of their own')
    cards = re.findall(r'<td class="[^"]*\btcard\b[^"]*"[^>]*>', mail)
    if not cards or any('bgcolor="#121a23"' not in c or 'pkb121a23' not in c for c in cards):
        errors.append('morning_mail: every price tile needs bgcolor (Outlook) and its keep_dark class')
    if not re.search(r'class="fs22 pkcffffff"', mail):
        errors.append('morning_mail: the tile figure lost its phone font-size class (fsN) next to its colour classes')
    if re.search(r'line-height:18px;white-space:nowrap;overflow:hidden', mail):
        errors.append('morning_mail: the pill line of a tile must be free to wrap (no <style> on a phone)')

# 7. Every chart says when its data is from (owner, 11 Dec. 2026: js/pk-chart-system.js, pkFresh), with the expected
# delays of the data watchdog: the file limits the charts read are the watchdog's own (scripts/check_data_freshness.py)
import check_data_freshness as cdf  # noqa: E402
_cs = read('js/pk-chart-system.js')
_fm = re.search(r'var FILE_MAX = \{(.*?)\};', _cs, re.S)
_js_max = dict((k, int(v)) for k, v in re.findall(r"'([^']+)':\s*(\d+)", _fm.group(1))) if _fm else {}
_py_max = {rel[len('data/'):]: hrs for rel, _f, hrs in cdf.WATCHED}
if _js_max != _py_max:
    errors.append(f'pk-chart-system.js FILE_MAX differs from check_data_freshness.WATCHED: {sorted(set(_js_max.items()) ^ set(_py_max.items()))}')
if "id: 'pkFresh'" not in _cs or 'afterUpdate: function (chart, args, opts) { try { freshCheck(chart, opts); }' not in _cs:
    errors.append('pk-chart-system.js: the pkFresh plugin (time of the latest data on every chart) is not registered')
if '.pk-fresh.pk-fresh-late' not in read('css/site.css'):
    errors.append('css/site.css: a late chart (.pk-fresh-late) has no warning tone')

# 8. Good / bad tone of a physical quantity (owner, D2, 10 Dec. 2026): a key-figure card in GW, MW, %, g/kWh… whose
# label names a quantity with a known good direction (renewables, wind, solar, nuclear availability, gas in store: up;
# CO₂, fossil, load, consumption, outages: down) says it with data-good. Read without a browser: the cards written
# in index.html, the _fuelKpi(…) calls and the literal kpi-card templates of js/ (beta pages excluded). A card whose
# label matches but has no direction to take (a capacity, an input) goes in D2_NEUTRAL with its reason.
D2_UNIT = re.compile(r'^\s*(GW|MW|GWh|TWh|%|g/kWh|pts REN)\s*$')
D2_LABEL = re.compile(r'renewable|\bREN\b|wind|solar|CO₂|CO2|carbon|\bload\b|consumption|demand|nuclear|availab|fossil'
                      r'|gas storage|filling|outage|forced|fortuit|indisponib|éolien|solaire|renouvelable|consommation', re.I)
D2_NEUTRAL = {}   # label → why it has no good direction


def _d2(where, label, unit, good):
    if D2_UNIT.match(unit or '') and D2_LABEL.search(label) and label not in D2_NEUTRAL and good not in ('up', 'down'):
        errors.append(f'{where}: the card « {label} » ({unit}) has no data-good="up|down" (decision D2)')


def _call_args(s, i):
    """The top-level arguments of the call whose '(' is at s[i] (strings and template literals skipped)."""
    depth, q, args, start, k, stack = 0, None, [], i + 1, i, []
    while k < len(s):
        c = s[k]
        if q:
            if c == '\\':
                k += 2
                continue
            if q == '`' and s.startswith('${', k):
                stack.append('`')
                q, depth, k = None, depth + 1, k + 2
                continue
            if c == q:
                q = None
        elif c in '\'"`':
            q = c
        elif c in '([{':
            depth += 1
            stack.append(c)
        elif c in ')]}':
            depth -= 1
            if stack.pop() == '`':
                q = '`'
            if depth == 0:
                args.append(s[start:k])
                return args
        elif c == ',' and depth == 1:
            args.append(s[start:k])
            start = k + 1
        k += 1
    return args


_lit = lambda a: ' '.join(re.findall(r"'([^']*)'", a or ''))
_card_re = re.compile(r'<div class="kpi-card[^"]*"([^>]*)>\s*<div class="kpi-label">([^<$]*)</div>\s*'
                      r'<div class="kpi-value"[^>]*>[^<]*<span class="kpi-unit">([^<]*)</span>')
_good = lambda attrs: (re.search(r'data-good="(up|down)"', attrs) or [None, None])[1]
for _m in _card_re.finditer(_ix):
    _d2('index.html', _m.group(2).strip(), _m.group(3), _good(_m.group(1)))
for _f in sorted(_glob.glob('js/*.js') + _glob.glob('js/*/*.js')):
    if '/beta' in _f or '/vendor/' in _f:
        continue
    _s = read(_f)
    for _m in _card_re.finditer(_s):
        _d2(_f, _m.group(2).strip(), _m.group(3), _good(_m.group(1)))
    for _m in re.finditer(r'(?<![\w.])_fuelKpi\(', _s):
        if _s[max(0, _m.start() - 9):_m.start()] == 'function ':
            continue
        _a = [x.strip() for x in _call_args(_s, _m.end() - 1)]
        if len(_a) < 3:
            continue
        _d2(_f, _lit(_a[0]), _lit(_a[2]), _lit(_a[5]) if len(_a) > 5 else None)

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print('✓ style rules: colours of a change, 10 px floor, French view labels, sources, charter, newsletter dark mode, chart freshness')
