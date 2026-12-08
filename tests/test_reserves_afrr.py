"""French aFRR capacity prices (scripts/fetch_reserves.py › afrr_days), without network and without a token.

Since 8 Oct. 2026 ENTSO-E refused every day: « The number of instances (1339) exceeds the allowed maximum (100) for data
item PROCURED_BALANCING_CAPACITY_R3 ». A synthetic platform answers the same refusal for any window holding more than
100 instances, and an A15 document otherwise; the fetcher must cut each day into windows small enough, count a point
once when two windows return it, weight prices by the procured MW, keep the delivery day in Paris time (25-hour day
included), learn the window size for the next days and stop at its call budget.
"""
import os
import sys
import types
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
try:
    import requests  # noqa: F401
except ImportError:      # the CI's Python may have no requests: nothing here reaches the network
    sys.modules['requests'] = types.SimpleNamespace(RequestException=OSError, get=None, post=None)
import fetch_reserves as fr  # noqa: E402

errors = []
NS = 'urn:iec62325.351:tc57wg16:451-6:balancingdocument:4:4'
QH = timedelta(minutes=15)
PER_QH = 15          # instances (one TimeSeries per bid) per quarter-hour: 1 440 a day, as the refusal said


def ts_xml(mrid, direction, start, price, qty, res='PT15M'):
    return (f'<TimeSeries><mRID>{mrid}</mRID><businessType>B95</businessType><flowDirection.direction>{direction}'
            f'</flowDirection.direction><Period><timeInterval><start>{start:%Y-%m-%dT%H:%MZ}</start><end>'
            f'{start + QH:%Y-%m-%dT%H:%MZ}</end></timeInterval><resolution>{res}</resolution><Point><position>1</position>'
            f'<quantity>{qty}</quantity><procurement_Price.amount>{price}</procurement_Price.amount></Point></Period></TimeSeries>')


def platform(calls):
    """A stand-in for ENTSO-E's fetch(): bids every quarter-hour, up at 10 €/MW/h for 1 MW and 20 €/MW/h for 3 MW
    (weighted 17.5), down at 4 €/MW/h; plus one daily contract at 0 that every window repeats (counted once)."""
    def fetch(p):
        calls.append(p)
        assert p['documentType'] == 'A15' and p['processType'] == 'A51' and 'securityToken' not in p
        t0 = datetime.strptime(p['periodStart'], '%Y%m%d%H%M').replace(tzinfo=timezone.utc)
        t1 = datetime.strptime(p['periodEnd'], '%Y%m%d%H%M').replace(tzinfo=timezone.utc)
        n = int((t1 - t0) / QH) * PER_QH + 1
        if n > 100:
            raise RuntimeError(f'ENTSO-E HTTP 400 for A15: The number of instances ({n}) exceeds the allowed maximum (100) '
                               'for data item PROCURED_BALANCING_CAPACITY_R3.')
        body, t = [], t0
        while t < t1:
            body.append(ts_xml(f'u1-{t:%H%M}', 'A01', t, 10, 1))
            body.append(ts_xml(f'u2-{t:%H%M}', 'A01', t, 20, 3))
            body.append(ts_xml(f'd1-{t:%H%M}', 'A02', t, 4, 2))
            t += QH
        day0 = t0.replace(hour=23, minute=0) - timedelta(days=1) if t0.hour < 23 else t0.replace(hour=23, minute=0)
        body.append(ts_xml('daily', 'A02', day0, 4, 2, res='P1D'))
        return f'<Balancing_MarketDocument xmlns="{NS}">' + ''.join(body) + '</Balancing_MarketDocument>'
    return fetch


def check(name, cond, info=''):
    if not cond:
        errors.append(f'{name}: {info}')


# one ordinary day, then one with 25 hours (end of summer time), asked with no pause
fr.DIAG.clear()
calls = []
out = fr.afrr_days([date(2026, 10, 24), date(2026, 10, 25)], platform(calls), pause=0)
check('two days priced', set(out) == {'2026-10-24', '2026-10-25'}, out)
check('up weighted by MW', out.get('2026-10-24', {}).get('up') == 17.5, out)
check('down', out.get('2026-10-24', {}).get('down') == 4.0, out)
check('25-hour day priced', out.get('2026-10-25', {}).get('up') == 17.5, out)
first = [c for c in calls if c['periodStart'] < '202610242200']
second = [c for c in calls if c['periodStart'] >= '202610242200']
check('the first day is split after one refusal', 10 <= len(first) <= 40, f'{len(first)} calls')
check('the second day starts with the learnt window (no refused call)', len(second) <= 30, f'{len(second)} calls')
check('the call count is reported', any(f'{len(calls)} calls' in x for x in fr.DIAG), (len(calls), fr.DIAG))
check('diag says how', any('windows of' in x for x in fr.DIAG), fr.DIAG)

# a point repeated by every window counts once: the daily contract at 4 €/MW/h does not change the down average
pts = fr.a15_points(platform([])({'documentType': 'A15', 'processType': 'A51', 'periodStart': '202610232200', 'periodEnd': '202610232300'}))
check('parsed points', len(pts) == 4 * 3 + 1, len(pts))
check('dedup', fr.day_average(pts + pts, datetime(2026, 10, 23, 22, tzinfo=timezone.utc), datetime(2026, 10, 24, 22, tzinfo=timezone.utc))
      == {'down': 4.0, 'up': 17.5})

# a window that is split always covers the day without gap or overlap, on quarter-hours
t0, t1 = datetime(2026, 3, 28, 23, tzinfo=timezone.utc), datetime(2026, 3, 29, 22, tzinfo=timezone.utc)
w = fr.split_window(t0, t1, 17)
check('split covers', w[0][0] == t0 and w[-1][1] == t1 and all(a[1] == b[0] for a, b in zip(w, w[1:])), w)
check('split on quarter-hours', all((a - t0) % QH == timedelta(0) for a, _ in w))

