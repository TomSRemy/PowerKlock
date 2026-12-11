"""The monthly price files say what the daily files say (python3 tests/test_monthly_daily.py).

data/history/monthly/<YYYY-MM>.json is a copy of data/history/daily/<D>.json, the reference (it matches Energy-Charts):
every row equals the daily file's published figures (avg, min, max, negative hours) and every priced zone-day of the
month is in it. Until 11 Dec. 2026 the fetch appended its own row for the day it ran on and nothing rewrote it, so the
corrections of the daily files never reached the monthly files (4,175 zone-days; FR 21 May 2026: 81.53 there,
60.53 in the daily file). Then the builder (scripts/build_monthly.py) on made-up files: a 25-hour day keeps its
published average, a corrected or removed day follows, and a second run changes nothing."""
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import build_monthly as bm  # noqa: E402

fails = []

# 1. the stored files: monthly rows = daily figures, nothing missing, nothing extra
H = os.path.join(ROOT, 'data', 'history')
diff, n = [], 0
for name in sorted(os.listdir(os.path.join(H, 'monthly'))):
    ym = name[:7]
    stored = json.load(open(os.path.join(H, 'monthly', name)))['zones']
    fresh = bm.month_rows(ym)
    a = {(r['d'], z): r for z, rows in stored.items() for r in rows}
    b = {(r['d'], z): r for z, rows in fresh.items() for r in rows}
    n += len(b)
    for k in sorted(set(a) | set(b)):
        if k not in b:
            diff.append(f'{k[0]} {k[1]}: in the monthly file ({a[k].get("avg")}), no price in the daily file')
        elif k not in a:
            diff.append(f'{k[0]} {k[1]}: priced in the daily file ({b[k]["avg"]}), missing from the monthly file')
        else:
            bad = {f: (a[k].get(f), b[k].get(f)) for f in ('avg', 'min', 'max', 'negH') if a[k].get(f) != b[k].get(f)}
            if bad:
                diff.append(f'{k[0]} {k[1]}: monthly vs daily {bad}')
if diff:
    fails.append(f'{len(diff)} zone-days differ between the monthly and the daily files (python3 scripts/build_monthly.py '
                 'rebuilds them), e.g.\n    ' + '\n    '.join(diff[:8]))
else:
    print(f'ok   monthly files = daily files ({n} zone-days)')

# 2. the builder on made-up files
with tempfile.TemporaryDirectory() as tmp:
    os.makedirs(os.path.join(tmp, 'daily'))
    os.makedirs(os.path.join(tmp, 'monthly'))

    def day(d, zones):
        json.dump({'date': d, 'zones': zones}, open(os.path.join(tmp, 'daily', d + '.json'), 'w'))
    # 25-hour day: 96 slots hold the repeated hour once, the published average counts it twice (not the slots' mean)
    day('2026-10-25', {'FR': {'avg': 50.0, 'min': -5.0, 'max': 90.0, 'negH': 1.25, 'hourly': [40.0] * 96}})
    day('2026-10-26', {'FR': {'avg': 70.0, 'min': 10.0, 'max': 120.0, 'negH': 0.0, 'hourly': [70.0] * 96},
                       'BE': {'avg': 72.0, 'min': 11.0, 'max': 121.0, 'negH': 0.0}})
    # a stale monthly file, indented: a wrong average, a row the daily file no longer has, BE missing
    json.dump({'month': '2026-10', 'zones': {'FR': [{'d': '2026-10-25', 'avg': 40.0, 'min': -5.0, 'max': 90.0, 'negH': 1.25},
                                                    {'d': '2026-10-26', 'avg': 81.53, 'min': 10.0, 'max': 120.0, 'negH': 0.0},
                                                    {'d': '2026-10-27', 'avg': 1.0, 'min': 1.0, 'max': 1.0, 'negH': 0.0}]}},
              open(os.path.join(tmp, 'monthly', '2026-10.json'), 'w'), indent=2)
    r1 = bm.rebuild(hist=tmp)
    txt = open(os.path.join(tmp, 'monthly', '2026-10.json')).read()
    m = json.loads(txt)['zones']
    checks = [
        (r1 == {'changed': 2, 'added': 1, 'removed': 1}, f'first run counts {r1}'),
        ([r['avg'] for r in m['FR']] == [50.0, 70.0], f'FR averages {[r["avg"] for r in m["FR"]]}, expected the published 50.0 and 70.0'),
        ([r['d'] for r in m.get('BE', [])] == ['2026-10-26'], 'BE not added'),
        (m['FR'][1].get('peakAvg') == 70.0, 'peak average not taken from the slots'),
        (txt.startswith('{\n'), 'the indented layout was not kept'),
        (bm.rebuild(hist=tmp) == {'changed': 0, 'added': 0, 'removed': 0}, 'a second run changed something'),
        (bm.rebuild(['2026-11'], hist=tmp) == {'changed': 0, 'added': 0, 'removed': 0}
         and not os.path.exists(os.path.join(tmp, 'monthly', '2026-11.json')), 'a month with no daily file got a file'),
    ]
    for ok, why in checks:
        if not ok:
            fails.append('builder: ' + why)
    if all(ok for ok, _ in checks):
        print('ok   builder: published average on the 25-hour day, corrections and removals follow, idempotent')

for f in fails:
    print('FAIL', f)
print('PASSED (0 failed)' if not fails else f'FAILED ({len(fails)})')
sys.exit(1 if fails else 0)
