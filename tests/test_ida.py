"""The intraday auction prices rebuilt by scripts/fetch_ida.py, on recorded real answers (no network):
python3 tests/test_ida.py

  · sign convention: JAO's day-ahead spreads of 17 Dec. 2026 applied to the French day-ahead price give back every
    Core neighbour's published day-ahead price (border_A_B = price(B) - price(A));
  · France rebuilt from OMIE's Spanish price and JAO's spreads equals the values checked on 17 Dec. 2026
    (IDA2 average 171.43, QH1 127.64, QH65 209.06; IDA3 average 189.10, QH81 205.31; day-ahead on the same hours);
  · IDA3 covers 48 quarter-hours (12:00-24:00), the first 48 slots stay empty;
  · clock-change days (OMIE hourly in Oct. 2024, quarter-hourly in March and Oct. 2025): the hour played twice is
    averaged into its slots, the skipped hour left empty, the day's average counts every delivered quarter-hour;
  · a cancelled auction (no JAO rows, no FR-ES spread, or no OMIE file) gives nulls, never an invented value;
  · ENTSO-E A44 with contract A07: three series told apart by classification sequence, curve A03 carried forward,
    and the Czech cross-check records the largest gap.
"""
import contextlib
import io
import json
import os
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import fetch_ida as f  # noqa: E402

FX = os.path.join(ROOT, 'tests', 'fixtures', 'ida')
FAILS = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        FAILS.append(name)


def jao(name):
    return f.parse_jao(json.load(open(os.path.join(FX, name)))['data'])


def omie(name, d):
    return f.parse_omie(open(os.path.join(FX, name), encoding='latin-1').read(), d)


D = date(2026, 12, 17)
DA = json.load(open(os.path.join(FX, 'da_20261217.json')))

# ── sign convention, on the day-ahead coupling ──
sp = jao('jao_DA_20261217.json')
worst = 0.0
for i, q in enumerate(f.day_quarters(D)):
    p = f.spread_zones('FR', DA['FR'][i], sp[q])
    for z in ('DE_LU', 'BE', 'NL', 'AT', 'CZ', 'PL', 'ES'):
        worst = max(worst, abs(p[z] - DA[z][i]))
check('day-ahead: FR + JAO spreads = every neighbour\'s published price (border_A_B = B - A)', worst < 0.006, f'max gap {worst}')
# and the repository's own file, when present, still holds those prices
p = os.path.join(ROOT, 'data', 'history', 'daily', '2026-12-17.json')
if os.path.exists(p):
    check('fixture equals data/history/daily/2026-12-17.json', json.load(open(p))['zones']['FR']['hourly'] == DA['FR'])

# ── France rebuilt, 17 Dec. 2026 ──
r2, a2, _ = f.rebuild_day(D, 2, jao('jao_ID2_20261217.json'), omie('omie_2026121702.1', D))
r3, a3, _ = f.rebuild_day(D, 3, jao('jao_ID3_20261217.json'), omie('omie_2026121703.1', D))
fr2, fr3 = r2['FR'], r3['FR']
exp = [('IDA2 average', a2['FR'], 171.43), ('IDA2 QH1', fr2[0], 127.64), ('IDA2 QH65', fr2[64], 209.06),
       ('IDA3 average', a3['FR'], 189.10), ('IDA3 QH81', fr3[80], 205.31)]
err = max(abs(a - b) for _, a, b in exp)
for n, a, b in exp:
    check(f'FR {n} = {b}', abs(a - b) < 0.006, a)
check('max error against the checked values < 0.01 EUR/MWh', err < 0.01, err)
g2, g3 = f.gap_stats(fr2, DA['FR']), f.gap_stats(fr3, DA['FR'])
check('day-ahead on IDA2\'s quarter-hours = 175.70 (the published day average)', g2[1] == 175.7 == DA['FR_avg'], g2)
check('day-ahead on IDA3\'s quarter-hours (12:00-24:00) = 193.90', g3[1] == 193.9, g3)
check('IDA3: 48 quarter-hours, the first 48 slots empty', sum(v is not None for v in fr3) == 48 and all(v is None for v in fr3[:48]))
check('IDA2: 96 quarter-hours', sum(v is not None for v in fr2) == 96)
check('Spain kept as published (the anchor)', r2['ES'][0] == 225.71)
check('every Core zone rebuilt', set(r2) == set(f.ZONES), sorted(r2))