# the call budget stops the run cleanly, the days already priced are kept
fr.DIAG.clear()
old = fr.CALL_BUDGET
fr.CALL_BUDGET = 40
try:
    out = fr.afrr_days([date(2026, 11, 1) + timedelta(days=i) for i in range(5)], platform([]), pause=0)
finally:
    fr.CALL_BUDGET = old
check('budget: some days kept', 1 <= len(out) < 5, out)
check('budget: said in diag', any('calls spent' in x for x in fr.DIAG), fr.DIAG)

# another refusal (a wrong token, the platform down) is reported, scrubbed, and three in a row stop the run
fr.DIAG.clear()


def down(p):
    raise RuntimeError('ENTSO-E HTTP 401 for A15: securityToken=abc123 Unauthorized')


out = fr.afrr_days([date(2026, 11, 1) + timedelta(days=i) for i in range(5)], down, scrub=lambda e: str(e).replace('abc123', '***'), pause=0)
check('refused: nothing', out == {}, out)
check('refused: 3 then stop', sum('401' in x for x in fr.DIAG) == 3, fr.DIAG)
check('refused: no token in diag', not any('abc123' in x for x in fr.DIAG), fr.DIAG)

# aFRR energy: PICASSO cross-border marginal prices (TransnetBW CSV, one row per 4-second cycle, RTE_POS / RTE_NEG)
def cbmp_csv(day_utc0, hours, up_at, n_missing=0):
    """A synthetic CBMP file: up price up_at(t) or N/A, down 50 in the first hour only, another TSO's column around."""
    rows = ['﻿"Zeit (ISO 8601)";50HZT_POS;50HZT_NEG;RTE_POS;RTE_NEG;TNG_POS;TNG_NEG']
    for k in range(hours * 900 - n_missing):
        t = day_utc0 + timedelta(seconds=4 * k)
        u = up_at(t)
        rows.append(f'{t:%Y-%m-%dT%H:%M:%SZ};1;N/A;{"N/A" if u is None else u};{50 if k < 900 else "N/A"};2;3')
    rows.append(f'{day_utc0 + timedelta(hours=hours):%Y-%m-%dT%H:%M:%SZ};1;1;99999;99999;1;1')   # the next day: left out
    return '\n'.join(rows) + '\n'


# 7 Dec. 2026 (Paris = UTC+1): 300 €/MWh all day, 15 000 €/MWh for the quarter-hour 15:15 (the imbalance spike),
# no up price for the quarter-hour 03:00
P0 = datetime(2026, 12, 6, 23, tzinfo=timezone.utc)
spike = (datetime(2026, 12, 7, 14, 15, tzinfo=timezone.utc), datetime(2026, 12, 7, 14, 30, tzinfo=timezone.utc))
hole = (datetime(2026, 12, 7, 2, tzinfo=timezone.utc), datetime(2026, 12, 7, 2, 15, tzinfo=timezone.utc))
v = fr.cbmp_day(cbmp_csv(P0, 24, lambda t: 15000 if spike[0] <= t < spike[1] else None if hole[0] <= t < hole[1] else 300), date(2026, 12, 7))
check('cbmp: parsed', v is not None, v)
if v:
    s, q = v
    check('cbmp: quarter-hour 15:15 in Paris time', q['up'][61] == 15000 and q['up'][60] == 300, q['up'][58:64])
    check('cbmp: no price → null', q['up'][12] is None and q['down'][4] is None and q['down'][0] == 50, (q['up'][12], q['down'][:5]))
    check('cbmp: day mean over priced cycles', s['up'] == round((300 * (21600 - 450) + 15000 * 225) / (21600 - 225), 2), s)
    check('cbmp: extremes and shares', s['up_max'] == 15000 and s['up_qh_max'] == 15000 and s['down_min'] == 50
          and s['down_share'] == round(100 * 900 / 21600, 1) and s['up_share'] == round(100 * 21375 / 21600, 1), s)
check('cbmp: incomplete day refused', fr.cbmp_day(cbmp_csv(P0, 24, lambda t: 1, n_missing=3000), date(2026, 12, 7)) is None)
check('cbmp: no RTE column', fr.cbmp_day('Zeit;TNG_POS;TNG_NEG\n2026-12-06T23:00:00Z;1;1\n', date(2026, 12, 7)) is None)
v = fr.cbmp_day(cbmp_csv(datetime(2026, 10, 24, 22, tzinfo=timezone.utc), 25, lambda t: 10), date(2026, 10, 25))
check('cbmp: 25-hour day folded on 96', v is not None and len(v[1]['up']) == 96 and v[0]['up'] == 10, v and v[0])

fr.DIAG.clear()


class Resp:
    def __init__(self, code, text=''):
        self.status_code, self.text, self.encoding = code, text, None


out, qhs = fr.afrr_energy([date(2026, 12, i) for i in (7, 6, 5, 4, 3)],
                          get=lambda d: Resp(200, cbmp_csv(P0, 24, lambda t: 300)) if d.day == 7 else Resp(503), pause=0)
check('picasso: the good day kept', list(out) == ['2026-12-07'] and list(qhs) == ['2026-12-07'], out)
check('picasso: 3 failures then stop', sum('HTTP 503' in x for x in fr.DIAG) == 3, fr.DIAG)

if errors:
    print('\n'.join('FAIL ' + e for e in errors))
    sys.exit(1)
print('aFRR fetch (synthetic ENTSO-E, 100-instance cap; synthetic PICASSO CBMP): all checks pass')
