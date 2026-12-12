#!/usr/bin/env python3
"""Computed price records in the events calendar (scripts/price_events.py), on synthetic history files:
thresholds (yearly average record, dearest quarter-hour since more than 365 days, imbalance price, peak coupling in the
top 5), no duplicate on a rerun, a hand-written event of the same day and kind wins, date = the delivery day."""
import json
import os
import sys
import tempfile
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import brief_events as be  # noqa: E402
import price_events as pe  # noqa: E402

errors = []


def check(ok, msg):
    if not ok:
        errors.append(msg)


def days(a, b):
    d, e = date.fromisoformat(a), date.fromisoformat(b)
    while d <= e:
        yield d.isoformat()
        d += timedelta(days=1)


tmp = tempfile.mkdtemp()
os.makedirs(os.path.join(tmp, 'daily'))
os.makedirs(os.path.join(tmp, 'fr_imbalance_price'))
be.DATA, be.FIRST_DAY = tmp, '2025-01-01'
be._stats.cache_clear()

# day-ahead: flat 100 €/MWh; 10 Jan. 2025 peaks at 500 (quarter-hour 70 = 17:30); two later days peak at 450
peaks = {'2025-01-10': 500, '2025-12-01': 450, '2026-03-01': 450}
for d in days('2025-01-01', '2026-03-31'):
    fr = [100.0] * 96
    if d in peaks:
        fr[70] = peaks[d]
    json.dump({'zones': {'FR': {'hourly': fr, 'avg': 100.0}}}, open(os.path.join(tmp, 'daily', d + '.json'), 'w'))

# published daily averages: 2025 has a record on its 10th day (too early); 2026 a +6 % record on 5 March, +1.9 % the next day
rows = [{'d': d, 'avg': 100.0} for d in days('2025-01-01', '2025-12-31')]
rows[9]['avg'] = 300.0
y26 = {d: 100.0 for d in days('2026-01-01', '2026-03-31')}
y26.update({'2026-03-05': 106.0, '2026-03-06': 108.0, '2026-03-20': 40.0})
rows += [{'d': d, 'avg': v} for d, v in y26.items()]
json.dump({'zones': {'FR': rows}}, open(os.path.join(tmp, 'summary_fr.json'), 'w'))

# imbalance: thresholds are strict (3 000 and −1 000 themselves are not events)
imb = {}
for d, hi, lo in (('2026-03-10', 3000.0, 0.0), ('2026-03-11', 3000.5, 0.0), ('2026-03-12', 50.0, -1000.0), ('2026-03-13', 50.0, -1001.0)):
    s = [50.0] * 96
    s[61], s[10] = hi, lo
    imb[d] = {'short': s, 'long': list(s)}
json.dump({'days': imb}, open(os.path.join(tmp, 'fr_imbalance_price', '2026-03.json'), 'w'))

rules = lambda d: [e['rule'] for e in pe.detect(d)]   # noqa: E731

# ── thresholds ──
check(rules('2025-01-10') == ['qh_high'], f'2025-01-10: a yearly record before the 60th day is no event ({rules("2025-01-10")})')
check(rules('2026-03-05') == ['year_high'], f'2026-03-05: +6 % on the year\'s high is an event ({rules("2026-03-05")})')
check(rules('2026-03-06') == [], f'2026-03-06: +1.9 % on the year\'s high is no event ({rules("2026-03-06")})')
check(rules('2026-03-20') == ['year_low'], f'2026-03-20: the year\'s low by 60 % is an event ({rules("2026-03-20")})')
check(rules('2025-12-01') == [], f'2025-12-01: a dearer quarter-hour 325 days before, no event ({rules("2025-12-01")})')
q = pe.detect('2026-03-01')
check([e['rule'] for e in q] == ['qh_high'] and 'depuis le 10 janv. 2025' in q[0]['title'][0] and '17 h 30' in q[0]['title'][0]
      and 'since 10 Jan. 2025' in q[0]['title'][1],
      f'2026-03-01: dearest since more than 365 days, « le plus cher depuis le 10 janv. 2025 » ({q and q[0]["title"]})')
