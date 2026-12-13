#!/usr/bin/env python3
"""Builds film_data.json for the « 7 décembre » video from its sources.

Recomputed here: day-ahead and imbalance prices, consumption gap, solar gap, total forecast gap,
aFRR energy price, per-second frequency, calendar of imbalance prices >= 1000 EUR/MWh,
10 MWc solar park. Taken from chiffres_verifies.md without recomputation (no open source
reachable from the build machine): see `reprise` below and sources.md.

Usage: PK_CACHE=/some/dir python3 build_data.py
"""
import datetime as dt
import glob
import json
import os
import statistics as st
import tempfile
import urllib.request
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
H = os.path.join(ROOT, 'data', 'history')
CACHE = os.environ.get('PK_CACHE', os.path.join(tempfile.gettempdir(), 'pk_video_cache'))
P = ZoneInfo('Europe/Paris')
DAY = '2026-12-07'
os.makedirs(CACHE, exist_ok=True)


def get(name, url):
    fn = os.path.join(CACHE, name)
    if not os.path.exists(fn):
        with urllib.request.urlopen(url, timeout=120) as r, open(fn, 'wb') as f:
            f.write(r.read())
    return json.load(open(fn))


def hist(path):
    return json.load(open(os.path.join(H, path)))


ODRE = ('https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/eco2mix-national-tr/exports/json?'
        'where=date_heure%3E%3D%222026-11-01T00%3A00%3A00Z%22%20and%20date_heure%3C%222026-12-12T23%3A00%3A00Z%22'
        '&order_by=date_heure&select=date_heure,consommation,prevision_j1,solaire,eolien,fioul,charbon')
EC = 'https://api.energy-charts.info'
eco = get('eco2mix_long.json', ODRE)
fc = {pt: get(f'ec_{pt}_long.json', f'{EC}/public_power_forecast?country=fr&production_type={pt}&forecast_type=day-ahead'
              '&start=2026-11-01T00:00%2B01:00&end=2026-12-13T00:00%2B01:00')
      for pt in ('solar', 'wind_onshore', 'wind_offshore')}
inst = get('ec_inst.json', f'{EC}/installed_power?country=fr&time_step=yearly&installation_decommission=false')
freq = get('freq.json', f'{EC}/frequency?region=DE-Freiburg&start=2026-12-07T12:00%2B01:00&end=2026-12-07T17:00%2B01:00')


def key(t):
    return t.strftime('%Y-%m-%d'), t.hour * 4 + t.minute // 15


E = {}
for x in eco:
    E[key(dt.datetime.fromisoformat(x['date_heure']).astimezone(P))] = x
F = {}
for pt, d in fc.items():
    for u, v in zip(d['unix_seconds'], d['forecast_values']):
        F[(pt,) + key(dt.datetime.fromtimestamp(u, P))] = v


def series(day, fn):
    out = []
    for q in range(96):
        try:
            out.append(fn(day, q))
        except (KeyError, TypeError):
            out.append(None)
    return out


def gap(day, q):
    x = E[(day, q)]
    wf = (F[('wind_onshore', day, q)] or 0) + (F[('wind_offshore', day, q)] or 0)
    return (x['consommation'] - x['prevision_j1']) + (F[('solar', day, q)] - x['solaire']) + (wf - x['eolien'])


out = {'day': DAY}
# 1. prices
da = hist(f'daily/{DAY}.json')['zones']['FR']['hourly']
imb = {}
for f in sorted(glob.glob(os.path.join(H, 'fr_imbalance_price', '*.json'))):
    imb.update(json.load(open(f))['days'])
out['da'] = da
out['imbShort'] = imb[DAY]['short']
out['imbLong'] = imb[DAY]['long']
q1515 = 61
out['chk'] = {'imb1515': imb[DAY]['short'][q1515], 'imbLong1515': imb[DAY]['long'][q1515], 'da1515': da[q1515],
              'ratio': round(imb[DAY]['short'][q1515] / da[q1515], 2)}
# 2. consumption, solar
out['cons'] = series(DAY, lambda d, q: E[(d, q)]['consommation'])
out['consFc'] = series(DAY, lambda d, q: E[(d, q)]['prevision_j1'])
out['solar'] = series(DAY, lambda d, q: E[(d, q)]['solaire'])
out['solarFc'] = series(DAY, lambda d, q: round(F[('solar', d, q)]))
out['fioul'] = series(DAY, lambda d, q: E[(d, q)]['fioul'])
out['charbon'] = series(DAY, lambda d, q: E[(d, q)]['charbon'])
out['chk'].update({'consGap16': out['cons'][64] - out['consFc'][64], 'consGap1515': out['cons'][61] - out['consFc'][61],
                   'solar14': out['solar'][56], 'solarFc14': out['solarFc'][56]})
