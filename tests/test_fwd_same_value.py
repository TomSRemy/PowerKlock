"""Same forward on every page (python3 tests/test_fwd_same_value.py), note 185 of the owner.
Markets › Forwards › Comparaison reads data/history/fr_market_series.json (Y+1, Y+2, Y+3 by country); the Today page
reads data/history/fr_market_calchain.json (Cal contracts, and their rolling Cal+1…Cal+3). Both are written by
scripts/fetch_fr_market.py in the same run, the series taking Y+k from the chain: for every country and k, each date
the two have in common gives the same value, and the last date is the same (no page a few hours behind the other).
Then a small rebuild in a temporary folder: a close in the chain that the history files do not have yet (the
evening runs) reaches the series. No network."""
import json
import os
import sys
import tempfile
import types
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    import requests  # noqa: F401
except ImportError:          # the script imports requests; the test never calls it
    sys.modules['requests'] = types.SimpleNamespace(RequestException=Exception, get=None, post=None)
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import fetch_fr_market as fm  # noqa: E402

FAILS = []


def check(cond, msg):
    if not cond:
        FAILS.append(msg)
        print('FAIL', msg)


def compare(series, chain, where):
    n = 0
    for cc in fm.COUNTRIES:
        cs = (series.get('countries') or {}).get(cc) or {}
        rolling = (chain.get(cc) or {}).get('rolling') or {}
        for k in (1, 2, 3):
            r = rolling.get(f'Cal+{k}') or {}
            ch = {d: v for d, v in zip(r.get('dates') or [], r.get('values') or []) if v is not None}
            se = {d: v for d, v in zip(series.get('dates') or [], (cs.get('forwardCurve') or {}).get(f'Y+{k}') or []) if v is not None}
            if not ch:
                continue
            bad = sorted(d for d in set(ch) & set(se) if abs(ch[d] - se[d]) > 1e-9)
            check(not bad, f'{where} {cc} Y+{k}: {len(bad)} dates differ from Cal+{k}, e.g. {bad[-3:]} '
                           f'({[(se[d], ch[d]) for d in bad[-3:]]})')
            check(max(se) == max(ch), f'{where} {cc} Y+{k}: last date {max(se)} in the series, {max(ch)} in the chain')
            n += 1
    return n


# 1. the files in data/
series = json.loads(Path(ROOT, 'data/history/fr_market_series.json').read_text())
chain = json.loads(Path(ROOT, 'data/history/fr_market_calchain.json').read_text())
n = compare(series, chain, 'data')
check(n >= 4, f'only {n} rolling Cal series compared in data/ (expected the four countries)')

# 2. a rebuild: the history files stop on 4 Dec., the chain already has the 5th (an evening run)
with tempfile.TemporaryDirectory() as tmp:
    hist = Path(tmp, 'fr_market')
    hist.mkdir()
    for d, y1 in (('2026-12-03', 121.24), ('2026-12-04', 120.0)):
        hist.joinpath(f'{d}.json').write_text(json.dumps({'date': d, 'countries': {'FR': {'spot': 90, 'forwardCurve': {'Y+1': y1, 'M+1': 100}}}}))
    hist.joinpath('2026-12-05.json').write_text(json.dumps({'date': '2026-12-05', 'marketInsightsTone': None}))
    Path(tmp, 'chain.json').write_text(json.dumps({'FR': {'years': {}, 'rolling': {
        'Cal+1': {'dates': ['2026-12-03', '2026-12-04', '2026-12-05'], 'values': [121.24, 120.88, 119.5]}}}}))
    old = fm.OUT_HIST_DIR, fm.OUT_SERIES, fm.OUT_CALCHAIN
    fm.OUT_HIST_DIR, fm.OUT_SERIES, fm.OUT_CALCHAIN = hist, Path(tmp, 'series.json'), Path(tmp, 'chain.json')
    try:
        fm.rebuild_series_summary()
        s = json.loads(fm.OUT_SERIES.read_text())
        c = json.loads(fm.OUT_CALCHAIN.read_text())
    finally:
        fm.OUT_HIST_DIR, fm.OUT_SERIES, fm.OUT_CALCHAIN = old
    y1 = dict(zip(s['dates'], s['countries']['FR']['forwardCurve']['Y+1']))
    check(y1.get('2026-12-05') == 119.5, f"rebuild: the evening close of the 5th is not in the series ({y1.get('2026-12-05')})")
    check(y1.get('2026-12-04') == 120.88, f"rebuild: the chain's close of the 4th does not win ({y1.get('2026-12-04')})")
    m1 = dict(zip(s['dates'], s['countries']['FR']['forwardCurve']['M+1']))
    check(m1.get('2026-12-04') == 100, 'rebuild: the other tenors no longer come from the history files')
    check(s['forwardCurve']['Y+1'] == s['countries']['FR']['forwardCurve']['Y+1'], 'rebuild: FR top level differs from countries.FR')
    compare(s, c, 'rebuild')

print('FAIL' if FAILS else 'OK', f'same forward value in the series and the Cal chain ({n} series compared)')
sys.exit(1 if FAILS else 0)
