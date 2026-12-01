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
tone = read('js/kpi-tone.js')
if not re.search(r"rise:\s*'kpi-down',\s*fall:\s*'kpi-up',\s*steady:\s*'kpi-flat'", tone):
    errors.append('kpi-tone.js: a rise must take kpi-down (red), a fall kpi-up (green), steady kpi-flat (grey)')
if not re.search(r'const STEADY = 0\.5;', tone):
    errors.append('kpi-tone.js: the steady threshold is 0.5 %')
if '.kpi-card .kpi-value { color: var(--text) !important; }' not in tone:
    errors.append('kpi-tone.js: the key figure itself stays white (var(--text))')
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

# 3. Every view label of the new version exists in French (STYLEGUIDE § 8)
fr = json.loads(read('assets/i18n_fr.json'))
for f in ['js/beta.js', 'js/beta-shell.js', 'js/beta-entry.js', 'js/beta-home.js']:
    for block in re.findall(r'PKBeta\.views[^;]*?\{(.*?)\}\);', read(f), re.S):
        for label in re.findall(r"\[\s*'([^']+)'\s*,\s*(?:\[|ids)", block):
            if label not in fr and label not in ('All',):
                errors.append(f'{f}: view label « {label} » has no French in assets/i18n_fr.json')

# 4. Every chart card names its source (CLAUDE.md, Data). The cards listed here get theirs from the widget at draw
# time or are still to fix; a new card without a source fails.
KNOWN_NO_SOURCE = {'pp-park-years', 'pp-xc', 'pp-hc', 'cf-accday', 'cn-xc', 'cn-hc', 'mrn-drv', 'mrn-wxt', 'mrn-fload',
                   'mrn-nucy', 'mrn-fremit', 'mrn-wxw', 'mrn-wxs', 'mrn-hyd', 'mrn-wxp', 'mrn-gsy', 'mrn-cr', 'mrn-creg',
                   'mrn-crw'}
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

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print('✓ style rules: colours of a change, 10 px floor, French view labels, sources, charter')