# 3. total gap and other days
out['gapCons'] = [None if c is None else c - p for c, p in zip(out['cons'], out['consFc'])]
out['gapSolar'] = [None if a is None or b is None else b - a for a, b in zip(out['solar'], out['solarFc'])]
out['gap'] = [None if v is None else round(v) for v in series(DAY, gap)]
others = [f'2026-12-{d:02d}' for d in range(1, 13) if d != 7]
og = {d: series(d, gap) for d in others}
out['gapOthersMedianAbs'] = [round(st.median(abs(og[d][q]) for d in others if og[d][q] is not None)) for q in range(96)]
day_abs = lambda s: st.mean(abs(s[q]) for q in range(32, 73) if s[q] is not None)  # 08:00-18:00
oth = [day_abs(og[d]) for d in others]
out['chk'].update({'gap14': out['gap'][56], 'gap1515': out['gap'][61], 'gapMeanAbs8to18': round(day_abs(out['gap'])),
                   'othersMedian': round(st.median(oth)), 'times': round(day_abs(out['gap']) / st.median(oth), 2)})
# 4. aFRR energy price (PICASSO, RTE area)
af = hist('fr_afrr_energy/2026-12.json')['days']
out['afrr'] = af[DAY]['up']
decv = [x for d, v in af.items() if '2026-12-01' <= d <= '2026-12-12' for x in v['up'] if x is not None]
out['chk'].update({'afrr1515': af[DAY]['up'][q1515], 'afrrDecMedian': round(st.median(decv))})
# 5. frequency 12:00-17:00, one value per second, stored as mHz offset from 50 Hz
fu, fv = freq['unix_seconds'], freq['data']
t0 = fu[0]
arr = [None] * 18000
for u, v in zip(fu, fv):
    i = u - t0
    if 0 <= i < 18000 and v is not None:
        arr[i] = round((v - 50) * 1000)
out['freqStart'] = dt.datetime.fromtimestamp(t0, P).strftime('%H:%M:%S')
out['freqMilli'] = arr
raw = {u - t0: v for u, v in zip(fu, fv) if v is not None and 0 <= u - t0 < 18000}
imin = min(raw, key=lambda i: raw[i])
run = best = (0, 0, 0)
cur = None
for i, v in enumerate(arr + [999]):
    if v is not None and v < -50:
        cur = cur if cur is not None else i
    else:
        if cur is not None and i - cur > best[0]:
            best = (i - cur, cur, i - 1)
        cur = None
hms = lambda i: (dt.datetime.fromtimestamp(t0 + i, P)).strftime('%H:%M:%S')
out['chk'].update({'freqMin': raw[imin], 'freqMinAt': hms(imin), 'freqLongestMin': round(best[0] / 60, 1),
                   'freqLongestFrom': hms(best[1]), 'freqLongestTo': hms(best[2])})
out['freqLongest'] = [best[1], best[2]]
gs = hist('grid_stress.json')['days']
prev = [gs[d]['freq']['longestMin'] for d in gs if '2026-10-12' <= d < DAY and gs[d].get('freq')]
out['chk']['freqPrevLongest8w'] = max(prev)
# 6. calendar
cal = {d: sum(1 for x in v['short'] if x is not None and x >= 1000) for d, v in imb.items()}
out['cal'] = cal
out['chk'].update({'cal7': cal[DAY], 'calOtherMax': max(v for d, v in cal.items() if d != DAY)})
# 7. solar park 10 MWc
cap = dict(zip(inst['time'], [p for p in inst['production_types'] if p['name'] == 'Solar AC'][0]['data']))['2025']
K = 10 / (cap * 1000)
pf = [F[('solar', DAY, q)] * K for q in range(96)]
pr = [(E[(DAY, q)]['solaire'] or 0) * K for q in range(96)]
cum, c = [], 0
for q in range(96):
    g = (pf[q] - pr[q]) * 0.25
    c += g * (imb[DAY]['short'][q] if g > 0 else imb[DAY]['long'][q])
    cum.append(round(c))
out['park'] = {'fc': [round(v, 3) for v in pf], 'real': [round(v, 3) for v in pr], 'cumCost': cum,
               'capGW': cap, 'fcMWh': round(sum(pf) / 4, 2), 'realMWh': round(sum(pr) / 4, 2),
               'sale': round(sum(pf[q] * 0.25 * da[q] for q in range(96)))}
