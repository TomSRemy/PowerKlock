"""Norwegian gas into the EU (python3 tests/test_norway_gas.py): scripts/fetch_norway_gas.py reads a saved ENTSOG
answer (tests/fixtures/entsog/norway_operationaldata.json, real records of 12-13 Dec. 2026, no network): only entry
« Physical Flow » counts, a point reported by two operators is counted once, a day with a missing point has no total;
then the « Norvège » card of the newsletter's winter marks (scripts/news_letter.py › norway_mark) and its colour."""
import json
import os
import sys
import tempfile
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import fetch_norway_gas as F   # noqa: E402

doc = json.load(open(os.path.join(ROOT, 'tests', 'fixtures', 'entsog', 'norway_operationaldata.json')))
by = F.parse(doc)
# Allocation and the exit side are left out; kWh/d → GWh/d
assert abs(by['ITP-00105']['2026-12-12'] - 306.130) < 0.01, by['ITP-00105']
assert abs(by['ITP-00126']['2026-12-12'] - 719.646) < 0.01
rows = F.combine(by)
assert [r[0] for r in rows] == ['2026-12-12'], 'a day with missing points must have no total'
d, tot, parts = rows[0]
# Dornum once (OGE and GUD both report the whole point), Emden GUD/Thyssengas once (one shared meter)
want = 719.646 + 438.702 + 306.081 + 34.629 + 481.198 + 521.209 + 256.636
assert abs(tot - want) < 0.5, (tot, want)
assert set(parts) == {g[0] for g in F.GROUPS}
assert all(g[2] != 'UK' for g in F.GROUPS), 'UK terminals carry British fields too: EU points only'
print('ok ENTSOG answer: physical entry flows, each point once, complete days only')

# summary: 7-day mean against the same weekdays a year earlier (364 days)
d0 = date(2026, 12, 13)
hist = [[(d0 - timedelta(days=k)).isoformat(), 2700.0, {}] for k in range(7)]
hist += [[(d0 - timedelta(days=364 + k)).isoformat(), 3000.0, {}] for k in range(7)]
hist.sort()
hist[-1][2] = {g[0]: 2700.0 / len(F.GROUPS) for g in F.GROUPS}
s = F.summary(hist)
assert s['date'] == '2026-12-13' and s['vs_ly_pct'] == -10.0, s
assert abs(s['mcm'] - 2700 / F.KWH_PER_M3) < 0.1
print('ok summary: last day, 7-day mean, same week last year')

os.chdir(ROOT)
import news_letter as nl   # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    p = os.path.join(tmp, 'n.json')

    def card(latest, today=date(2026, 12, 15)):
        json.dump({'latest': latest}, open(p, 'w'))
        return nl.norway_mark(today, p)
    base = {'date': '2026-12-13', 'gwh': 2795.6, 'mcm': 252.8, 'avg7_mcm': 250.0}
    c = card(dict(base, vs_ly_pct=-6.2))
    assert c and c[0]['label'] == 'Norvège' and c[0]['value'] == '253 Mm³/j' and c[0]['tone'] == 'up', c
    assert c[0]['sub'] == 'moy. 7 j 250 · −6 % sur un an' and c[0]['sub_en'] == '7-day avg 250 · −6 % on a year', c
    assert card(dict(base, vs_ly_pct=5.0))[0]['tone'] == 'down'
    assert card(dict(base, vs_ly_pct=1.6))[0]['tone'] is None
    assert card(dict(base, vs_ly_pct=None))[0]['tone'] is None
    assert card(dict(base, vs_ly_pct=1.6), date(2026, 12, 20)) == [], 'a stale figure is not shown'
    assert nl.norway_mark(date(2026, 12, 15), os.path.join(tmp, 'none.json')) == []
print('ok newsletter « Norvège » card: value, comparison, red below last year, green above, absent when stale')
