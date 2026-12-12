#!/usr/bin/env python3
"""Checks of scripts/fetch_bess_fleet.py on synthetic answers (Energy-Charts, ENTSO-E, RTE) whose result is known,
and of the figures of the page (mean, peak, peak ÷ mean, 4 dearest hours, correlation, round trip)."""
import json
import os
import shutil
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import fetch_bess_fleet as f  # noqa: E402

fails = []


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' ' + str(detail) if detail and not ok else ''))
    if not ok:
        fails.append(name)


PARIS = ZoneInfo('Europe/Paris')


def ec_answer(day, step, dis, chg=None, tz=PARIS):
    """an Energy-Charts public_power answer for one local day"""
    t0 = datetime(day.year, day.month, day.day, tzinfo=tz).astimezone(timezone.utc)
    t1 = datetime.combine(day + timedelta(days=1), datetime.min.time(), tz).astimezone(timezone.utc)
    n = int((t1 - t0).total_seconds() // (step * 60))
    unix = [int((t0 + timedelta(minutes=step * i)).timestamp()) for i in range(n)]
    pt = [{'name': 'Solar', 'data': [1.0] * n}, {'name': 'Battery', 'data': [dis(i) for i in range(n)]}]
    if chg:
        pt.append({'name': 'Battery Consumption', 'data': [chg(i) for i in range(n)]})
    return {'unix_seconds': unix, 'production_types': pt, 'deprecated': False}


# ── Energy-Charts ──
d = date(2026, 6, 10)
r = f.parse_ec(ec_answer(d, 15, lambda i: float(i), lambda i: -2.0), 'Europe/Paris')
check('EC quarter-hours: one day, 96 slots on the Paris clock', list(r) == [d] and r[d]['r'] == 15 and len(r[d]['d']) == 96 and r[d]['d'][0] == 0 and r[d]['d'][95] == 95, r.get(d, {}).get('d', [])[:3])
check('EC charge is stored positive', r[d]['c'][0] == 2.0)
r = f.parse_ec(ec_answer(d, 60, lambda i: 10.0 * i), 'Europe/Brussels')
check('EC hourly: 24 slots, step 60', r[d]['r'] == 60 and len(r[d]['d']) == 24 and r[d]['d'][18] == 180)
check('EC without « Battery Consumption »: no charge', 'c' not in r[d])
check('EC with no battery series: nothing', f.parse_ec({'unix_seconds': [1, 2], 'production_types': [{'name': 'Solar', 'data': [1, 2]}]}, 'Europe/Paris') == {})
check('EC with only zeros: nothing', f.parse_ec(ec_answer(d, 15, lambda i: 0.0), 'Europe/Paris') == {})
r = f.parse_ec(ec_answer(d, 15, lambda i: 5.0 if i % 4 == 0 else None), 'Europe/Paris')
check('a quarter-hour grid holding one value an hour is read as hourly', r[d]['r'] == 60 and r[d]['d'][3] == 5.0, r[d]['r'])
r = f.parse_ec(ec_answer(d, 15, lambda i: 1.0 if i < 30 else None), 'Europe/Paris')
check('less than half a day published: left out', r == {})
# the clock changes
ds = date(2026, 3, 29)
r = f.parse_ec(ec_answer(ds, 15, lambda i: 1.0), 'Europe/Paris')
check('short day (29 Mar. 2026): the skipped hour 2:00 stays empty', r[ds]['d'][8:12] == [None] * 4 and r[ds]['d'][12] == 1.0)
dl = date(2026, 10, 25)
r = f.parse_ec(ec_answer(dl, 15, lambda i: 10.0 if i < 12 else 20.0 if i < 16 else 0.0), 'Europe/Paris')
check('long day (25 Oct. 2026): the repeated hour 2:00 is averaged', r[dl]['d'][8] == 15.0 and r[dl]['d'][12] == 0.0, r[dl]['d'][8:13])
# another zone's clock: Athens is one hour ahead of Paris
r = f.parse_ec(ec_answer(d, 60, lambda i: float(i), tz=ZoneInfo('Europe/Athens')), 'Europe/Athens')
check('a zone keeps its own clock (Athens)', r[d]['d'][0] == 0 and r[d]['d'][23] == 23)

# ── ENTSO-E A75 B25 ──
XML = '''<?xml version="1.0" encoding="UTF-8"?>
<GL_MarketDocument xmlns="urn:iec62325.351:tc57wg16:451-6:generationloaddocument:3:0">
 <TimeSeries><inBiddingZone_Domain.mRID codingScheme="A01">10YNL----------L</inBiddingZone_Domain.mRID>
  <MktPSRType><psrType>B25</psrType></MktPSRType>
  <Period><timeInterval><start>2026-06-09T22:00Z</start><end>2026-06-10T22:00Z</end></timeInterval><resolution>PT60M</resolution>
   {pts_in}</Period></TimeSeries>
 <TimeSeries><outBiddingZone_Domain.mRID codingScheme="A01">10YNL----------L</outBiddingZone_Domain.mRID>
  <MktPSRType><psrType>B25</psrType></MktPSRType>
  <Period><timeInterval><start>2026-06-09T22:00Z</start><end>2026-06-10T22:00Z</end></timeInterval><resolution>PT60M</resolution>
   {pts_out}</Period></TimeSeries>
 <TimeSeries><inBiddingZone_Domain.mRID codingScheme="A01">10YNL----------L</inBiddingZone_Domain.mRID>
  <MktPSRType><psrType>B16</psrType></MktPSRType>
  <Period><timeInterval><start>2026-06-09T22:00Z</start><end>2026-06-10T22:00Z</end></timeInterval><resolution>PT60M</resolution>
   <Point><position>1</position><quantity>999</quantity></Point></Period></TimeSeries>
</GL_MarketDocument>'''
pts = lambda f_: ''.join(f'<Point><position>{i + 1}</position><quantity>{f_(i)}</quantity></Point>' for i in range(24))
r = f.parse_entsoe_b25(XML.format(pts_in=pts(lambda i: i * 2), pts_out=pts(lambda i: 7)), 'Europe/Amsterdam')
check('ENTSO-E B25: output = discharge, on the local clock', list(r) == [d] and r[d]['src'] == 'entsoe' and r[d]['d'][0] == 0 and r[d]['d'][23] == 46, r.get(d, {}).get('d'))
check('ENTSO-E B25: consumption = charge', r[d]['c'][5] == 7)
check('ENTSO-E: another production type is ignored', max(r[d]['d']) == 46)
check('ENTSO-E « no matching data » acknowledgement: nothing', f.parse_entsoe_b25('<Acknowledgement_MarketDocument/>', 'Europe/Paris') == {})

# ── RTE éCO2mix (stamps at the end of the quarter-hour) and the merge ──
tmp = tempfile.mkdtemp()
try:
    f.RTE_DIR = os.path.join(tmp, 'rte'); f.OUT_DIR = os.path.join(tmp, 'fleet'); f.SUMMARY = os.path.join(tmp, 'fleet.json')
    f.DAILY_DIR = os.path.join(tmp, 'daily'); f._price_cache.clear()
    os.makedirs(f.RTE_DIR); os.makedirs(f.DAILY_DIR)
    days = {}
    for k in range(3):
        dd = (date(2026, 9, 29) + timedelta(days=k)).isoformat()
        days[dd] = {'ds': 'tr', 'res': 15, 'batteryDischarge': [float(k * 1000 + i) for i in range(96)], 'batteryCharge': [-1.0] * 96}
    with open(os.path.join(f.RTE_DIR, '2026-09.json'), 'w') as fh:
        json.dump({'days': {k: v for k, v in days.items() if k < '2026-10'}}, fh)
    with open(os.path.join(f.RTE_DIR, '2026-10.json'), 'w') as fh:
        json.dump({'days': {k: v for k, v in days.items() if k >= '2026-10'}}, fh)
    r = f.rte_days('2026-09')
    d30 = date(2026, 9, 30)
    check('RTE: each value moves back one quarter-hour', r[d30]['d'][0] == 1001 and r[d30]['d'][94] == 1095, r[d30]['d'][:2])
    check('RTE: the last quarter-hour takes the next day’s first stamp, across the month', r[d30]['d'][95] == 2000, r[d30]['d'][95])
    check('RTE: charge positive', r[d30]['c'][0] == 1.0)
    # an RTE day is not replaced by Energy-Charts; Energy-Charts fills the days RTE does not have
    f.store('FR', r)
    f.store('FR', {d30: {'r': 15, 'src': 'ec', 'd': [0.0] * 96}, date(2026, 9, 1): {'r': 15, 'src': 'ec', 'd': [3.0] * 96}})
    m = json.load(open(os.path.join(f.OUT_DIR, 'FR', '2026-09.json')))
    check('merge: RTE wins over Energy-Charts', m['days']['2026-09-30']['src'] == 'rte' and m['days']['2026-09-01']['src'] == 'ec')

    # ── the figures: two days of hourly injection with known prices ──
    price = [10.0] * 96
    for q in range(72, 88):         # 18:00-22:00 the 4 dearest hours
        price[q] = 100.0
    inj = [0.0] * 24
    for h in range(18, 22):
        inj[h] = 60.0               # 240 MWh in the dear hours
    inj[3] = 60.0                   # 60 MWh at 3:00
    for k in range(2):
        dd = date(2026, 7, 1) + timedelta(days=k)
        with open(os.path.join(f.DAILY_DIR, dd.isoformat() + '.json'), 'w') as fh:
            json.dump({'date': dd.isoformat(), 'zones': {'BE': {'avg': 25, 'hourly': price}}}, fh)
        f.store('BE', {dd: {'r': 60, 'src': 'ec', 'd': list(inj), 'c': [12.5] * 24}})
    s = f.summarise_zone('BE', f.read_zone('BE'))['2026-H2']
    check('mean injection = energy ÷ hours', abs(s['mean'] - 300 / 24) < 0.06, s['mean'])
    check('peak = highest value, its time on the local clock', s['max']['v'] == 60 and s['max']['t'] == '2026-07-01 03:00', s['max'])
    check('peak ÷ mean = strongest hour of the mean profile ÷ mean', abs(s['ratio'] - 60 / 12.5) < 0.02, s['ratio'])
    check('share in the 4 dearest hours', abs(s['top4'] - 80.0) < 0.05, s.get('top4'))
    check('correlation of the day, averaged over days', s['corrDays'] == 2 and 0.5 < s['corr'] < 1, s.get('corr'))
    check('charging and round trip', s['chgMean'] == 12.5 and s['roundTrip'] == 100.0, (s.get('chgMean'), s.get('roundTrip')))
    check('the fan: median and P99 by hour', s['fan']['p50'][18] == 60 and s['fan']['p99'][0] == 0, s['fan']['p50'][18])
    f.build_summary()
    j = json.load(open(f.SUMMARY))
    check('summary: zones ordered France first', j['order'][0] == 'FR' and 'BE' in j['order'], j['order'])
    check('summary: the sources of each zone', set(j['zones']['FR']['sources']) == {'rte', 'ec'} and j['zones']['BE']['original'] == 'Elia')
finally:
    shutil.rmtree(tmp)

# ── the data on disk the page reads ──
p = os.path.join(ROOT, 'data', 'history', 'bess_fleet.json')
if os.path.exists(p):
    j = json.load(open(p))
    check('data: France first, Belgium present', j['order'][0] == 'FR' and 'BE' in j['zones'], j['order'][:3])
    ok = all(len(s['hourMean']) == 24 and all(len(v) == 24 for v in s['fan'].values()) for z in j['zones'].values() for s in z['semesters'].values())
    check('data: 24 hours in every profile and fan', ok)

print(f'{len(fails)} failed' if fails else 'PASSED: battery fleet parser and figures')
sys.exit(1 if fails else 0)
