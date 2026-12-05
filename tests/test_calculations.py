"""
Calculations the site and the reports rely on, checked on hand-computed cases and on the published
reference (CRE). Run before any refactoring; no network, no browser.

    python3 tests/test_calculations.py
"""
import json, os, statistics, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
fails = []


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else ' · ' + str(detail)))
    if not ok:
        fails.append(name)


# ── capture rate (scripts/fetch_fr_regions_capture.py) ──
from fetch_fr_regions_capture import capture
# 3 hours: 10 MW at 50 €, 0 MW at −10 €, 30 MW at 20 €
#   base = (50 − 10 + 20) / 3 = 20 ; captured price = (10·50 + 30·20) / 40 = 27.5 → capture 1.375
#   positive hours only: base = 35, same captured price → 0.7857
r = capture({1: 10, 2: 0, 3: 30}, {1: 50, 2: -10, 3: 20})
check('capture rate, all hours', r and r['all'] == 1.375, r)
check('capture rate, curtailed at negative prices', r and r['curt'] == 1.375, r)
check('capture rate, against the positive-hour base', r and r['pos'] == 0.7857, r)
check('capture rate: no output, no rate', capture({1: 0}, {1: 30}) is None)
check('capture rate: hours without price ignored', capture({1: 10, 2: 10}, {1: 40})['all'] == 1.0)

# ── currencies (scripts/pk_fx.py) ──
import pk_fx
check('BGN at the fixed rate', abs(pk_fx.per_eur('BGN', '2021-06-01') - 1.95583) < 1e-9, pk_fx.per_eur('BGN', '2021-06-01'))
check('EUR stays EUR', pk_fx.to_eur(100.0, 'EUR', '2021-06-01') == 100.0)

# ── second sources (scripts/verify_markets.py): a check that compared nothing is an error, a stuck feed is seen ──
import verify_markets as V
pts = [['2026-10-%02d' % d, 100.0] for d in range(1, 15)]
V.load = lambda rel: {'series': {'brent': {'points': pts}}}
r = V.series_check('brent', {}, 0.30, '2026-10-01')
check('no reference: an error, not a pass', 'error' in r, r)
ref = {d: 100.0 + i for i, (d, _) in enumerate(pts)}   # the reference moves, ours is flat
r = V.series_check('brent', ref, 0.30, '2026-10-01', stale_days=5)
check('flat series while the reference moves: stale', 'stale_since' in r, r)
ref2 = {d: 150.0 for d, _ in pts}   # ours 100 = −33 %, over the 30 % tolerance
r = V.series_check('brent', ref2, 0.30, '2026-10-01')
check('gap over the tolerance flagged', r['differ'] == len(pts) and r['agree'] == 0, {k: r[k] for k in ('agree', 'differ')})

# ── M0 (data/cre_m0.json): PowerKlock's estimate against the CRE's published values, last 12 months ──
# Current gaps: base 0.07 mean / 0.34 max, wind 0.08 / 0.45, solar 0.19 / 1.17 €/MWh. The limits leave room
# for normal revisions and catch a broken method (clock-change days, a unit, a missing month: several €).
# A month is listed apart only for a documented publication gap, only while its estimate misses days, and only until its
# deadline: once the day is published again the month is compared as usual, after the deadline the test fails (a decision
# is due). Shown on every run.
import calendar
from datetime import date as _date
M0_APART = {('base', '2026-11'): ('2027-01-31', 'France, 21 Nov 2026: never published by ENTSO-E ("No matching data found", asked again on '
                                  '4 Dec 2026, data/history/diag_prices.json) nor by Energy-Charts; estimate on 29 days of 30')}
d = json.load(open(os.path.join(ROOT, 'data', 'cre_m0.json')))
for kind, key, lim_mean, lim_max in (('monthly', 'base', 0.15, 0.6), ('wind', 'wind', 0.2, 0.8), ('solar', 'solar', 0.4, 1.5)):
    ms = sorted(m for m in d['official'][kind] if m in d['estimate'] and d['estimate'][m].get(key) is not None)[-12:]
    for m in list(ms):
        ap, n = M0_APART.get((key, m)), d['estimate'][m].get('days')
        if ap and _date.today().isoformat() <= ap[0] and n is not None and n < calendar.monthrange(int(m[:4]), int(m[5:]))[1]:
            ms.remove(m)
            print(f'note M0 {key} {m} listed apart until {ap[0]}: {ap[1]}')
    gaps = [abs(d['estimate'][m][key] - d['official'][kind][m]) for m in ms]
    check(f'M0 {key}: estimate vs CRE, 12 months (mean ≤ {lim_mean}, max ≤ {lim_max} €/MWh)',
          len(gaps) >= 10 and statistics.mean(gaps) <= lim_mean and max(gaps) <= lim_max,
          f'{len(gaps)} months, mean {statistics.mean(gaps):.3f}, max {max(gaps):.3f}' if gaps else 'no month')