out['park']['deficitPct'] = round(100 * (1 - out['park']['realMWh'] / out['park']['fcMWh']), 1)
# 8. values taken from chiffres_verifies.md (not recomputed: see sources.md)
out['reprise'] = {
    'clouds': {'Paris': [65, 100], 'Lyon': [87, 100], 'Lille': [24, 80], 'Nantes': [12, 100], 'Bordeaux': [78, 100],
               'Toulouse': [95, 100], 'Marseille': [31, 15], 'Strasbourg': [87, 100], 'Montpellier': [3, 10]},
    'cloudsMean': {'ecmwf': [53.5, 78.3], 'meteofrance': [47.5, 75.3]},
    'tempParis': [2.8, 0.9],
    'imbalanceSystemMW': 4287, 'afrrMW': 1452, 'afrrImportMW': 666, 'emergencyMW': 3050,
    'strikeMW': 853, 'vol': {'afrr': 363, 'margins': 273}, 'k': 5.25,
}
cities = {'Paris': (2.3522, 48.8566), 'Lyon': (4.8357, 45.764), 'Lille': (3.0573, 50.6292), 'Nantes': (-1.5536, 47.2184),
          'Bordeaux': (-0.5792, 44.8378), 'Toulouse': (1.4442, 43.6047), 'Marseille': (5.3698, 43.2965),
          'Strasbourg': (7.7521, 48.5734), 'Montpellier': (3.8767, 43.6108)}
out['cities'] = cities
fr = [f for f in json.load(open(os.path.join(ROOT, 'data', 'geo', 'europe_simple.json')))['features']
      if f['properties'].get('iso') == 'FR'][0]['geometry']['coordinates']
out['franceOutline'] = [[[round(x, 3), round(y, 3)] for x, y in poly[0]] for poly in fr
                        if all(-6 < x < 10 and 41 < y < 52 for x, y in poly[0])]
# captions, verbatim
caps = []
import re
for i, txt in re.findall(r'^- ([a-z]+\d)(?: \([^)]*\))? : « (.*) »$', open(os.path.join(HERE, 'plan_v14.md'), encoding='utf-8').read(), re.M):
    caps.append([i, txt])
