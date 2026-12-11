"""Day-ahead prices on the clock-change days (python3 tests/test_prices_dst.py).
Synthetic ENTSO-E A44 documents: a normal day, the 25-hour day (last Sunday of October)
and the 23-hour day (last Sunday of March), quarter-hourly and hourly, read by
scripts/fetch_data.parse_prices. Each price equals the local hour it belongs to, so a
misplaced hour shows at once."""
import os, sys
os.environ.setdefault('ENTSOE_TOKEN', 'test')
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import importlib.util
spec = importlib.util.spec_from_file_location('fd', os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts', 'fetch_data.py'))
fd = importlib.util.module_from_spec(spec); spec.loader.exec_module(fd)

NS = 'urn:iec62325.351:tc57wg16:451-3:publicationdocument:7:3'


def doc(start, end, res, prices):
    pts = ''.join(f'<Point><position>{i + 1}</position><price.amount>{p}</price.amount></Point>' for i, p in enumerate(prices))
    return (f'<Publication_MarketDocument xmlns="{NS}"><TimeSeries><Period><timeInterval><start>{start}</start><end>{end}</end></timeInterval>'
            f'<resolution>{res}</resolution>{pts}</Period></TimeSeries></Publication_MarketDocument>')


def local_hours(rep, kind):
    """the local clock hour of each hour of the day: 0..23, with the changing hour (rep: 1 WET, 2 CET, 3 EET)
    twice (long day) or skipped (short day)"""
    if kind == 'long':
        return list(range(rep + 1)) + list(range(rep, 24))
    if kind == 'short':
        return list(range(rep)) + list(range(rep + 1, 24))
    return list(range(24))


def check(name, start, end, req0, req1, kind, res, rep=2):
    hours = local_hours(rep, kind)
    per = 4 if res == 'PT15M' else 1
    prices = [h for h in hours for _ in range(per)]
    pts = fd.parse_prices(doc(start, end, res, prices), req0, req1)
    assert len(pts) == 96, f'{name}: {len(pts)} slots'
    for p in pts:
        h = p['hour'] // 4
        if kind == 'short' and h == rep:
            assert p['price'] is None, f'{name}: skipped hour filled ({p})'
        else:
            assert p['price'] == h, f'{name}: slot {p["hour"]} holds hour {p["price"]}, expected {h}'
    print('ok', name)


# Paris zone (CET/CEST): local midnight = 22:00 or 23:00 UTC the day before
check('normal day, 15 min', '2026-10-23T22:00Z', '2026-10-24T22:00Z', '202610232200', '202610242200', 'normal', 'PT15M')
check('25-hour day, 15 min', '2026-10-24T22:00Z', '2026-10-25T23:00Z', '202610242200', '202610252300', 'long', 'PT15M')
check('25-hour day, hourly', '2026-10-24T22:00Z', '2026-10-25T23:00Z', '202610242200', '202610252300', 'long', 'PT60M')
check('23-hour day, 15 min', '2027-03-27T23:00Z', '2027-03-28T22:00Z', '202703272300', '202703282200', 'short', 'PT15M')
check('23-hour day, hourly', '2027-03-27T23:00Z', '2027-03-28T22:00Z', '202703272300', '202703282200', 'short', 'PT60M')
# Finland (EET/EEST) and Portugal (WET/WEST): the same rule
check('25-hour day, EET zone', '2026-10-24T21:00Z', '2026-10-25T22:00Z', '202610242100', '202610252200', 'long', 'PT15M', rep=3)
check('25-hour day, WET zone', '2026-10-24T23:00Z', '2026-10-26T00:00Z', '202610242300', '202610260000', 'long', 'PT15M', rep=1)
print('all clock-change tests passed')

# Germany-Luxembourg: two series for the same day, sequence 2 first in the document; sequence 1 (SDAC) must win
x = (f'<Publication_MarketDocument xmlns="{NS}">'
     '<TimeSeries><classificationSequence_AttributeInstanceComponent.position>2</classificationSequence_AttributeInstanceComponent.position>'
     '<Period><timeInterval><start>2026-09-20T22:00Z</start><end>2026-09-21T22:00Z</end></timeInterval><resolution>PT15M</resolution>'
     + ''.join(f'<Point><position>{i + 1}</position><price.amount>200</price.amount></Point>' for i in range(96)) + '</Period></TimeSeries>'
     '<TimeSeries><classificationSequence_AttributeInstanceComponent.position>1</classificationSequence_AttributeInstanceComponent.position>'
     '<Period><timeInterval><start>2026-09-20T22:00Z</start><end>2026-09-21T22:00Z</end></timeInterval><resolution>PT15M</resolution>'
     + ''.join(f'<Point><position>{i + 1}</position><price.amount>100</price.amount></Point>' for i in range(96)) + '</Period></TimeSeries></Publication_MarketDocument>')
pts = fd.parse_prices(x, '202609202200', '202609212200')
assert all(p['price'] == 100 for p in pts), 'sequence 2 kept instead of 1'
import enrich_summary as es
v = es._parse_prices_xml(x, es._parse_dt('202609202200'), es._parse_dt('202609212200'))
assert all(p == 100 for p in v), 'backfill reader: sequence 2 kept instead of 1'
print('ok two series: sequence 1 (SDAC) kept by both readers')

# Bulgaria published in BGN: converted to euros at the fixed rate
xb = (f'<Publication_MarketDocument xmlns="{NS}"><TimeSeries><currency_Unit.name>BGN</currency_Unit.name>'
      '<Period><timeInterval><start>2021-10-14T22:00Z</start><end>2021-10-15T22:00Z</end></timeInterval><resolution>PT60M</resolution>'
      + ''.join(f'<Point><position>{i + 1}</position><price.amount>195.583</price.amount></Point>' for i in range(24)) + '</Period></TimeSeries></Publication_MarketDocument>')
pts = fd.parse_prices(xb, '202110142200', '202110152200')
assert all(abs(p['price'] - 100) < 1e-6 for p in pts), pts[:2]
v = es._parse_prices_xml(xb, es._parse_dt('202110142200'), es._parse_dt('202110152200'))
assert all(abs(x - 100) < 1e-6 for x in v), v[:2]
print('ok BGN prices converted to euros by both readers')

# 21 Nov 2026: France not yet published for the day, the next day already out. A request on the UTC day
# (21 Nov 00:00 → 22 Nov 00:00 UTC) gets only the 22 Nov period, which touches it for one hour: no price
# for 21 Nov, never the 22 Nov prices filed under 21 Nov. With both days published, 21 Nov is kept.
nxt = doc('2026-11-21T23:00Z', '2026-11-22T23:00Z', 'PT15M', [90.0] * 96)
assert fd.parse_prices(nxt, '202611210000', '202611220000') == [], 'next day filed under the day asked for'
assert all(v is None for v in es._parse_prices_xml(nxt, es._parse_dt('202611210000'), es._parse_dt('202611220000'))), 'backfill reader: next day kept'
both = nxt.replace('<TimeSeries>', '<TimeSeries><Period><timeInterval><start>2026-11-20T23:00Z</start><end>2026-11-21T23:00Z</end></timeInterval>'
                   '<resolution>PT15M</resolution>' + ''.join(f'<Point><position>{i + 1}</position><price.amount>190</price.amount></Point>' for i in range(96))
                   + '</Period></TimeSeries><TimeSeries>', 1)
assert all(p['price'] == 190 for p in fd.parse_prices(both, '202611210000', '202611220000')), 'day asked for not kept'
print('ok a day not yet published stays empty (the next day is not filed under it)')

# 25-hour day: the day's figures are counted on its 100 quarter-hours, not on the 96 slots. The first 02:00 hour is
# negative for two quarter-hours, the second time it is positive: 0.5 h negative as published (the slots, which hold
# the repeated hour once, averaged, would say 0 h), minimum -10, average over 100 points. Belgium, 25 Oct. 2026:
# 5.5 h negative at ENTSO-E and Energy-Charts, 5.0 h on the slots.
import pk_time
long_p = [50.0] * 100
long_p[8], long_p[9] = -10.0, -10.0      # 02:00 and 02:15, first time
long_p[12], long_p[13] = 30.0, 30.0      # 02:00 and 02:15, second time
xl = doc('2026-10-24T22:00Z', '2026-10-25T23:00Z', 'PT15M', long_p)
for name, slots in (('live reader', fd.parse_prices(xl, '202610242200', '202610252300')),
                    ('backfill reader', es._parse_prices_xml(xl, es._parse_dt('202610242200'), es._parse_dt('202610252300')))):
    st = pk_time.day_stats(slots)
    assert st['negH'] == 0.5, f'{name}: negative hours {st["negH"]}, expected 0.5'
    assert st['min'] == -10.0 and st['max'] == 50.0, f'{name}: {st}'
    assert st['avg'] == round(sum(long_p) / 100, 2), f'{name}: average {st["avg"]} is not the mean of the 100 points'
snap = es.build_daily_snapshot('2026-10-25', {'BE': es._parse_prices_xml(xl, es._parse_dt('202610242200'), es._parse_dt('202610252300'))}, {})
assert snap['zones']['BE']['negH'] == 0.5 and snap['zones']['BE']['avg'] == round(sum(long_p) / 100, 2), snap['zones']['BE']
assert len(snap['zones']['BE']['hourly']) == 96
# hours to the quarter-hour: 11 negative quarter-hours are 2.75 h, not 2.8 h
q = [10.0] * 96
for i in range(11):
    q[40 + i] = -1.0
assert es.build_daily_snapshot('2026-03-19', {'FR': q}, {})['zones']['FR']['negH'] == 2.75
# monthly weights: the hour 02:00-03:00 of the last Sunday of October counts twice, no other slot does
assert sum(pk_time.slot_weights('2026-10-25')) == 100 and pk_time.slot_weights('2026-10-25')[8:12] == [2, 2, 2, 2]
assert sum(pk_time.slot_weights('2026-10-18')) == 96 and sum(pk_time.slot_weights('2026-03-29')) == 96 and sum(pk_time.slot_weights('2025-10-26')) == 100
print('ok 25-hour day: average, extremes and negative hours on the 100 quarter-hours; hours to the quarter-hour')

# The stored history, recounted once by scripts/fix_negh_2026_12.py (owner's go, 11 Dec. 2026): the negative hours
# rounded to a tenth (742 zone-days) are back to the quarter-hour in the daily files and in summary.json. Reference
# values: the published quarter-hours (ENTSO-E). Belgium 25 Oct. 2026 (5.5 h published) is not among them: its 96
# stored slots hold the repeated hour once, so it stays 5.0 h until the day is fetched again from ENTSO-E.
import json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = {('2026-03-19', 'FR'): 2.75, ('2026-03-19', 'ES'): 2.75, ('2026-03-19', 'DE_LU'): 0.25, ('2025-10-04', 'FR'): 4.25,
       ('2025-10-04', 'DE_LU'): 19.75, ('2025-10-04', 'BE'): 13.25, ('2025-11-04', 'FR'): 0.25, ('2025-10-08', 'FI'): 3.75}
summ = json.load(open(os.path.join(ROOT, 'data', 'history', 'summary.json')))['zones']
for (d, z), v in REF.items():
    e = json.load(open(os.path.join(ROOT, 'data', 'history', 'daily', d + '.json')))['zones'][z]
    assert e['negH'] == v, f'{d} {z}: daily file says {e["negH"]} h, published {v} h'
    assert e['negH'] == pk_time.day_stats(e['hourly'])['negH'], f'{d} {z}: not the count of its own slots'
    row = next(r for r in summ[z] if r['d'] == d)
    assert row['negH'] == v, f'{d} {z}: summary.json says {row["negH"]} h, published {v} h'
fr_lite = {r['d']: r for r in json.load(open(os.path.join(ROOT, 'data', 'history', 'summary_fr.json')))['zones']['FR']}
assert fr_lite['2026-03-19']['negH'] == 2.75, fr_lite['2026-03-19']
print('ok stored history: negative hours to the quarter-hour (France 19 Mar. 2026: 2.75 h)')