# ── stored day-ahead averages agree with their own quarter-hours (data/history/daily) ──
fp = sorted(f for f in os.listdir(os.path.join(ROOT, 'data', 'history', 'daily')) if f.endswith('.json'))[-30:]
import datetime as _dt
def clock_change(day):   # last Sunday of March or October: 92 or 100 quarter-hours, the stored 96 slots average the
    d = _dt.date.fromisoformat(day)   # repeated hour (or leave the skipped one empty) while avg counts every point
    return d.month in (3, 10) and d.weekday() == 6 and (d + _dt.timedelta(days=7)).month != d.month
bad = []
for f in fp:
    if clock_change(f[:10]):
        continue
    z = (json.load(open(os.path.join(ROOT, 'data', 'history', 'daily', f))).get('zones') or {}).get('FR') or {}
    vals = [v for v in (z.get('prices') or z.get('hourly') or []) if v is not None]
    if vals and z.get('avg') is not None and abs(sum(vals) / len(vals) - z['avg']) > 0.6:
        bad.append((f, z['avg'], round(sum(vals) / len(vals), 2)))
check('FR daily average = mean of its slots (30 last days, clock-change days apart)', not bad, bad[:3])

# ── no stored day holds the next day's prices (21 Nov 2026: France and six zones not yet published, the reader
# kept 22 Nov; scripts/heal_price_gaps.py asks such days again, or removes them) ──
fp = sorted(f for f in os.listdir(os.path.join(ROOT, 'data', 'history', 'daily')) if f.endswith('.json'))[-366:]
def _qh(z):
    h = z.get('hourly') if isinstance(z, dict) else None
    return h if h and len({v for v in h if v is not None}) > 4 else None
copies, nxt = [], {}
for f in reversed(fp):
    zs = json.load(open(os.path.join(ROOT, 'data', 'history', 'daily', f))).get('zones') or {}
    cur = {z: _qh(v) for z, v in zs.items()}
    copies += [f'{f[:10]} {z}' for z, h in cur.items() if h and h == nxt.get(z)]
    nxt = cur
check('no day holds the next day’s prices (365 days, every zone)', not copies, copies[:8])

# ── holes check (scripts/check_data_gaps.py): runs on the repository data, every issue well formed, ids unique ──
import check_data_gaps as G
iss = G.checks()
check('holes check: every issue has id, dataset, what, repair', all(set(i) >= {'id', 'dataset', 'what', 'repair'} for i in iss), iss[:1])
check('holes check: ids unique', len({i['id'] for i in iss}) == len(iss), len(iss))
check('holes check: every issue also in French (what_fr, repair_fr)', all(i.get('what_fr') and i.get('repair_fr') for i in iss),
      [i for i in iss if not (i.get('what_fr') and i.get('repair_fr'))][:1])
# every line the job can write, not only today's: each add() passes its French line, each repair has its French
import ast as _ast
_adds = [n for n in _ast.walk(_ast.parse(open(os.path.join(ROOT, 'scripts', 'check_data_gaps.py'), encoding='utf-8').read()))
         if isinstance(n, _ast.Call) and getattr(n.func, 'id', '') == 'add']
_reps = {c.value for n in _adds if len(n.args) > 3 for c in _ast.walk(n.args[3]) if isinstance(c, _ast.Constant) and isinstance(c.value, str)}
check('holes check: every add() writes a French line', len(_adds) > 20 and all(len(n.args) == 5 for n in _adds), [n.lineno for n in _adds if len(n.args) != 5])
check('holes check: every repair has its French', _reps and _reps <= set(G.REPAIR_FR), sorted(_reps - set(G.REPAIR_FR)))
check('holes check: French dates and numbers', (G.fr_day('2026-12-02'), G.fr_day('2026-12-02T14:05:00+00:00'), G.fr_month('2026-10'), G.fr_num(1234.5), G.fr_num(-0.4), G.fr_num(None))
      == ('2 déc. 2026', '2 déc. 2026', 'octobre 2026', '1 234,5', '-0,4', '–'))

# ── site notes (scripts/notes_sync.py): replies file read safely, export keeps open + recent, first names only ──
import datetime as _ndt, tempfile as _tf, pathlib as _pl
import notes_sync as NS
with _tf.TemporaryDirectory() as _d:
    _p = _pl.Path(_d) / 'r.json'
    _p.write_text(json.dumps({'12': {'status': 'done', 'reply': 'ok'}, 'x': {}, '13': {'status': 'maybe'}, '14': {'reply': 'r'}}))
    _r = NS.load_replies(_p)