# ── clock-change days ──
# 27 Oct. 2024: OMIE hourly (25 periods), JAO quarter-hourly (100 rows)
L = date(2024, 10, 27)
es = omie('omie_2024102702.1', L)
spL = jao('jao_ID2_20241027.json')
check('25-hour day: 100 delivered quarter-hours, OMIE hourly read as 25 hours', len(f.day_quarters(L)) == 100 and len(es) == 100, len(es))
rL, aL, _ = f.rebuild_day(L, 2, spL, es)
raw = [float(x.split(';')[5]) for x in open(os.path.join(FX, 'omie_2024102702.1')).read().splitlines() if x[:4].isdigit()]
qs = f.day_quarters(L)
fr_all = [es[q] - spL[q][('FR', 'ES')] for q in qs]
twice = (fr_all[8] + fr_all[12]) / 2          # 02:00 CEST and 02:00 CET, first quarter-hour of each
check('25-hour day: the repeated hour averaged into its slot', abs(rL['FR'][8] - round(twice, 2)) < 0.006, (rL['FR'][8], twice))
check('25-hour day: 03:00 holds the 5th OMIE hour', abs(rL['FR'][12] - round(raw[4] - spL[qs[16]][('FR', 'ES')], 2)) < 0.006)
check('25-hour day: the average counts all 100 quarter-hours', abs(aL['FR'] - round(sum(fr_all) / 100, 2)) < 0.006, aL['FR'])
check('25-hour day: 96 slots, none empty', len(rL['FR']) == 96 and None not in rL['FR'])
# 30 March 2025: 92 quarter-hours (OMIE quarter-hourly already)
S = date(2025, 3, 30)
rS, aS, _ = f.rebuild_day(S, 2, jao('jao_ID2_20250330.json'), omie('omie_2025033002.1', S))
check('23-hour day: 92 quarter-hours, the skipped hour empty', sum(v is not None for v in rS['FR']) == 92 and all(v is None for v in rS['FR'][8:12]), rS['FR'][6:14])
# 26 Oct. 2025: 100 quarter-hours
L2 = date(2025, 10, 26)
es2 = omie('omie_2025102602.1', L2)
rL2, aL2, _ = f.rebuild_day(L2, 2, jao('jao_ID2_20251026.json'), es2)
check('25-hour day (quarter-hourly OMIE): 100 values read, 96 slots full', len(es2) == 100 and None not in rL2['FR'], len(es2))

# ── a missing auction: nulls, nothing invented ──
rN, aN, _ = f.rebuild_day(D, 2, {}, omie('omie_2026121702.1', D))
check('no JAO rows (cancelled auction): no record', rN is None and aN is None)
rO, _, _ = f.rebuild_day(D, 2, jao('jao_ID2_20261217.json'), {})
check('no OMIE file: no record', rO is None)
spX = jao('jao_ID2_20261217.json')
hole = f.day_quarters(D)[40:44]
for q in hole:
    spX[q] = {k: v for k, v in spX[q].items() if k not in (('FR', 'ES'), ('ES', 'FR'))}
rX, aX, _ = f.rebuild_day(D, 2, spX, omie('omie_2026121702.1', D))
check('a quarter-hour without the FR-ES spread stays empty', all(v is None for v in rX['FR'][40:44]) and rX['FR'][39] == fr2[39] and rX['FR'][44] == fr2[44])
check('the average skips the empty quarter-hours', abs(aX['FR'] - round(sum(v for k, v in enumerate(fr2) if not 40 <= k < 44) / 92, 2)) < 0.011, aX['FR'])
check('an OMIE file without the day\'s lines reads as nothing', f.parse_omie('MARGINALPIBC;\n2026;12;16;1;10.00;10.00;\n*\n', D) == {})

# ── ENTSO-E A44, contract A07 (synthetic answer) ──
NS = 'urn:iec62325.351:tc57wg16:451-3:publicationdocument:7:3'


def ts(seq, start, end, res, pts):
    p = ''.join(f'<Point><position>{i}</position><price.amount>{v}</price.amount></Point>' for i, v in pts)
    return (f'<TimeSeries><classificationSequence_AttributeInstanceComponent.position>{seq}</classificationSequence_AttributeInstanceComponent.position>'
            f'<Period><timeInterval><start>{start}</start><end>{end}</end></timeInterval><resolution>{res}</resolution>{p}</Period></TimeSeries>')