out['captions'] = caps
json.dump(out, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(json.dumps(out['chk'], ensure_ascii=False, indent=1))
print(json.dumps({k: v for k, v in out['park'].items() if not isinstance(v, list)}))

# ---------- v11 additions
ODRE2 = ('https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/{ds}/exports/json?'
         'where=date_heure%3E%3D%22{a}%22%20and%20date_heure%3C%22{b}%22&order_by=date_heure'
         '&select=date_heure,consommation,prevision_j1,prevision_j,eolien,fioul,charbon,hydraulique,ech_physiques')
ctxr = get('eco_ctx.json', ODRE2.format(ds='eco2mix-national-tr', a='2026-11-30T23%3A00%3A00Z', b='2026-12-07T23%3A00%3A00Z'))
janr = get('eco_0105.json', ODRE2.format(ds='eco2mix-national-cons-def', a='2026-01-04T23%3A00%3A00Z', b='2026-01-05T23%3A00%3A00Z'))
def byq(rows):
    o = {}
    for x in rows:
        o[key(dt.datetime.fromisoformat(x['date_heure']).astimezone(P))] = x
    return o
CX, JX = byq(ctxr), byq(janr)
fld = lambda M, d, f: [M.get((d, q), {}).get(f) for q in range(96)]
v11 = {}
v11['ech'] = {f'2026-12-0{d}': fld(CX, f'2026-12-0{d}', 'ech_physiques') for d in range(1, 8)}
e7 = v11['ech'][DAY]
imp_from = next(q for q in range(40, 96) if all(v is None or v > 0 for v in e7[q:96]))
v11['importFrom'] = imp_from / 4
v11['exportPrevDays'] = [round(min(v for v in v11['ech'][d] if v is not None)) for d in sorted(v11['ech']) if d != DAY]
eol = [v for v in fld(CX, DAY, 'eolien') if v is not None]
v11['windMean'] = round(st.mean(eol))
fi = fld(CX, DAY, 'fioul'); v11['fioul8h'] = fi[32]; v11['fioulMax'] = max(v for v in fi if v)
pj = fld(CX, DAY, 'prevision_j'); v11['consFcJ'] = pj
v11['errJ15'] = out['cons'][60] - pj[60]
v11['errJmax'] = max(abs(out['cons'][q] - pj[q]) for q in range(96) if pj[q] and out['cons'][q])
v11['consGapEvening'] = [out['gapCons'][q] for q in (72, 76, 80)]  # 18 h, 19 h, 20 h
v11['b3'] = {'cons': out['gapCons'][56], 'solar': -out['gapSolar'][56],
             'wind': out['gap'][56] - out['gapCons'][56] - out['gapSolar'][56], 'total': out['gap'][56]}
g14 = [abs(og[d][56]) for d in others if og[d][56] is not None]
dmax = [max(abs(v) for v in og[d] if v is not None) for d in others]
v11['times'] = {'vsMax14': round(out['gap'][56] / max(g14), 2), 'vsMedian14': round(out['gap'][56] / st.median(g14), 2),
                'vsMaxDailyMax': round(out['gap'][56] / max(dmax), 2), 'vsMedianDailyMax': round(out['gap'][56] / st.median(dmax), 2),
                'meanAbs8to18': out['chk']['times']}
J = '2026-01-05'
v11['jan'] = {'cons': fld(JX, J, 'consommation'), 'fc': fld(JX, J, 'prevision_j1'), 'ech': fld(JX, J, 'ech_physiques')}
def interp(a):
    a = a[:]; idx = [i for i, v in enumerate(a) if v is not None]
    for i in range(len(a)):
        if a[i] is None:
            lo = max([j for j in idx if j < i], default=None); hi = min([j for j in idx if j > i], default=None)
            if lo is not None and hi is not None: a[i] = a[lo] + (a[hi] - a[lo]) * (i - lo) / (hi - lo)
    return a
v11['jan'] = {k: interp(v) for k, v in v11['jan'].items()}
jg = [None if a is None or b is None else a - b for a, b in zip(v11['jan']['cons'], v11['jan']['fc'])]
v11['jan']['gap'] = jg
v11['janGapMax'] = max(v for v in jg if v is not None)
v11['janEch13to15'] = [v11['jan']['ech'][q] for q in range(52, 61) if v11['jan']['ech'][q] is not None]
jimb = imb[J]['short']
v11['janQh1000'] = sum(1 for x in jimb if x is not None and x >= 1000); v11['janMax'] = max(x for x in jimb if x is not None)
q7 = [q for q, x in enumerate(imb[DAY]['short']) if x is not None and x >= 1000]
v11['qh1000'] = len(q7); v11['qh1000From'] = q7[0] / 4; v11['qh1000To'] = (q7[-1] + 1) / 4
# timeline 2016-2026: repo days since Oct. 2024 + the few days of RTE's 2016-2024 file (reprise, services-rte.com)
v11['timeline'] = {d: n for d, n in cal.items() if n > 0}
v11['timelineRTE'] = {'2022-07-20': 24, '2022-09-07': 20, '2022-08-24': 16}
# annual revenue, 10 MWc national profile, Dec. 2025 - Nov. 2026, day-ahead price
rev = mwh = 0; nd = 0; d = dt.date(2025, 12, 1)
while d < dt.date(2026, 12, 1):
    try:
        z = hist(f'daily/{d.isoformat()}.json')['zones']['FR']; sl, pp = z.get('solar'), z.get('hourly')
        if sl and pp:
            for i, a in enumerate(sl):
                b = pp[min(len(pp) - 1, int(i * len(pp) / len(sl)))]
                if a is not None and b is not None:
                    e = a * K * 24 / len(sl); mwh += e; rev += e * b
            nd += 1
    except FileNotFoundError:
        pass
    d += dt.timedelta(1)
net = out['park']['sale'] - out['park']['cumCost'][-1]
v11['annual'] = {'days': nd, 'mwh': round(mwh), 'revenue': round(rev), 'net': net, 'pct': round(100 * -net / rev, 2)}
# Dunkelflaute: day-ahead FR vs DE_LU
v11['dunkel'] = {}
for d in ('2026-12-03', '2026-12-04'):
    z = hist(f'daily/{d}.json')['zones']; fr, de = z['FR']['hourly'], z['DE_LU']['hourly']
    i = max(range(96), key=lambda i: fr[i])
    v11['dunkel'][d] = {'fr': fr, 'de': de, 'peak': fr[i], 'peakDE': de[i], 'peakAt': i / 4,
                        'equal': sum(1 for a, b in zip(fr, de) if abs(a - b) < 0.005)}
v11['reprise'] = {'afrrImportMW': 666, 'emergency1515MW': 2000, 'imbalanceMW': 4287, 'strikeMW': 853,
                  'tempParis': -1.9, 'mwPerDegree': 2400}
out['v11'] = v11
json.dump(out, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(json.dumps({k: v for k, v in v11.items() if k not in ('ech', 'jan', 'timeline', 'consFcJ', 'dunkel')}, ensure_ascii=False))
print({d: {k: v for k, v in x.items() if k not in ('fr', 'de')} for d, x in v11['dunkel'].items()})
