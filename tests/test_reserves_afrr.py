"""French aFRR capacity prices (scripts/fetch_reserves.py), without network and without a token.

The source since 11 Dec. 2026 is RTE's Services Portal (results of the daily aFRR auction, hour by hour, up and down):
a synthetic answer in the portal's own shape checks the unit (price per 15-minute step × 4 = €/MW/h), the Paris
delivery day (23- and 25-hour days), that a partial day is left out, the FCR figures of the same answer, the calls of
a run, and the capacity mechanism figures (auction clearing price, over-the-counter guarantees).

ENTSO-E (afrr_days), the fallback that never answered for France:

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

# ── RTE Services Portal: « réserves contractualisées » (the source of French aFRR capacity prices) ──
PARIS = fr.ZoneInfo('Europe/Paris')


def rte_doc(d, up=lambda h: 10.0, down=lambda h: 2.0, fcr=lambda h: 8.0, drop=0, step=15):
    """A synthetic answer for Paris day d: one row per 15-minute step; aFRR prices in €/MW/h by Paris hour (the
    portal gives them per step: ÷ 4), FCR likewise; plus rows the reader must ignore (mFRR, SPE products, PERIODIC).
    drop: the last `drop` upward aFRR steps are missing."""
    t0 = datetime(d.year, d.month, d.day, tzinfo=PARIS).astimezone(timezone.utc)
    t1 = (datetime(d.year, d.month, d.day, tzinfo=PARIS) + timedelta(days=1)).astimezone(timezone.utc)
    n, rows = int((t1 - t0) / timedelta(minutes=step)), []
    for k in range(n):
        t = (t0 + timedelta(minutes=step * k)).astimezone(PARIS)
        iso = t.isoformat()
        row = lambda rt, dr, p, q, pt='STD', tp='DAILY': {'startDate': iso, 'productType': pt, 'direction': dr, 'volumeQuantity': 2500,  # noqa: E731
                                                         'quantity': q, 'price': p, 'temporality': tp, 'reserveType': rt}
        if k < n - drop:
            rows.append(row('AFRR', 'UP', up(t.hour) / 4, 600.0 if t.hour < 12 else 700.0))
        rows.append(row('AFRR', 'DOWN', down(t.hour) / 4, 650.0))
        rows.append(row('FCR', 'UP_DOWN', fcr(t.hour) / 4, 610.0))
        rows.append(row('MFRR', 'UP', 99.0, 1000.0, 'SPE0', 'PERIODIC'))
        rows.append(row('MFRR', 'DOWN', 77.0, 225.0, 'SPE'))
        rows.append(row('AFRR', 'UP', 500.0, 1.0, 'SPE'))          # not the standard product: ignored
    return {'timeStep': step, 'values': rows}


D = date(2026, 12, 5)
v = fr.rte_days(rte_doc(D, up=lambda h: 40.0 if h < 4 else 4.0, down=lambda h: 1.0 if h < 12 else 3.0)).get('2026-12-05', {})
check('rte: unit, price per step × 4 = €/MW/h, plain mean of the day', v.get('afrr') == {'up': 10.0, 'down': 2.0}, v)
check('rte: 6 blocks of 4 hours, Paris time', v.get('afrr_blocks') == {'up': [40.0, 4.0, 4.0, 4.0, 4.0, 4.0], 'down': [1.0, 1.0, 1.0, 3.0, 3.0, 3.0]}, v)
check('rte: one price per hour, in time order (the product of the auction is the hour)',
      v.get('afrr_hours') == {'up': [40.0] * 4 + [4.0] * 20, 'down': [1.0] * 12 + [3.0] * 12}, v.get('afrr_hours'))
check('rte: MW contracted, mean of the day', v.get('afrr_mw') == {'up': 650, 'down': 650}, v)
check('rte: FCR day = sum of the steps, blocks = sum of 4 hours', v.get('fcr') == 192.0 and v.get('fcr_blocks') == [32.0] * 6, v)
check('rte: only the days of the answer', list(fr.rte_days(rte_doc(D))) == ['2026-12-05'])
# 25-hour and 23-hour days: 100 and 92 steps, the day keeps its mean
for dd, hours in ((date(2026, 10, 25), 25), (date(2026, 3, 29), 23)):
    v = fr.rte_days(rte_doc(dd, fcr=lambda h: 4.0)).get(dd.isoformat(), {})
    check(f'rte: {hours}-hour day', v.get('afrr') == {'up': 10.0, 'down': 2.0} and v.get('fcr') == 4.0 * hours
          and len(v['afrr_hours']['up']) == hours, v)
# a day lacking steps in one direction: that direction is left out, the other and FCR stay
v = fr.rte_days(rte_doc(D, drop=8)).get('2026-12-05', {})
check('rte: a partial direction is left out', v.get('afrr') == {'down': 2.0} and 'fcr' in v, v)
check('rte: empty or odd answers', fr.rte_days({}) == {} and fr.rte_days({'timeStep': 15, 'values': [{'reserveType': 'AFRR'}]}) == {}
      and fr.rte_days(None) == {})

# the calls of one run: the last days again, then only the older weeks that lack a price; three failures stop
have = lambda x: {'fcr', 'afrr'} if x >= date(2026, 11, 1) else {'fcr'} if x >= date(2026, 10, 1) else set()  # noqa: E731
sp = fr.rte_spans(date(2026, 9, 20), date(2026, 12, 12), have)
check('spans: recent days first', sp[0] == (date(2026, 12, 2), date(2026, 12, 12)), sp[0])
check('spans: weeks already held are not asked again', all(a < date(2026, 11, 1) for a, _ in sp[1:]) and len(sp) == 8 and sp[-1][0] == date(2026, 9, 20), sp)
check('spans: no gap among the missing weeks', all(a[0] == b[1] + timedelta(days=1) for a, b in zip(sp[1:], sp[2:])), sp)
check('spans: capped per run', len(fr.rte_spans(date(2025, 1, 1), date(2026, 12, 12), lambda x: set(), more=5)) == 6)
fr.DIAG.clear()
asked = []


def portal(d0, d1):
    asked.append((d0, d1))
    if d0 < date(2026, 12, 1):
        raise RuntimeError('HTTP 503')
    out = {'timeStep': 15, 'values': []}
    for i in range((d1 - d0).days + 1):
        out['values'] += rte_doc(d0 + timedelta(days=i))['values']
    return out


got = fr.rte_reserves([(date(2026, 12, 2), date(2026, 12, 4))] + [(date(2026, 11, k), date(2026, 11, k + 1)) for k in (20, 18, 16, 14, 12)], get=portal, pause=0)
check('portal: the good days kept', sorted(got) == ['2026-12-02', '2026-12-03', '2026-12-04'] and got['2026-12-03']['afrr']['up'] == 10.0, sorted(got))
check('portal: 3 failures then stop', len(asked) == 4 and sum('HTTP 503' in x for x in fr.DIAG) == 3, (len(asked), fr.DIAG))
check('portal: counts in diag', any('3 days with an aFRR price' in x for x in fr.DIAG), fr.DIAG)
fr.DIAG.clear()
check('portal: no time left, nothing asked', fr.rte_reserves([(D, D)], get=portal, pause=0, left=lambda: 0) == {} and any('no time left' in x for x in fr.DIAG), fr.DIAG)

# the ENTSO-E fallback stops on its wall clock too
fr.DIAG.clear()
out = fr.afrr_days([date(2026, 11, 1)], platform([]), pause=0, seconds=-1)
check('fallback: time allowed over', out == {} and any('time allowed over' in x for x in fr.DIAG), fr.DIAG)

# capacity mechanism: RTE's auction (figures written the French way) and the guarantees traded over the counter
a = fr.capacity_auctions({'auctions': {'PL2627-1': {'auctionDate': '2026-07-06', 'clearingPrice': '28 182.99', 'clearingContractedVolume': '82 446.8',
                                                      'clearingFlexPrice': '14 967.20', 'clearingContractedFlexVolume': '4 700.0'},
                                         'PL2627-2': {'auctionDate': '2026-10-01', 'clearingPrice': None}}}, 2026)
check('capacity: auction parsed', a == {'PL2627-1': {'date': '2026-07-06', 'period': '2026-2027', 'price': 28182.99, 'mw': 82446.8, 'flex_price': 14967.2, 'flex_mw': 4700.0}}, a)
check('capacity: no auction yet', fr.capacity_auctions({'auctions': None}, 2027) == {})
o = fr.capacity_otc([
    {'date_saisie': '2026-08-19', 'type': 'Transaction', 'annee_livraison': '2026', 'quantite': '1 000', 'pugc': 0.1, 'prix_unitaire_eur_gc': '60'},
    {'date_saisie': '2026-09-02', 'type': 'Transaction', 'annee_livraison': '2026', 'quantite': '3 000', 'pugc': 0.1, 'prix_unitaire_eur_gc': '100'},
    {'date_saisie': '2026-09-03', 'type': 'Transaction', 'annee_livraison': '2026', 'quantite': '9 000', 'pugc': 0.1, 'prix_unitaire_eur_gc': None},
    {'date_saisie': '2026-09-04', 'type': 'Emission', 'annee_livraison': '2026', 'quantite': '9 000', 'pugc': 0.1, 'prix_unitaire_eur_gc': '5'}])
check('capacity: guarantees → €/MW/yr weighted by MW, indexed trades and other entries left out',
      o == {'2026': {'price': 900.0, 'mw': 400.0, 'n': 2, 'last': '2026-09-02'}}, o)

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

# Germany: what a bid at day-ahead ± m is called to deliver (pay-as-cleared): the same synthetic file, read on the
# RTE columns against a flat day-ahead price of 200: up 300 all day, 15 000 at 15:15, nothing at 03:00; down 50 in the first hour
g = fr.cbmp_bids(cbmp_csv(P0, 24, lambda t: 15000 if spike[0] <= t < spike[1] else None if hole[0] <= t < hole[1] else 300), date(2026, 12, 7),
                 [200.0] * 96, cols=('RTE_POS', 'RTE_NEG'))
check('bids: parsed, one list of 96 per level', g is not None and all(len(g[k]) == len(fr.DE_BIDS) and all(len(x) == 96 for x in g[k]) for k in ('up', 'pu', 'down', 'pd')), g and list(g))
if g:
    check('bids: an upward bid at day-ahead + 100 is called whenever the price reaches 300, paid 300',
          g['up'][2][60] == 1 and g['pu'][2][60] == 300 and g['up'][2][12] == 0 and g['pu'][2][12] is None, (g['up'][2][10:14], g['pu'][2][58:62]))
    check('bids: at day-ahead + 200 only the spike calls it, paid the spike price', sum(g['up'][3]) == 1 and g['up'][3][61] == 1 and g['pu'][3][61] == 15000, sum(g['up'][3]))
    check('bids: a downward bid is called when the price is at or under day-ahead − m, and pays it',
          g['down'][2][:5] == [1, 1, 1, 1, 0] and g['pd'][2][0] == 50 and sum(g['down'][3]) == 0, (g['down'][2][:5], g['pd'][2][:2], sum(g['down'][3])))
    # the ISEA bid (bess_optim realistic stack): day-ahead + 50 % of |day-ahead| = 300 upward, 100 downward
    r = g.get('rel') or {}
    check('bids: the ISEA bid at day-ahead ± 50 % of |day-ahead| is called at 300 up and at 50 down, paid the marginal price',
          r.get('k') == 0.5 and r['up'][60] == 1 and r['pu'][60] == 300 and r['up'][12] == 0 and r['down'][:5] == [1, 1, 1, 1, 0]
          and r['pd'][0] == 50, r and (r['up'][10:14], r['down'][:5]))
    gn = fr.cbmp_bids(cbmp_csv(P0, 24, lambda t: 250), date(2026, 12, 7), [-200.0] * 96, cols=('RTE_POS', 'RTE_NEG'))
    check('bids: a negative day-ahead price takes its absolute value (ISEA): up bid at -100, down bid at -300',
          gn and gn['rel']['up'][40] == 1 and sum(gn['rel']['down']) == 0, gn and (gn['rel']['up'][40], sum(gn['rel']['down'])))
check('bids: no day-ahead prices, or a file without the area: nothing', fr.cbmp_bids(cbmp_csv(P0, 24, lambda t: 300), date(2026, 12, 7), None) is None
      and fr.cbmp_bids('Zeit;RTE_POS;RTE_NEG\n2026-12-06T23:00:00Z;1;1\n', date(2026, 12, 7), [1.0] * 96) is None)
check('bids: incomplete day refused', fr.cbmp_bids(cbmp_csv(P0, 24, lambda t: 1, n_missing=3000), date(2026, 12, 7), [1.0] * 96, cols=('RTE_POS', 'RTE_NEG')) is None)

fr.DIAG.clear()


class Resp:
    def __init__(self, code, text=''):
        self.status_code, self.text, self.encoding = code, text, None


out, qhs = fr.afrr_energy([date(2026, 12, i) for i in (7, 6, 5, 4, 3)],
                          get=lambda d: Resp(200, cbmp_csv(P0, 24, lambda t: 300)) if d.day == 7 else Resp(503), pause=0)
check('picasso: the good day kept', list(out) == ['2026-12-07'] and list(qhs) == ['2026-12-07'], out)
check('picasso: 3 failures then stop', sum('HTTP 503' in x for x in fr.DIAG) == 3, fr.DIAG)

# France: the bid levels of the RTE area come from the same file, against the French day-ahead price of the day
fr.DIAG.clear()
_da = fr.de_day_ahead
fr.de_day_ahead = lambda d, zone='DE_LU': [200.0] * 96 if zone == 'FR' else [250.0] * 96
de_b, fr_b = {}, {}
fr.afrr_energy([date(2026, 12, 7)], get=lambda d: Resp(200, cbmp_csv(P0, 24, lambda t: 300)), pause=0, de=de_b, fr=fr_b)
fr.de_day_ahead = _da
check('picasso, France: bid levels read on the RTE columns against the French day-ahead price',
      list(fr_b) == ['2026-12-07'] and fr_b['2026-12-07']['up'][2][40] == 1 and fr_b['2026-12-07']['pu'][2][40] == 300
      and list(de_b) == ['2026-12-07'] and de_b['2026-12-07']['up'][0][40] == 0, (list(fr_b), list(de_b)))
import tempfile, json as _json  # noqa: E402,E401
with tempfile.TemporaryDirectory() as tmp:
    fr.BID_SRC[tmp] = fr.BID_SRC[fr.FR_B_DIR]
    fr.save_de_energy(fr_b, tmp)
    j = _json.load(open(os.path.join(tmp, '2026-12.json')))
    check('picasso, France: saved by month with its own source line and the bid levels', 'RTE area' in j['source'] and j['bids'] == list(fr.DE_BIDS) and '2026-12-07' in j['days'], j.get('source'))

if errors:
    print('\n'.join('FAIL ' + e for e in errors))
    sys.exit(1)
print('aFRR fetch (synthetic RTE auction results and capacity mechanism; synthetic ENTSO-E, 100-instance cap; synthetic PICASSO CBMP): all checks pass')