check(rules('2026-03-10') == [] and rules('2026-03-11') == ['imb_high'], 'imbalance: above 3 000 €/MWh only')
check(rules('2026-03-12') == [] and rules('2026-03-13') == ['imb_low'], 'imbalance: below −1 000 €/MWh only')
i = pe.detect('2026-03-11')[0]
check('15 h 15' in i['title'][0] and '15:15' in i['title'][1] and i['source'][0] == 'ENTSO-E A85' and i['theme'] == 'equilibrage',
      f'imbalance: hour, source and theme ({i["title"]}, {i["source"]})')

# peak coupling: in the top 5 of the rest_gap ranking since the series starts, not below
def cp(d, gap):
    return {'d': d, 'coupling': {'rest_gap': gap, 'rest_fr': 300, 'episodes': [
        {'from': '18:45', 'to': '20:15', 'with': ['DE_LU'], 'max': 864.94, 'max_t': '18:45'}]}}


before = [cp(f'2020-01-0{k}', g) for k, g in enumerate((300, 250, 200, 150, 120, 110), 1)]
c = pe.coupling_record(cp('2026-12-03', 130), before)
check(len(c) == 1 and c[0]['title'] == ['865 €/MWh à 18 h 45, France au prix allemand', '865 €/MWh at 18:45, France at the German price'],
      f'coupling ranked 5th: an event, titled with the figure and the hour ({c and c[0]["title"]})')
check(pe.coupling_record(cp('2026-12-03', 115), before) == [], 'coupling ranked 6th: no event')

# ── the file: no duplicate on a rerun, the hand-written event wins, date = delivery day ──
ev = os.path.join(tmp, 'events.json')
hand = {'id': 'hand', 'date': '2026-03-20', 'kind': 'marche', 'theme': 'marche', 'title': ['Main', 'Hand'], 'text': ['', ''],
        'source': ['Source', 'https://example.org/']}
json.dump({'updated': '2026-01-01', 'items': [hand]}, open(ev, 'w'))
ds = list(days('2026-03-01', '2026-03-31'))
pe.run(ds, path=ev, today=date(2026, 3, 31))
first = json.load(open(ev))['items']
pe.run(ds, path=ev, today=date(2026, 4, 1))
again = json.load(open(ev))
check(again['items'] == first, 'a rerun changes nothing')
check(again['updated'] == '2026-03-31', 'a rerun with nothing new keeps the date of the last change')
ids = [e['id'] for e in again['items']]
check(len(ids) == len(set(ids)), 'no duplicate ids')
check(not any(e.get('auto') and e['date'] == '2026-03-20' for e in first), 'a hand-written market event of the same day wins')
th = [{'date': '2026-03-11', 'kind': 'reseau', 'theme': 'equilibrage', 'id': 'h2'}]
check(pe.merge(th, '2026-03-11', pe.detect('2026-03-11')) == th, 'a hand-written event of the same day and theme wins (another kind)')
check(len(pe.merge(th, '2026-03-05', pe.detect('2026-03-05'))) == 2, 'a hand-written event of another day changes nothing')
check(sorted(e['date'] for e in first if e.get('auto')) == ['2026-03-01', '2026-03-05', '2026-03-11', '2026-03-13'],
      f'events dated on their delivery day ({sorted(e["date"] for e in first if e.get("auto"))})')
check(all(e['id'] == f'auto-{e["rule"]}-{e["date"]}' and e['kind'] == 'marche' and len(e['title']) == 2 and len(e['text']) == 2
          and e['source'][1].startswith('https://') for e in first if e.get('auto')), 'stable id, kind, FR/EN title and text, source')

# ── the published file ──
P = json.load(open(os.path.join(ROOT, 'data', 'events.json'), encoding='utf-8'))
auto = [e for e in P['items'] if e.get('auto')]
check(len({e['id'] for e in P['items']}) == len(P['items']), 'data/events.json: unique ids')
check(all(e['kind'] in P['kinds'] and e['theme'] in P['themes'] for e in auto), 'data/events.json: computed events use known kinds and themes')
check(not any(e['date'] == h['date'] and (h['kind'] == e['kind'] or h['theme'] == e['theme']) for e in auto for h in P['items'] if not h.get('auto')),
      'data/events.json: no computed event on a day with a hand-written one of the same kind')

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ price events: thresholds, rerun, hand-written precedence, delivery day ({len(auto)} computed in data/events.json)')
