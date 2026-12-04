"""Generation mix history across New Year (python3 tests/test_genmix_years.py).
scripts/backfill_genmix_ec.py --recent reads the last 40 days. Run on 29 January, its window starts on 20 December:
each day must land in the file of its own year (data/history/genmix_daily/<year>.json), the new year's file is
created with the same structure as the others, and days already stored are kept, once each, in order.
Fake Energy-Charts answers, a temporary data folder: no network."""
import json
import os
import sys
import tempfile
import types
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    import requests  # noqa: F401
except ImportError:          # the script imports requests; the test never calls it
    sys.modules['requests'] = types.SimpleNamespace(RequestException=Exception, get=None)
import importlib.util
spec = importlib.util.spec_from_file_location('bg', os.path.join(ROOT, 'scripts', 'backfill_genmix_ec.py'))
bg = importlib.util.module_from_spec(spec); spec.loader.exec_module(bg)

FAILS = []


def check(cond, msg):
    if not cond:
        FAILS.append(msg); print('FAIL', msg)


def value(day):
    """a figure that tells the day: 1000 + day of year (+ 400 in the new year)"""
    d = date.fromisoformat(day)
    return 1000 + d.timetuple().tm_yday + (400 if d.year == 2027 else 0)


def fake_get(cc, a, b):
    """Energy-Charts public_power for the requested span: hourly, each hour worth the figure of its Paris day"""
    t0 = datetime.fromisoformat(a).astimezone(timezone.utc)
    t1 = datetime.fromisoformat(b).astimezone(timezone.utc)
    ts, t = [], t0
    while t < t1:
        ts.append(int(t.timestamp())); t += timedelta(hours=1)
    day = [datetime.fromtimestamp(x, timezone.utc).astimezone(bg.PARIS).date().isoformat() for x in ts]
    return {'unix_seconds': ts, 'production_types': [{'name': 'Nuclear', 'data': [value(d) for d in day]},
                                                     {'name': 'Wind onshore', 'data': [10] * len(ts)}]}


def main():
    tmp = tempfile.mkdtemp()
    bg.H = tmp
    bg.get = fake_get
    bg.time = types.SimpleNamespace(sleep=lambda s: None)
    bg.ZONES = {'FR': 'fr', 'DE_LU': 'de'}
    gd = os.path.join(tmp, 'genmix_daily'); os.makedirs(gd); os.makedirs(os.path.join(tmp, 'daily'))
    # the old year's file already holds 1 Dec → 22 Dec (22 Dec with a stale figure, to be replaced) and a profile
    old_days = [(date(2026, 12, 1) + timedelta(days=i)).isoformat() for i in range(22)]
    prof = {f: [[5] * 24 for _ in range(12)] for f in bg.FUELS}
    z = {'days': old_days, **{f: [(value(d) if f == 'nuclear' and d != '2026-12-22' else 0) for d in old_days] for f in bg.FUELS}, 'profile': prof}
    z['nuclear'][-1] = 1
    json.dump({'year': 2026, 'unit': 'MW', 'fuels': list(bg.FUELS), 'source': 'Energy-Charts public power (Fraunhofer ISE)',
               'zones': {'FR': z, 'DE_LU': json.loads(json.dumps(z))}, 'updated': '2026-12-22T09:00:00+00:00'},
              open(os.path.join(gd, '2026.json'), 'w'))
    argv = sys.argv; sys.argv = ['backfill_genmix_ec.py', '--recent']
    try:
        bg.main(today=date(2027, 1, 29))
    finally:
        sys.argv = argv
    check(sorted(os.listdir(gd)) == ['2026.json', '2027.json'], f'files: {sorted(os.listdir(gd))}')
    y26 = json.load(open(os.path.join(gd, '2026.json')))
    y27 = json.load(open(os.path.join(gd, '2027.json')))
    check(sorted(y27) == sorted(y26), f'new file keys {sorted(y27)} vs {sorted(y26)}')
    check(y27['year'] == 2027 and y26['year'] == 2026, 'year fields')
    check(y27['fuels'] == list(bg.FUELS) and y27['unit'] == 'MW', 'new file fuels and unit')
    for zone in ('FR', 'DE_LU'):
        a, b = y26['zones'][zone], y27['zones'][zone]
        check(sorted(a) == sorted(b) == sorted(['days', 'profile', *bg.FUELS]), f'{zone}: zone keys')
        check(all(d.startswith('2026') for d in a['days']), f'{zone}: 2027 days in the 2026 file')
        check(all(d.startswith('2027') for d in b['days']), f'{zone}: 2026 days in the 2027 file')
        want26 = [(date(2026, 12, 1) + timedelta(days=i)).isoformat() for i in range(31)]
        want27 = [(date(2027, 1, 1) + timedelta(days=i)).isoformat() for i in range(29)]
        check(a['days'] == want26, f'{zone}: 2026 days {a["days"][:2]}…{a["days"][-2:]} ({len(a["days"])})')
        check(b['days'] == want27, f'{zone}: 2027 days {b["days"][:2]}…{b["days"][-2:]} ({len(b["days"])})')
        for doc in (a, b):
            for f in bg.FUELS:
                check(len(doc[f]) == len(doc['days']), f'{zone}: {f} length')
            for d, v in zip(doc['days'], doc['nuclear']):
                check(v == value(d), f'{zone} {d}: nuclear {v}, expected {value(d)}')
        check(b['wind'][0] == 10, f'{zone}: wind {b["wind"][0]}')
        # average day: December recomputed in 2026 from the refetched days only, January in 2027; other months kept
        check(a['profile']['nuclear'][11][0] == round(sum(value(f'2026-12-{d}') for d in range(20, 32)) / 12), f'{zone}: Dec. profile 2026')
        check(a['profile']['nuclear'][0][0] == 5, f'{zone}: Jan. profile of 2026 overwritten by 2027 days')
        check(b['profile']['nuclear'][0][0] == round(sum(value(f'2027-01-{d:02d}') for d in range(1, 30)) / 29), f'{zone}: Jan. profile 2027')
        check(b['profile']['nuclear'][5][0] is None, f'{zone}: June profile of the new file')
    # a second run the next day: nothing duplicated, still sorted
    sys.argv = ['backfill_genmix_ec.py', '--recent']
    try:
        bg.main(today=date(2027, 1, 30))
    finally:
        sys.argv = argv
    y27 = json.load(open(os.path.join(gd, '2027.json')))
    y26b = json.load(open(os.path.join(gd, '2026.json')))
    check(y27['zones']['FR']['days'] == sorted(set(y27['zones']['FR']['days'])) and len(y27['zones']['FR']['days']) == 30, 'second run: 2027 days')
    check(y26b['zones']['FR']['days'] == y26['zones']['FR']['days'], 'second run: 2026 days')
    # the daily files got the arrays too
    dd = json.load(open(os.path.join(tmp, 'daily', '2027-01-01.json')))
    check(dd['zones']['FR']['nuclear'] == [value('2027-01-01')] * 24, 'daily file 2027-01-01')
    print(f'genmix across New Year: {"FAIL " + str(len(FAILS)) if FAILS else "ok"}')
    sys.exit(1 if FAILS else 0)


if __name__ == '__main__':
    main()