check('notes: replies keep numeric ids with a known status', _r == {12: {'status': 'done', 'reply': 'ok'}, 14: {'status': 'done', 'reply': 'r'}}, _r)
_now = _ndt.datetime(2026, 10, 25, tzinfo=_ndt.timezone.utc)
_row = lambda i, st, days_done=None: {'id': i, 'status': st, 'created_at': _now - _ndt.timedelta(days=90), 'author_email': 'tom.s.remy@example.com',
                                      'route': 'renewables/capture', 'body': 'b', 'done_at': _now - _ndt.timedelta(days=days_done) if days_done is not None else None}
_e = NS.export_rows([_row(1, 'done', 10), _row(2, 'open'), _row(3, 'done', 70)], _now)
check('notes: export keeps open notes and those closed < 60 days, open first', [n['id'] for n in _e['notes']] == [2, 1] and _e['open'] == 1, _e)
check('notes: no e-mail address in the public file', all('@' not in json.dumps(n) for n in _e['notes']) and _e['notes'][0]['author'] == 'Tom', _e['notes'][0])

# ── tone of the daily market commentaries (scripts/fetch_fr_market.py): same result as the rule the browser applied
#    before (js/market-brief.js); expected values computed with the JavaScript regular expressions ──
from fetch_fr_market import tone_score, insights_tone
for _txt, _want in [('<p>Prices ROSE, rising and Higher</p><p>tightening</p>', 3), ('Gas fell; prices eased <b>lower</b>, downside, ample supply', -5),
                    ('<p>risk</p>risks<i>weak</i>', 1), ('é risé risée Ease', -1), ('<br>', 0), ('', None), (None, None)]:
    check(f'commentary tone {_txt!r}', tone_score(_txt) == _want, tone_score(_txt))
check('commentary tone: scores and date only, no text', insights_tone({'gas': '<p>higher</p>', 'power': ''}, '2026-11-20') == {'gas': 1, 'date': '2026-11-20'})
check('commentary tone: nothing read, nothing written', insights_tone({}, '2026-11-20') is None)

# ── the morning brief's price events (scripts/brief_events.py): peak coupling and year-long reference points ──
import brief_events as BE
def _snap(fr, de, be):
    return {'zones': {'FR': {'avg': None, 'hourly': fr}, 'DE_LU': {'hourly': de}, 'BE': {'hourly': be}}}
# France 100 all day but 800 from 18:00 to 19:00, at the German and Belgian price; Germany 300 the rest of the day
_fr = [800.0 if 72 <= i < 76 else 100.0 for i in range(96)]
_de = [800.0 if 72 <= i < 76 else 300.0 for i in range(96)]
_s = BE.day_stats('2026-12-03', _snap(_fr, _de, list(_de)))
_c = _s['coupling']
check('brief events: France taking the German peak is a peak coupling',
      _c and _c['rest_gap'] == 200 and _c['rest_fr'] == 100 and [(e['from'], e['to'], e['with'], e['max']) for e in _c['episodes']]
      == [('18:00', '19:00', ['BE', 'DE_LU'], 800.0)], _c)
check('brief events: max quarter-hour, its time, count above 500, widest German gap',
      (_s['max'], _s['max_t'], _s['n500'], _s['de_gap']) == (800.0, '18:00', 4, {'gap': 200.0, 't': '00:00'}), _s)
check('brief events: Germany under 100 €/MWh dearer the rest of the day, no peak coupling',
      BE.day_stats('2026-12-03', _snap(_fr, [800.0 if 72 <= i < 76 else 150.0 for i in range(96)], list(_fr)))['coupling'] is None)
check('brief events: same price off-peak only, no peak coupling',
      BE.day_stats('2026-12-03', _snap(_fr, [100.0 if i < 4 else 900.0 for i in range(96)], [0.0] * 96))['coupling'] is None)
_old = [dict(_s, d='2026-01-10', max=900.0, max_t='19:00', n500=2),
        dict(_s, d='2026-06-01', max=500.0, max_t='08:00', n500=0, coupling=None)]
_ref = BE.references(dict(_s, d='2026-12-03'), _old)
check('brief events: rank in the year and the last dearer day', _ref[0].endswith('rank 2 of 3 in 2026 · dearest since 2026-01-10 (900 at 19:00)'), _ref)
check('brief events: last day with as many quarter-hours above 500', 'none' not in _ref[1] and 'never' in _ref[1], _ref)
check('brief events: last peak coupling of similar size', '2026-01-10: 18:00–19:00' in _ref[3], _ref)