cz2 = {q: v for q, v in zip(f.day_quarters(D), r2['CZ'])}
xml = (f'<Publication_MarketDocument xmlns="{NS}">' + ts(3, '2026-12-17T11:00Z', '2026-12-17T23:00Z', 'PT15M', [(1, 50), (3, 60)]) +
       ts(2, '2026-12-16T23:00Z', '2026-12-17T23:00Z', 'PT15M', [(i + 1, v) for i, v in enumerate(r2['CZ'])]) +
       ts(1, '2026-12-16T23:00Z', '2026-12-17T23:00Z', 'PT60M', [(1, 10), (2, 20)]) + '</Publication_MarketDocument>')
e = f.parse_entsoe_ida(xml)
check('ENTSO-E: three auctions told apart by classification sequence', sorted(e) == [1, 2, 3])
q0 = f.qkey(f.day_start_utc(D))
check('ENTSO-E: IDA3 starts at 12:00 Paris, curve A03 carried forward', e[3][q0 + 48] == 50 and e[3][q0 + 49] == 50 and e[3][q0 + 50] == 60 and q0 + 47 not in e[3])
check('ENTSO-E: an hourly series covers its four quarter-hours, carried to the end', e[1][q0 + 3] == 10 and e[1][q0 + 4] == 20 and e[1][q0 + 95] == 20)
_, _, diff = f.rebuild_day(D, 2, jao('jao_ID2_20261217.json'), omie('omie_2026121702.1', D), e[2])
check('cross-check: the rebuilt Czech price equals the published one (max gap ~ 0)', diff is not None and diff < 0.006, diff)
bad = dict(e[2]); bad[q0 + 10] = bad[q0 + 10] + 3
_, _, diff2 = f.rebuild_day(D, 2, jao('jao_ID2_20261217.json'), omie('omie_2026121702.1', D), bad)
check('cross-check: a 3 EUR/MWh difference is recorded', diff2 is not None and abs(diff2 - 3) < 0.01, diff2)
rC, _, _ = f.rebuild_day(D, 2, spX, omie('omie_2026121702.1', D), e[2])
check('no FR-ES spread but a published Czech price: the Czech price anchors that quarter-hour', all(abs(rC['FR'][k] - fr2[k]) < 0.006 for k in range(40, 44)), rC['FR'][40:44])
check('ENTSO-E: a broken document reads as nothing', f.parse_entsoe_ida('<not xml') == {})

# ── JAO takes at most 48 hours a request: the 25-hour day goes alone ──
calls = []
_j, _o = f.jao_get, f.omie_get
f.jao_get = lambda url, t0, t1, s=None: calls.append((t1 - t0).total_seconds() / 3600) or []
f.omie_get = lambda d, n, s=None: ''
with contextlib.redirect_stdout(io.StringIO()):
    list(f.fetch_range(date(2024, 10, 25), date(2024, 10, 28)))
f.jao_get, f.omie_get = _j, _o
check('requests never longer than 48 hours around the 25-hour day', calls and max(calls) <= 48, calls)

# ── the files on disk, when there are some ──
d = os.path.join(ROOT, 'data', 'history', 'ida')
if os.path.isdir(d):
    bad = []
    for fn in sorted(os.listdir(d)):
        if not fn[:4].isdigit():
            continue
        doc = json.load(open(os.path.join(d, fn)))
        if not doc.get('sources') or not doc.get('method'):
            bad.append(fn + ': no sources or method')
        for day, r in doc['days'].items():
            for k in f.AUCTIONS:
                for z, s in (r.get(k) or {}).items():
                    if len(s) != 96 or (k == 'ida3' and any(v is not None for v in s[:48])):
                        bad.append(f'{day} {k} {z}')
    check('stored files: sources and method named, 96 slots, IDA3 empty before 12:00', not bad, bad[:5])

if FAILS:
    print(f'✗ {len(FAILS)} intraday-auction check(s) failed')
    sys.exit(1)
print('✓ intraday auctions (IDA): rebuild, signs, clock changes, missing auctions and ENTSO-E parsing pass')