# ── EU gas storage (scripts/fetch_gas_storage.py): gas-year slots and the projection to 31 March
import fetch_gas_storage as GS
check('gas storage: 1 April is slot 0, 31 March slot 364, 29 February has none',
      (GS.slot(_date(2026, 4, 1)), GS.slot(_date(2027, 3, 31)), GS.slot(_date(2028, 2, 29)), GS.slot(_date(2028, 3, 1))) == (0, 364, None, 334))
check('gas storage: January belongs to the gas year begun the April before', GS.gas_year(_date(2027, 1, 15)) == 2026)
_g = []   # two past winters, 1000 TWh volume: winter A loses 1 TWh a day from 1 December, winter B 2 TWh; today 1 Dec. 2026 at 50 %
for _y, _r in ((2024, 1.0), (2025, 2.0)):
    _d0 = _date(_y, 4, 1)
    for _k in range(365 + (1 if _y == 2027 else 0)):
        _d = _d0 + _dt.timedelta(days=_k)
        _n = max(0, (_d - _date(_y, 12, 1)).days)
        _g.append([_d.isoformat(), None, 800.0 - _r * _n, 1000.0, None])
_i0, _paths = GS.projection(_g, ['2026-12-01', 50.0, 500.0, 1000.0, None])
check('gas storage: projection replays each winter in TWh from today, as % of today\'s volume',
      _i0 == 244 and len(_paths[2024]) == 121 and abs(_paths[2024][-1] - 38.0) < 1e-9 and abs(_paths[2025][-1] - 26.0) < 1e-9, (_i0, _paths.get(2024, [None])[-1]))
_p2 = GS.projection(_g, ['2026-12-01', 10.0, 100.0, 1000.0, None])[1]
check('gas storage: a replayed path never goes below 0 %', min(_p2[2025]) == 0.0, min(_p2[2025]))
check('gas storage: 7-day mean needs 4 values', GS.rolling7([1, 2, 3, None, 5, 6, 7, 8]) == [None, None, None, None, 3, 3, 4, 5])

# ── PPA benchmark (scripts/ppa_daily.py): every record priced on the Cal settlements of its own date ──
# (2 to 21 Nov. 2026 the records carried an earlier session's forwards, the record of 4 Nov. the close of 3 Nov.;
# recomputed on 5 Dec. 2026 with --fix-forwards)
import ppa_daily as PD
_sd = [(_date(2026, 10, 1) + _dt.timedelta(days=k)).isoformat() for k in range(45)]
_sd = [d for d in _sd if _date.fromisoformat(d).weekday() < 5]   # sessions: weekdays
_chain = {y: {'dates': _sd, 'values': [round(base + 6 * ((k * 7919 + i * 104729) % 97) / 97, 2) for k in range(len(_sd))]}
          for i, (y, base) in enumerate((('2027', 110.0), ('2028', 63.0), ('2029', 58.0)))}
_w = (0.35, 0.33, 0.32)
def _rec(sess, extra=None):
    r = round(sum(w * _chain[y]['values'][_chain[y]['dates'].index(sess)] for w, y in zip(_w, ('2027', '2028', '2029'))), 2)
    return dict({'tenor': '2027-2028-2029', 'solar': {'ref': r}, 'wind': {'ref': r}}, **(extra or {}))
_days = {d: _rec(d) for d in _chain['2027']['dates']}
_days['2026-11-07'] = _rec('2026-11-06')   # a Saturday prices Friday's close
_days['2026-11-08'] = _rec('2026-11-06')
check('PPA benchmark: records on their own session are not flagged', PD.stale_rows({'days': _days}, _chain) == [], PD.stale_rows({'days': _days}, _chain))
_days['2026-11-10'] = _rec('2026-11-09')   # the run of 10 Nov. on the close of 9 Nov.
check('PPA benchmark: a record on the previous session is flagged', PD.stale_rows({'days': _days}, _chain) == [('2026-11-10', '2026-11-10', '2026-11-09')], PD.stale_rows({'days': _days}, _chain))
_days['2026-11-10'] = _rec('2026-11-10', {'fwd': {y: _chain[y]['values'][_sd.index('2026-11-09')] for y in _chain}})
check('PPA benchmark: a record storing the forwards it read is checked Cal by Cal', [x[0] for x in PD.stale_rows({'days': _days}, _chain)] == ['2026-11-10'])
with open(os.path.join(ROOT, 'data', 'history', 'ppa_benchmark.json')) as _f:
    _bench = json.load(_f)
with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as _f:
    _ch = json.load(_f)['FR']['years']
_stale = PD.stale_rows(_bench, _ch)
check('PPA benchmark: every published record carries the forwards of its own date', not _stale, _stale[:5])

print('FAILED' if fails else 'PASSED', f'({len(fails)} failed)')
sys.exit(1 if fails else 0)
